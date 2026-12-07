import {
  WorldKnowledgeRefSchema,
  WorldPlayerActorRefSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldWorldIdSchema,
} from '@daoyou/game-domain/world-simulation';
import type { DbExecutor, DbTransaction } from '@server/lib/drizzle/db.js';
import { worldSimulationPlayerDiscoveries } from '@server/lib/drizzle/schema.js';
import { and, asc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { worldRevisionFromDb, worldRevisionToDb } from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationNotFoundError,
  isWorldSimulationUniqueViolation,
} from './errors.js';
import { getWorldState } from './worldStateRepository.js';

export const WORLD_PLAYER_DISCOVERY_SUBJECT_KINDS = ['cache', 'npc'] as const;

export const WorldPlayerDiscoverySubjectKindSchema = z.enum(
  WORLD_PLAYER_DISCOVERY_SUBJECT_KINDS,
);

/**
 * A private per-player discovery. The unique world/player/subject identity is
 * the idempotency key; the first discovery is the durable record and later
 * searches return it unchanged. There is no cultivator foreign key, so deleting
 * a character never removes the audit row.
 */
export const WorldPlayerDiscoveryV1Schema = z.strictObject({
  version: z.literal(1),
  discoveryId: z.uuid(),
  worldId: WorldWorldIdSchema,
  player: WorldPlayerActorRefSchema,
  subjectKind: WorldPlayerDiscoverySubjectKindSchema,
  subjectId: WorldStableIdSchema,
  worldRevision: WorldRevisionSchema,
  evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
  discoveredAt: z.iso.datetime({ offset: true }),
});

export type WorldPlayerDiscoverySubjectKind = z.infer<
  typeof WorldPlayerDiscoverySubjectKindSchema
>;
export type WorldPlayerDiscoveryV1 = z.infer<
  typeof WorldPlayerDiscoveryV1Schema
>;

export type WorldPlayerDiscoveryInput = Omit<
  WorldPlayerDiscoveryV1,
  'version' | 'discoveryId' | 'discoveredAt'
>;

export interface WorldPlayerDiscoveryKey {
  worldId: string;
  playerId: string;
  subjectKind: WorldPlayerDiscoverySubjectKind;
  subjectId: string;
}

type PlayerDiscoveryRow = typeof worldSimulationPlayerDiscoveries.$inferSelect;

function discoveryKeyLabel(input: WorldPlayerDiscoveryKey): string {
  return `${input.worldId}/${input.playerId}/${input.subjectKind}/${input.subjectId}`;
}

function assertDiscoveryKey(
  input: WorldPlayerDiscoveryKey,
): WorldPlayerDiscoveryKey {
  return {
    worldId: WorldWorldIdSchema.parse(input.worldId),
    playerId: z.uuid().parse(input.playerId),
    subjectKind: WorldPlayerDiscoverySubjectKindSchema.parse(input.subjectKind),
    subjectId: WorldStableIdSchema.parse(input.subjectId),
  };
}

export function toWorldPlayerDiscovery(
  row: PlayerDiscoveryRow,
): WorldPlayerDiscoveryV1 {
  return WorldPlayerDiscoveryV1Schema.parse({
    version: row.modelVersion,
    discoveryId: row.discoveryId,
    worldId: row.worldId,
    player: { kind: 'player', id: row.playerId },
    subjectKind: row.subjectKind,
    subjectId: row.subjectId,
    worldRevision: worldRevisionFromDb(row.worldRevision),
    evidenceRefs: row.evidenceRefs,
    discoveredAt: row.discoveredAt.toISOString(),
  });
}

export async function getWorldPlayerDiscovery(
  executor: DbExecutor,
  input: WorldPlayerDiscoveryKey,
): Promise<WorldPlayerDiscoveryV1 | null> {
  const key = assertDiscoveryKey(input);
  const [row] = await executor
    .select()
    .from(worldSimulationPlayerDiscoveries)
    .where(
      and(
        eq(worldSimulationPlayerDiscoveries.worldId, key.worldId),
        eq(worldSimulationPlayerDiscoveries.playerId, key.playerId),
        eq(worldSimulationPlayerDiscoveries.subjectKind, key.subjectKind),
        eq(worldSimulationPlayerDiscoveries.subjectId, key.subjectId),
      ),
    )
    .limit(1);
  return row ? toWorldPlayerDiscovery(row) : null;
}

/**
 * Records the first discovery of a subject for a player. The caller must hold
 * the world row lock and pass the world revision observed in that transaction.
 * A replay returns the first discovery; discovery does not advance the world or
 * entity revision.
 */
export async function insertWorldPlayerDiscoveryIfAbsent(
  tx: DbTransaction,
  input: WorldPlayerDiscoveryInput,
): Promise<{ created: boolean; discovery: WorldPlayerDiscoveryV1 }> {
  const key = assertDiscoveryKey({
    worldId: input.worldId,
    playerId: input.player.id,
    subjectKind: input.subjectKind,
    subjectId: input.subjectId,
  });
  const keyLabel = discoveryKeyLabel(key);
  const replay = await getWorldPlayerDiscovery(tx, key);
  if (replay) return { created: false, discovery: replay };

  const now = new Date();
  const discovery = WorldPlayerDiscoveryV1Schema.parse({
    version: 1,
    discoveryId: randomUUID(),
    ...input,
    discoveredAt: now.toISOString(),
  });

  const world = await getWorldState(tx, discovery.worldId);
  if (!world) {
    throw new WorldSimulationNotFoundError('world', discovery.worldId);
  }
  if (world.revision !== discovery.worldRevision) {
    throw new WorldSimulationConflictError(
      'player discovery',
      keyLabel,
      'the observed world revision no longer matches the locked world',
    );
  }

  let insertedRow: PlayerDiscoveryRow | undefined;
  try {
    [insertedRow] = await tx
      .insert(worldSimulationPlayerDiscoveries)
      .values({
        discoveryId: discovery.discoveryId,
        worldId: discovery.worldId,
        playerId: discovery.player.id,
        subjectKind: discovery.subjectKind,
        subjectId: discovery.subjectId,
        worldRevision: worldRevisionToDb(discovery.worldRevision),
        evidenceRefs: discovery.evidenceRefs,
        modelVersion: discovery.version,
        discoveredAt: now,
      })
      .onConflictDoNothing({
        target: [
          worldSimulationPlayerDiscoveries.worldId,
          worldSimulationPlayerDiscoveries.playerId,
          worldSimulationPlayerDiscoveries.subjectKind,
          worldSimulationPlayerDiscoveries.subjectId,
        ],
      })
      .returning();
  } catch (error) {
    if (!isWorldSimulationUniqueViolation(error)) throw error;
  }

  if (!insertedRow) {
    const existing = await getWorldPlayerDiscovery(tx, key);
    if (!existing) {
      throw new WorldSimulationConflictError(
        'player discovery',
        keyLabel,
        'the discovery insert was ignored without an existing row',
      );
    }
    return { created: false, discovery: existing };
  }
  return { created: true, discovery: toWorldPlayerDiscovery(insertedRow) };
}

/** Deterministic discovery order: subject kind, then stable subject id. */
export async function listWorldPlayerDiscoveries(
  executor: DbExecutor,
  worldId: string,
  playerId: string,
  filter: {
    subjectKind?: WorldPlayerDiscoverySubjectKind;
    limit?: number;
  } = {},
): Promise<WorldPlayerDiscoveryV1[]> {
  const world = WorldWorldIdSchema.parse(worldId);
  const player = z.uuid().parse(playerId);
  const subjectKind =
    filter.subjectKind === undefined
      ? undefined
      : WorldPlayerDiscoverySubjectKindSchema.parse(filter.subjectKind);
  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 500);
  const rows = await executor
    .select()
    .from(worldSimulationPlayerDiscoveries)
    .where(
      and(
        eq(worldSimulationPlayerDiscoveries.worldId, world),
        eq(worldSimulationPlayerDiscoveries.playerId, player),
        subjectKind === undefined
          ? undefined
          : eq(worldSimulationPlayerDiscoveries.subjectKind, subjectKind),
      ),
    )
    .orderBy(
      asc(worldSimulationPlayerDiscoveries.subjectKind),
      asc(worldSimulationPlayerDiscoveries.subjectId),
    )
    .limit(limit);
  return rows.map(toWorldPlayerDiscovery);
}
