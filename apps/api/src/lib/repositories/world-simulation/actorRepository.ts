import {
  WorldDoctrineRevisionV1Schema,
  WorldKnowledgeRefSchema,
  WorldLocationRefSchema,
  WorldNpcAliasSchema,
  WorldNpcPlayerRelationV1Schema,
  WorldNpcStateV1Schema,
  WorldPlayerActorRefSchema,
  WorldRelationScoresSchema,
  WorldStableIdSchema,
  WorldWorldIdSchema,
  canonicalizeWorldSimulationJson,
  type WorldDoctrineRevisionV1,
  type WorldKnowledgeRef,
  type WorldLocationRef,
  type WorldNpcActorRef,
  type WorldNpcAlias,
  type WorldNpcPlayerRelationV1,
  type WorldNpcStateV1,
  type WorldPlayerActorRef,
  type WorldRelationScores,
} from '@daoyou/game-domain/world-simulation';
import type {
  DbExecutor,
  DbTransaction,
} from '@server/lib/drizzle/db.js';
import {
  worldSimulationActors,
  worldSimulationDoctrineRevisions,
  worldSimulationNpcPlayerRelations,
  worldSimulationNpcStates,
} from '@server/lib/drizzle/schema.js';
import { and, asc, eq } from 'drizzle-orm';
import {
  compareWorldSimulationKeys,
  worldActorKeyOf,
  worldLocationKeyOf,
  worldRevisionFromDb,
  worldRevisionToDb,
} from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationIntegrityError,
  WorldSimulationNotFoundError,
} from './errors.js';

export interface WorldActorSeedInput {
  worldId: string;
  actorKind: 'faction' | 'npc' | 'aggregate';
  actorId: string;
  displayName: string;
  homeLocation: WorldLocationRef;
  storyProtected?: boolean;
  npcRole?: 'core' | 'simulated';
  sectId?: string;
  aliases?: WorldNpcAlias[];
  sourceRefs?: WorldKnowledgeRef[];
  metadata?: Record<string, unknown>;
}

export interface WorldActorRow {
  worldId: string;
  actorKey: string;
  actorKind: 'faction' | 'npc' | 'aggregate';
  actorId: string;
  displayName: string;
  homeLocation: WorldLocationRef;
  storyProtected: boolean;
  npcRole: 'core' | 'simulated' | null;
  sectId: string | null;
  aliases: WorldNpcAlias[];
  sourceRefs: WorldKnowledgeRef[];
  metadata: Record<string, unknown>;
}

type ActorRow = typeof worldSimulationActors.$inferSelect;
type NpcStateRow = typeof worldSimulationNpcStates.$inferSelect;
type NpcPlayerRelationRow =
  typeof worldSimulationNpcPlayerRelations.$inferSelect;
type DoctrineRevisionRow =
  typeof worldSimulationDoctrineRevisions.$inferSelect;

function npcIdFromActorKey(actorKey: string): string {
  return actorKey.slice('npc:'.length);
}

function toActorRow(row: ActorRow): WorldActorRow {
  return {
    worldId: row.worldId,
    actorKey: row.actorKey,
    actorKind: row.actorKind,
    actorId: row.actorId,
    displayName: row.displayName,
    homeLocation: row.homeLocation,
    storyProtected: row.storyProtected,
    npcRole: row.npcRole ?? null,
    sectId: row.sectId ?? null,
    aliases: row.aliases,
    sourceRefs: row.sourceRefs,
    metadata: row.metadata,
  };
}

function toNpcState(row: NpcStateRow): WorldNpcStateV1 {
  return WorldNpcStateV1Schema.parse({
    version: 1,
    worldId: row.worldId,
    npc: { kind: 'npc', id: npcIdFromActorKey(row.npcActorKey) },
    status: row.status,
    location: row.location,
    revision: worldRevisionFromDb(row.revision),
  });
}

export function toWorldNpcPlayerRelation(
  row: NpcPlayerRelationRow,
): WorldNpcPlayerRelationV1 {
  return WorldNpcPlayerRelationV1Schema.parse({
    version: 1,
    worldId: row.worldId,
    npc: { kind: 'npc', id: npcIdFromActorKey(row.npcActorKey) },
    player: { kind: 'player', id: row.playerId },
    scores: {
      familiarity: row.familiarity,
      trust: row.trust,
      debt: row.debt,
      fear: row.fear,
    },
    revision: worldRevisionFromDb(row.revision),
    evidenceRefs: row.evidenceRefs,
  });
}

function toDoctrineRevision(row: DoctrineRevisionRow): WorldDoctrineRevisionV1 {
  return WorldDoctrineRevisionV1Schema.parse({
    version: 1,
    worldId: row.worldId,
    npc: { kind: 'npc', id: npcIdFromActorKey(row.npcActorKey) },
    revisionId: row.revisionId,
    ...(row.basedOnRevisionId
      ? { basedOnRevisionId: row.basedOnRevisionId }
      : {}),
    doctrineRef: row.doctrineRef,
    evidenceRefs: row.evidenceRefs,
    summary: row.summary,
    worldRevision: worldRevisionFromDb(row.worldRevision),
  });
}

function validateActorSeed(input: WorldActorSeedInput) {
  WorldWorldIdSchema.parse(input.worldId);
  WorldStableIdSchema.parse(input.actorId);
  WorldLocationRefSchema.parse(input.homeLocation);
  const displayName = input.displayName.trim();
  if (displayName.length < 1 || displayName.length > 64) {
    throw new Error('World actor displayName must contain 1-64 characters');
  }
  const aliases = (input.aliases ?? []).map((alias) =>
    WorldNpcAliasSchema.parse(alias),
  );
  if (aliases.length > 16) {
    throw new Error('World actor aliases exceed the 16 alias limit');
  }
  if (
    new Set(aliases.map((alias) => `${alias.source}:${alias.sourceId}`))
      .size !== aliases.length
  ) {
    throw new Error('World actor aliases must be unique');
  }
  const sourceRefs = (input.sourceRefs ?? []).map((ref) =>
    WorldKnowledgeRefSchema.parse(ref),
  );
  if (sourceRefs.length > 16) {
    throw new Error('World actor sourceRefs exceed the 16 reference limit');
  }
  const npcRole = input.actorKind === 'npc' ? input.npcRole : undefined;
  if (input.actorKind === 'npc' && !npcRole) {
    throw new Error('NPC actors require a role');
  }
  if (input.actorKind !== 'npc' && npcRole !== undefined) {
    throw new Error('Only NPC actors may carry a role');
  }
  if (input.storyProtected && input.actorKind !== 'npc') {
    throw new Error('Only NPC actors can be story protected');
  }
  if (input.sectId && input.actorKind !== 'faction') {
    throw new Error('Only faction actors may carry a sectId');
  }
  return {
    displayName,
    aliases,
    sourceRefs,
    npcRole: npcRole ?? null,
    storyProtected: input.storyProtected ?? false,
    sectId: input.sectId ?? null,
  };
}

function actorSeedComparable(
  input: WorldActorSeedInput,
  validated: ReturnType<typeof validateActorSeed>,
) {
  return canonicalizeWorldSimulationJson({
    actorKind: input.actorKind,
    actorId: input.actorId,
    displayName: validated.displayName,
    homeLocation: input.homeLocation,
    storyProtected: validated.storyProtected,
    npcRole: validated.npcRole,
    sectId: validated.sectId,
    aliases: validated.aliases,
    sourceRefs: validated.sourceRefs,
    metadata: input.metadata ?? {},
  });
}

export async function getActorByKey(
  executor: DbExecutor,
  worldId: string,
  actorKey: string,
): Promise<WorldActorRow | null> {
  const [row] = await executor
    .select()
    .from(worldSimulationActors)
    .where(
      and(
        eq(worldSimulationActors.worldId, worldId),
        eq(worldSimulationActors.actorKey, actorKey),
      ),
    )
    .limit(1);
  return row ? toActorRow(row) : null;
}

/** Deterministic catalog input; actor keys are the stable identity order. */
export async function listActorRows(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldActorRow[]> {
  const rows = await executor
    .select()
    .from(worldSimulationActors)
    .where(eq(worldSimulationActors.worldId, worldId))
    .orderBy(asc(worldSimulationActors.actorKey));
  return rows.map(toActorRow);
}

export async function insertActorIfAbsent(
  executor: DbExecutor,
  input: WorldActorSeedInput,
): Promise<{ created: boolean; actor: WorldActorRow }> {
  const validated = validateActorSeed(input);
  const actorKey = `${input.actorKind}:${input.actorId}`;
  const [inserted] = await executor
    .insert(worldSimulationActors)
    .values({
      worldId: input.worldId,
      actorKey,
      actorKind: input.actorKind,
      actorId: input.actorId,
      displayName: validated.displayName,
      homeLocation: input.homeLocation,
      storyProtected: validated.storyProtected,
      npcRole: validated.npcRole,
      sectId: validated.sectId,
      aliases: validated.aliases,
      sourceRefs: validated.sourceRefs,
      metadata: input.metadata ?? {},
    })
    .onConflictDoNothing({
      target: [worldSimulationActors.worldId, worldSimulationActors.actorKey],
    })
    .returning();
  if (inserted) return { created: true, actor: toActorRow(inserted) };

  const existing = await getActorByKey(executor, input.worldId, actorKey);
  if (!existing) {
    throw new Error('Actor insert was ignored without an existing row');
  }
  const existingComparable = canonicalizeWorldSimulationJson({
    actorKind: existing.actorKind,
    actorId: existing.actorId,
    displayName: existing.displayName,
    homeLocation: existing.homeLocation,
    storyProtected: existing.storyProtected,
    npcRole: existing.npcRole,
    sectId: existing.sectId,
    aliases: existing.aliases,
    sourceRefs: existing.sourceRefs,
    metadata: existing.metadata,
  });
  if (existingComparable !== actorSeedComparable(input, validated)) {
    throw new WorldSimulationConflictError(
      'world actor',
      `${input.worldId}/${actorKey}`,
      'stored actor identity differs from the seed',
    );
  }
  return { created: false, actor: existing };
}

export async function getNpcState(
  executor: DbExecutor,
  worldId: string,
  npc: WorldNpcActorRef,
): Promise<WorldNpcStateV1 | null> {
  const npcActorKey = worldActorKeyOf(npc);
  const [row] = await executor
    .select()
    .from(worldSimulationNpcStates)
    .where(
      and(
        eq(worldSimulationNpcStates.worldId, worldId),
        eq(worldSimulationNpcStates.npcActorKey, npcActorKey),
      ),
    )
    .limit(1);
  return row ? toNpcState(row) : null;
}

export async function listNpcStates(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldNpcStateV1[]> {
  const rows = await executor
    .select()
    .from(worldSimulationNpcStates)
    .where(eq(worldSimulationNpcStates.worldId, worldId))
    .orderBy(asc(worldSimulationNpcStates.npcActorKey));
  return rows.map(toNpcState);
}

export async function insertNpcStateIfAbsent(
  executor: DbExecutor,
  state: WorldNpcStateV1,
): Promise<{ created: boolean; state: WorldNpcStateV1 }> {
  const parsed = WorldNpcStateV1Schema.parse(state);
  const npcActorKey = worldActorKeyOf(parsed.npc);
  const locationKey = worldLocationKeyOf(parsed.location);
  const [inserted] = await executor
    .insert(worldSimulationNpcStates)
    .values({
      worldId: parsed.worldId,
      npcActorKey,
      status: parsed.status,
      locationKey,
      location: parsed.location,
      revision: worldRevisionToDb(parsed.revision),
      modelVersion: parsed.version,
    })
    .onConflictDoNothing({
      target: [
        worldSimulationNpcStates.worldId,
        worldSimulationNpcStates.npcActorKey,
      ],
    })
    .returning();
  if (inserted) return { created: true, state: toNpcState(inserted) };

  const existing = await getNpcState(executor, parsed.worldId, parsed.npc);
  if (!existing) {
    throw new Error('NPC state insert was ignored without an existing row');
  }
  return { created: false, state: existing };
}

export async function lockNpcState(
  tx: DbTransaction,
  worldId: string,
  npc: WorldNpcActorRef,
): Promise<WorldNpcStateV1> {
  const npcActorKey = worldActorKeyOf(npc);
  const [row] = await tx
    .select()
    .from(worldSimulationNpcStates)
    .where(
      and(
        eq(worldSimulationNpcStates.worldId, worldId),
        eq(worldSimulationNpcStates.npcActorKey, npcActorKey),
      ),
    )
    .for('update')
    .limit(1);
  if (!row) {
    throw new WorldSimulationNotFoundError('npc state', `${worldId}/${npcActorKey}`);
  }
  return toNpcState(row);
}

/** CAS update for NPC terminal state or location changes. */
export async function updateNpcStateCas(
  tx: DbTransaction,
  input: {
    worldId: string;
    npc: WorldNpcActorRef;
    expectedRevision: number;
    revision: number;
    status: WorldNpcStateV1['status'];
    location: WorldLocationRef;
  },
): Promise<WorldNpcStateV1> {
  if (input.revision !== input.expectedRevision + 1) {
    throw new Error('NPC state delta must advance the revision exactly once');
  }
  const npcActorKey = worldActorKeyOf(input.npc);
  const location = WorldLocationRefSchema.parse(input.location);
  const [row] = await tx
    .update(worldSimulationNpcStates)
    .set({
      status: input.status,
      locationKey: worldLocationKeyOf(location),
      location,
      revision: worldRevisionToDb(input.revision),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(worldSimulationNpcStates.worldId, input.worldId),
        eq(worldSimulationNpcStates.npcActorKey, npcActorKey),
        eq(
          worldSimulationNpcStates.revision,
          worldRevisionToDb(input.expectedRevision),
        ),
      ),
    )
    .returning();
  if (!row) {
    throw new WorldSimulationConflictError(
      'npc state',
      `${input.worldId}/${npcActorKey}`,
      'expected revision no longer matches the stored NPC state',
    );
  }
  return toNpcState(row);
}

export async function getNpcPlayerRelation(
  executor: DbExecutor,
  worldId: string,
  npc: WorldNpcActorRef,
  player: WorldPlayerActorRef,
): Promise<WorldNpcPlayerRelationV1 | null> {
  const npcActorKey = worldActorKeyOf(npc);
  const playerRef = WorldPlayerActorRefSchema.parse(player);
  const [row] = await executor
    .select()
    .from(worldSimulationNpcPlayerRelations)
    .where(
      and(
        eq(worldSimulationNpcPlayerRelations.worldId, worldId),
        eq(worldSimulationNpcPlayerRelations.npcActorKey, npcActorKey),
        eq(worldSimulationNpcPlayerRelations.playerId, playerRef.id),
      ),
    )
    .limit(1);
  return row ? toWorldNpcPlayerRelation(row) : null;
}

export async function listNpcPlayerRelations(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldNpcPlayerRelationV1[]> {
  const rows = await executor
    .select()
    .from(worldSimulationNpcPlayerRelations)
    .where(eq(worldSimulationNpcPlayerRelations.worldId, worldId))
    .orderBy(
      asc(worldSimulationNpcPlayerRelations.npcActorKey),
      asc(worldSimulationNpcPlayerRelations.playerId),
    );
  return rows.map(toWorldNpcPlayerRelation);
}

export async function lockNpcPlayerRelation(
  tx: DbTransaction,
  worldId: string,
  npc: WorldNpcActorRef,
  player: WorldPlayerActorRef,
): Promise<WorldNpcPlayerRelationV1> {
  const npcActorKey = worldActorKeyOf(npc);
  const playerRef = WorldPlayerActorRefSchema.parse(player);
  const [row] = await tx
    .select()
    .from(worldSimulationNpcPlayerRelations)
    .where(
      and(
        eq(worldSimulationNpcPlayerRelations.worldId, worldId),
        eq(worldSimulationNpcPlayerRelations.npcActorKey, npcActorKey),
        eq(worldSimulationNpcPlayerRelations.playerId, playerRef.id),
      ),
    )
    .for('update')
    .limit(1);
  if (!row) {
    throw new WorldSimulationNotFoundError(
      'npc player relation',
      `${worldId}/${npcActorKey}/${playerRef.id}`,
    );
  }
  return toWorldNpcPlayerRelation(row);
}

/**
 * Create-or-CAS relation update. A new relation starts at revision 1 to match
 * the merged rules reducer; updates write the caller's exact final revision.
 */
export async function upsertNpcPlayerRelationCas(
  tx: DbTransaction,
  input: {
    worldId: string;
    npc: WorldNpcActorRef;
    player: WorldPlayerActorRef;
    scores: WorldRelationScores;
    evidenceRefs: WorldKnowledgeRef[];
    expectedRevision: number;
    revision: number;
  },
): Promise<WorldNpcPlayerRelationV1> {
  const npcActorKey = worldActorKeyOf(input.npc);
  const playerRef = WorldPlayerActorRefSchema.parse(input.player);
  const scores = WorldRelationScoresSchema.parse(input.scores);
  const evidenceRefs = input.evidenceRefs.map((ref) =>
    WorldKnowledgeRefSchema.parse(ref),
  );
  if (evidenceRefs.length < 1 || evidenceRefs.length > 16) {
    throw new Error('Relation evidence must contain 1-16 references');
  }
  if (input.expectedRevision === 0) {
    if (input.revision !== 1) {
      throw new Error('A new relation must be written at revision 1');
    }
    const [inserted] = await tx
      .insert(worldSimulationNpcPlayerRelations)
      .values({
        worldId: input.worldId,
        npcActorKey,
        playerId: playerRef.id,
        familiarity: scores.familiarity,
        trust: scores.trust,
        debt: scores.debt,
        fear: scores.fear,
        revision: worldRevisionToDb(input.revision),
        evidenceRefs,
      })
      .onConflictDoNothing({
        target: [
          worldSimulationNpcPlayerRelations.worldId,
          worldSimulationNpcPlayerRelations.npcActorKey,
          worldSimulationNpcPlayerRelations.playerId,
        ],
      })
      .returning();
    if (inserted) return toWorldNpcPlayerRelation(inserted);
    throw new WorldSimulationConflictError(
      'npc player relation',
      `${input.worldId}/${npcActorKey}/${playerRef.id}`,
      'a relation already exists at the expected creation revision',
    );
  }
  if (input.revision !== input.expectedRevision + 1) {
    throw new Error('Relation delta must advance the revision exactly once');
  }
  const [row] = await tx
    .update(worldSimulationNpcPlayerRelations)
    .set({
      familiarity: scores.familiarity,
      trust: scores.trust,
      debt: scores.debt,
      fear: scores.fear,
      evidenceRefs,
      revision: worldRevisionToDb(input.revision),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(worldSimulationNpcPlayerRelations.worldId, input.worldId),
        eq(worldSimulationNpcPlayerRelations.npcActorKey, npcActorKey),
        eq(worldSimulationNpcPlayerRelations.playerId, playerRef.id),
        eq(
          worldSimulationNpcPlayerRelations.revision,
          worldRevisionToDb(input.expectedRevision),
        ),
      ),
    )
    .returning();
  if (!row) {
    throw new WorldSimulationConflictError(
      'npc player relation',
      `${input.worldId}/${npcActorKey}/${playerRef.id}`,
      'expected revision no longer matches the stored relation',
    );
  }
  return toWorldNpcPlayerRelation(row);
}

/** Doctrine revisions are immutable audit records; duplicates must be identical. */
export async function insertDoctrineRevisionIfAbsent(
  executor: DbExecutor,
  revision: WorldDoctrineRevisionV1,
): Promise<{ created: boolean; revision: WorldDoctrineRevisionV1 }> {
  const parsed = WorldDoctrineRevisionV1Schema.parse(revision);
  const npcActorKey = worldActorKeyOf(parsed.npc);
  const [inserted] = await executor
    .insert(worldSimulationDoctrineRevisions)
    .values({
      worldId: parsed.worldId,
      revisionId: parsed.revisionId,
      npcActorKey,
      basedOnRevisionId: parsed.basedOnRevisionId ?? null,
      doctrineRef: parsed.doctrineRef,
      evidenceRefs: parsed.evidenceRefs,
      summary: parsed.summary,
      worldRevision: worldRevisionToDb(parsed.worldRevision),
      modelVersion: parsed.version,
    })
    .onConflictDoNothing({
      target: [
        worldSimulationDoctrineRevisions.worldId,
        worldSimulationDoctrineRevisions.revisionId,
      ],
    })
    .returning();
  if (inserted) return { created: true, revision: toDoctrineRevision(inserted) };

  const [existingRow] = await executor
    .select()
    .from(worldSimulationDoctrineRevisions)
    .where(
      and(
        eq(worldSimulationDoctrineRevisions.worldId, parsed.worldId),
        eq(worldSimulationDoctrineRevisions.revisionId, parsed.revisionId),
      ),
    )
    .limit(1);
  if (!existingRow) {
    throw new Error('Doctrine revision insert was ignored without an existing row');
  }
  const existing = toDoctrineRevision(existingRow);
  if (
    canonicalizeWorldSimulationJson(existing) !==
    canonicalizeWorldSimulationJson(parsed)
  ) {
    throw new WorldSimulationConflictError(
      'doctrine revision',
      `${parsed.worldId}/${parsed.revisionId}`,
      'stored revision differs from the requested revision',
    );
  }
  return { created: false, revision: existing };
}

function orderDoctrineChain(
  npcActorKey: string,
  doctrineRef: string,
  revisions: WorldDoctrineRevisionV1[],
): WorldDoctrineRevisionV1[] {
  const chainKey = `${npcActorKey}/${doctrineRef}`;
  const byRevisionId = new Map<string, WorldDoctrineRevisionV1>();
  for (const revision of revisions) {
    if (byRevisionId.has(revision.revisionId)) {
      throw new WorldSimulationIntegrityError(
        'doctrine chain',
        chainKey,
        `duplicate revision id ${revision.revisionId}`,
      );
    }
    byRevisionId.set(revision.revisionId, revision);
  }

  const children = new Map<string, WorldDoctrineRevisionV1[]>();
  const roots: WorldDoctrineRevisionV1[] = [];
  for (const revision of revisions) {
    if (!revision.basedOnRevisionId) {
      roots.push(revision);
      continue;
    }
    const base = byRevisionId.get(revision.basedOnRevisionId);
    if (!base) {
      throw new WorldSimulationIntegrityError(
        'doctrine chain',
        chainKey,
        `revision ${revision.revisionId} names an unknown basis ${revision.basedOnRevisionId}`,
      );
    }
    const siblings = children.get(revision.basedOnRevisionId) ?? [];
    siblings.push(revision);
    children.set(revision.basedOnRevisionId, siblings);
  }

  if (roots.length === 0) {
    throw new WorldSimulationIntegrityError(
      'doctrine chain',
      chainKey,
      'no root revision exists (cycle)',
    );
  }
  if (roots.length > 1) {
    throw new WorldSimulationIntegrityError(
      'doctrine chain',
      chainKey,
      'multiple root revisions make the head ambiguous',
    );
  }

  const ordered: WorldDoctrineRevisionV1[] = [];
  let current: WorldDoctrineRevisionV1 | undefined = roots[0];
  while (current) {
    ordered.push(current);
    const next: WorldDoctrineRevisionV1[] =
      children.get(current.revisionId) ?? [];
    if (next.length > 1) {
      throw new WorldSimulationIntegrityError(
        'doctrine chain',
        chainKey,
        `revision ${current.revisionId} branches into multiple successors`,
      );
    }
    current = next[0];
  }
  if (ordered.length !== revisions.length) {
    throw new WorldSimulationIntegrityError(
      'doctrine chain',
      chainKey,
      'revisions are not connected to the single chain root',
    );
  }
  return ordered;
}

/**
 * Returns every NPC doctrine revision in chain order. Each npc/doctrineRef
 * chain must be linear so the last revision is unambiguously the head.
 */
export async function listDoctrineRevisions(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldDoctrineRevisionV1[]> {
  const rows = await executor
    .select()
    .from(worldSimulationDoctrineRevisions)
    .where(eq(worldSimulationDoctrineRevisions.worldId, worldId))
    .orderBy(
      asc(worldSimulationDoctrineRevisions.npcActorKey),
      asc(worldSimulationDoctrineRevisions.doctrineRef),
      asc(worldSimulationDoctrineRevisions.worldRevision),
      asc(worldSimulationDoctrineRevisions.createdAt),
      asc(worldSimulationDoctrineRevisions.revisionId),
    );
  const groups = new Map<string, WorldDoctrineRevisionV1[]>();
  for (const row of rows) {
    const revision = toDoctrineRevision(row);
    const groupKey = `${worldActorKeyOf(revision.npc)}\u0000${revision.doctrineRef}`;
    const group = groups.get(groupKey) ?? [];
    group.push(revision);
    groups.set(groupKey, group);
  }
  const ordered: WorldDoctrineRevisionV1[] = [];
  for (const groupKey of [...groups.keys()].sort(compareWorldSimulationKeys)) {
    const group = groups.get(groupKey);
    if (!group) continue;
    const [npcActorKey, doctrineRef] = groupKey.split('\u0000');
    ordered.push(
      ...orderDoctrineChain(npcActorKey ?? '', doctrineRef ?? '', group),
    );
  }
  return ordered;
}
