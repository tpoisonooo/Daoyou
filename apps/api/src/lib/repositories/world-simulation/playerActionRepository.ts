import {
  WorldAmountSchema,
  WorldContentHashSchema,
  WorldKnowledgeRefSchema,
  WorldLocationRefSchema,
  WorldPlayerActorRefSchema,
  WorldPositiveAmountSchema,
  WorldResourceIdSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldWorldIdSchema,
  canonicalizeWorldSimulationJson,
} from '@daoyou/game-domain/world-simulation';
import type { DbExecutor, DbTransaction } from '@server/lib/drizzle/db.js';
import { worldSimulationPlayerActions } from '@server/lib/drizzle/schema.js';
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

export const WORLD_PLAYER_ACTION_KINDS = ['harvest', 'cache.claim'] as const;

export const WorldPlayerActionKindSchema = z.enum(WORLD_PLAYER_ACTION_KINDS);

export const WorldPlayerActionItemGrantV1Schema = z.strictObject({
  itemId: WorldStableIdSchema,
  quantity: WorldPositiveAmountSchema,
});

/**
 * Action results are audit facts. They reference item identities and canonical
 * decimal amount strings only; player inventory rows and resource events remain
 * outside the world-simulation tables.
 */
export const WorldPlayerActionResultV1Schema = z.discriminatedUnion('kind', [
  z.strictObject({
    version: z.literal(1),
    kind: z.literal('harvest'),
    granted: z.array(WorldPlayerActionItemGrantV1Schema).min(1).max(64),
    stockAmountAfter: WorldAmountSchema,
    stockCapacityAfter: WorldAmountSchema,
  }),
  z.strictObject({
    version: z.literal(1),
    kind: z.literal('cache.claim'),
    claimedItems: z.array(WorldPlayerActionItemGrantV1Schema).min(1).max(64),
  }),
]);

export const WorldPlayerActionEntityRefV1Schema = z.discriminatedUnion('kind', [
  z.strictObject({
    version: z.literal(1),
    kind: z.literal('stock'),
    worldId: WorldWorldIdSchema,
    resourceId: WorldResourceIdSchema,
    location: WorldLocationRefSchema,
  }),
  z.strictObject({
    version: z.literal(1),
    kind: z.literal('cache'),
    worldId: WorldWorldIdSchema,
    cacheId: WorldStableIdSchema,
  }),
]);

export const WorldPlayerActionV1Schema = z
  .strictObject({
    version: z.literal(1),
    actionId: z.uuid(),
    worldId: WorldWorldIdSchema,
    player: WorldPlayerActorRefSchema,
    actionKind: WorldPlayerActionKindSchema,
    requestId: z.uuid(),
    fingerprint: WorldContentHashSchema,
    worldRevisionBefore: WorldRevisionSchema,
    worldRevisionAfter: WorldRevisionSchema,
    entityRef: WorldPlayerActionEntityRefV1Schema,
    entityRevisionBefore: WorldRevisionSchema,
    entityRevisionAfter: WorldRevisionSchema,
    result: WorldPlayerActionResultV1Schema,
    evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .superRefine((action, ctx) => {
    if (action.entityRef.worldId !== action.worldId) {
      ctx.addIssue({
        code: 'custom',
        message: 'The action entity belongs to another world',
        path: ['entityRef', 'worldId'],
      });
    }
    if (action.result.kind !== action.actionKind) {
      ctx.addIssue({
        code: 'custom',
        message: 'The action result kind must match the action kind',
        path: ['result', 'kind'],
      });
    }
    const expectedEntityKind =
      action.actionKind === 'harvest' ? 'stock' : 'cache';
    if (action.entityRef.kind !== expectedEntityKind) {
      ctx.addIssue({
        code: 'custom',
        message: `A ${action.actionKind} action requires a ${expectedEntityKind} entity`,
        path: ['entityRef', 'kind'],
      });
    }
    if (action.worldRevisionAfter !== action.worldRevisionBefore + 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'A player action must advance the world revision exactly once',
        path: ['worldRevisionAfter'],
      });
    }
    if (action.entityRevisionAfter !== action.entityRevisionBefore + 1) {
      ctx.addIssue({
        code: 'custom',
        message:
          'A player action must advance its entity revision exactly once',
        path: ['entityRevisionAfter'],
      });
    }
  });

export type WorldPlayerActionKind = z.infer<typeof WorldPlayerActionKindSchema>;
export type WorldPlayerActionItemGrantV1 = z.infer<
  typeof WorldPlayerActionItemGrantV1Schema
>;
export type WorldPlayerActionResultV1 = z.infer<
  typeof WorldPlayerActionResultV1Schema
>;
export type WorldPlayerActionEntityRefV1 = z.infer<
  typeof WorldPlayerActionEntityRefV1Schema
>;
export type WorldPlayerActionV1 = z.infer<typeof WorldPlayerActionV1Schema>;

export type WorldPlayerActionInput = Omit<
  WorldPlayerActionV1,
  'version' | 'actionId' | 'createdAt'
>;

export interface WorldPlayerActionKey {
  worldId: string;
  playerId: string;
  actionKind: WorldPlayerActionKind;
  requestId: string;
}

type PlayerActionRow = typeof worldSimulationPlayerActions.$inferSelect;

function actionKeyLabel(input: WorldPlayerActionKey): string {
  return `${input.worldId}/${input.playerId}/${input.actionKind}/${input.requestId}`;
}

function assertActionKey(input: WorldPlayerActionKey): WorldPlayerActionKey {
  return {
    worldId: WorldWorldIdSchema.parse(input.worldId),
    playerId: z.uuid().parse(input.playerId),
    actionKind: WorldPlayerActionKindSchema.parse(input.actionKind),
    requestId: z.uuid().parse(input.requestId),
  };
}

export function toWorldPlayerAction(row: PlayerActionRow): WorldPlayerActionV1 {
  return WorldPlayerActionV1Schema.parse({
    version: row.modelVersion,
    actionId: row.actionId,
    worldId: row.worldId,
    player: { kind: 'player', id: row.playerId },
    actionKind: row.actionKind,
    requestId: row.requestId,
    fingerprint: row.fingerprint,
    worldRevisionBefore: worldRevisionFromDb(row.worldRevisionBefore),
    worldRevisionAfter: worldRevisionFromDb(row.worldRevisionAfter),
    entityRef: row.entityRef,
    entityRevisionBefore: worldRevisionFromDb(row.entityRevisionBefore),
    entityRevisionAfter: worldRevisionFromDb(row.entityRevisionAfter),
    result: row.result,
    evidenceRefs: row.evidenceRefs,
    createdAt: row.createdAt.toISOString(),
  });
}

function actionComparable(action: WorldPlayerActionV1): unknown {
  return {
    worldId: action.worldId,
    player: action.player,
    actionKind: action.actionKind,
    requestId: action.requestId,
    fingerprint: action.fingerprint,
    worldRevisionBefore: action.worldRevisionBefore,
    worldRevisionAfter: action.worldRevisionAfter,
    entityRef: action.entityRef,
    entityRevisionBefore: action.entityRevisionBefore,
    entityRevisionAfter: action.entityRevisionAfter,
    result: action.result,
    evidenceRefs: action.evidenceRefs,
  };
}

function compareStoredAction(
  existing: WorldPlayerActionV1,
  requested: WorldPlayerActionV1,
  key: string,
): void {
  if (existing.fingerprint !== requested.fingerprint) {
    throw new WorldSimulationConflictError(
      'player action',
      key,
      'the stored receipt belongs to a different request fingerprint',
    );
  }
  if (
    canonicalizeWorldSimulationJson(actionComparable(existing)) !==
    canonicalizeWorldSimulationJson(actionComparable(requested))
  ) {
    throw new WorldSimulationConflictError(
      'player action',
      key,
      'the stored receipt differs from the requested action result',
    );
  }
}

export async function getWorldPlayerAction(
  executor: DbExecutor,
  input: WorldPlayerActionKey,
): Promise<WorldPlayerActionV1 | null> {
  const key = assertActionKey(input);
  const [row] = await executor
    .select()
    .from(worldSimulationPlayerActions)
    .where(
      and(
        eq(worldSimulationPlayerActions.worldId, key.worldId),
        eq(worldSimulationPlayerActions.playerId, key.playerId),
        eq(worldSimulationPlayerActions.actionKind, key.actionKind),
        eq(worldSimulationPlayerActions.requestId, key.requestId),
      ),
    )
    .limit(1);
  return row ? toWorldPlayerAction(row) : null;
}

/**
 * Records a permanent harvest or cache-claim receipt. The caller must already
 * hold the world row lock and have advanced the world revision (and the entity
 * revision) in this transaction. A replay with the same world/player/kind/
 * request identity returns the stored receipt; a different fingerprint or a
 * different result for the same request is a conflict.
 */
export async function recordWorldPlayerAction(
  tx: DbTransaction,
  input: WorldPlayerActionInput,
): Promise<{ created: boolean; action: WorldPlayerActionV1 }> {
  const now = new Date();
  const action = WorldPlayerActionV1Schema.parse({
    version: 1,
    actionId: randomUUID(),
    ...input,
    createdAt: now.toISOString(),
  });
  const key = assertActionKey({
    worldId: action.worldId,
    playerId: action.player.id,
    actionKind: action.actionKind,
    requestId: action.requestId,
  });
  const keyLabel = actionKeyLabel(key);

  const replay = await getWorldPlayerAction(tx, key);
  if (replay) {
    compareStoredAction(replay, action, keyLabel);
    return { created: false, action: replay };
  }

  const world = await getWorldState(tx, action.worldId);
  if (!world) {
    throw new WorldSimulationNotFoundError('world', action.worldId);
  }
  if (world.revision !== action.worldRevisionAfter) {
    throw new WorldSimulationConflictError(
      'player action',
      keyLabel,
      'the world revision has not advanced to the receipt revision',
    );
  }

  let insertedRow: PlayerActionRow | undefined;
  try {
    [insertedRow] = await tx
      .insert(worldSimulationPlayerActions)
      .values({
        actionId: action.actionId,
        worldId: action.worldId,
        playerId: action.player.id,
        actionKind: action.actionKind,
        requestId: action.requestId,
        fingerprint: action.fingerprint,
        worldRevisionBefore: worldRevisionToDb(action.worldRevisionBefore),
        worldRevisionAfter: worldRevisionToDb(action.worldRevisionAfter),
        entityKind: action.entityRef.kind,
        entityRef: action.entityRef,
        entityRevisionBefore: worldRevisionToDb(action.entityRevisionBefore),
        entityRevisionAfter: worldRevisionToDb(action.entityRevisionAfter),
        result: action.result,
        evidenceRefs: action.evidenceRefs,
        modelVersion: action.version,
        createdAt: now,
      })
      .onConflictDoNothing({
        target: [
          worldSimulationPlayerActions.worldId,
          worldSimulationPlayerActions.playerId,
          worldSimulationPlayerActions.actionKind,
          worldSimulationPlayerActions.requestId,
        ],
      })
      .returning();
  } catch (error) {
    if (!isWorldSimulationUniqueViolation(error)) throw error;
  }

  if (!insertedRow) {
    const existing = await getWorldPlayerAction(tx, key);
    if (!existing) {
      throw new WorldSimulationConflictError(
        'player action',
        keyLabel,
        'the receipt insert was ignored without an existing row',
      );
    }
    compareStoredAction(existing, action, keyLabel);
    return { created: false, action: existing };
  }
  return { created: true, action: toWorldPlayerAction(insertedRow) };
}

/** Deterministic newest-last action history for one player. */
export async function listWorldPlayerActions(
  executor: DbExecutor,
  worldId: string,
  playerId: string,
  filter: { actionKind?: WorldPlayerActionKind; limit?: number } = {},
): Promise<WorldPlayerActionV1[]> {
  const world = WorldWorldIdSchema.parse(worldId);
  const player = z.uuid().parse(playerId);
  const actionKind =
    filter.actionKind === undefined
      ? undefined
      : WorldPlayerActionKindSchema.parse(filter.actionKind);
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);
  const rows = await executor
    .select()
    .from(worldSimulationPlayerActions)
    .where(
      and(
        eq(worldSimulationPlayerActions.worldId, world),
        eq(worldSimulationPlayerActions.playerId, player),
        actionKind === undefined
          ? undefined
          : eq(worldSimulationPlayerActions.actionKind, actionKind),
      ),
    )
    .orderBy(
      asc(worldSimulationPlayerActions.createdAt),
      asc(worldSimulationPlayerActions.actionId),
    )
    .limit(limit);
  return rows.map(toWorldPlayerAction);
}
