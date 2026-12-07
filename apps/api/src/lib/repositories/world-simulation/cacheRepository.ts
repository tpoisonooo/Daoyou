import {
  WorldActorRefSchema,
  WorldCacheV1Schema,
  canonicalizeWorldSimulationJson,
  type WorldActorRef,
  type WorldCacheV1,
} from '@daoyou/game-domain/world-simulation';
import type {
  DbExecutor,
  DbTransaction,
} from '@server/lib/drizzle/db.js';
import { worldSimulationCaches } from '@server/lib/drizzle/schema.js';
import { and, asc, eq } from 'drizzle-orm';
import {
  worldActorKeyOf,
  worldLocationKeyOf,
  worldRevisionFromDb,
  worldRevisionToDb,
} from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationNotFoundError,
} from './errors.js';

type CacheRow = typeof worldSimulationCaches.$inferSelect;

export function toWorldCache(row: CacheRow): WorldCacheV1 {
  return WorldCacheV1Schema.parse({
    version: 1,
    worldId: row.worldId,
    cacheId: row.cacheId,
    location: row.location,
    sourceActor: row.sourceActor,
    items: row.items,
    status: row.status,
    ...(row.claimedBy ? { claimedBy: row.claimedBy } : {}),
    revision: worldRevisionFromDb(row.revision),
  });
}

function cachePredicate(worldId: string, cacheId: string) {
  return and(
    eq(worldSimulationCaches.worldId, worldId),
    eq(worldSimulationCaches.cacheId, cacheId),
  );
}

export async function getCache(
  executor: DbExecutor,
  worldId: string,
  cacheId: string,
): Promise<WorldCacheV1 | null> {
  const [row] = await executor
    .select()
    .from(worldSimulationCaches)
    .where(cachePredicate(worldId, cacheId))
    .limit(1);
  return row ? toWorldCache(row) : null;
}

export async function listCaches(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldCacheV1[]> {
  const rows = await executor
    .select()
    .from(worldSimulationCaches)
    .where(eq(worldSimulationCaches.worldId, worldId))
    .orderBy(asc(worldSimulationCaches.cacheId));
  return rows.map(toWorldCache);
}

export async function lockCache(
  tx: DbTransaction,
  worldId: string,
  cacheId: string,
): Promise<WorldCacheV1> {
  const [row] = await tx
    .select()
    .from(worldSimulationCaches)
    .where(cachePredicate(worldId, cacheId))
    .for('update')
    .limit(1);
  if (!row) {
    throw new WorldSimulationNotFoundError(
      'cache',
      `${worldId}/${cacheId}`,
    );
  }
  return toWorldCache(row);
}

/**
 * Cache creation is idempotent by cacheId. An existing cache may already be
 * claimed or decayed; that is still the same cache, not a second generation.
 */
export async function insertCacheIfAbsent(
  executor: DbExecutor,
  cache: WorldCacheV1,
  createdWorldRevision: number,
): Promise<{ created: boolean; cache: WorldCacheV1 }> {
  const parsed = WorldCacheV1Schema.parse(cache);
  if (parsed.status !== 'available') {
    throw new Error('New caches must start in the available state');
  }
  const sourceActorKey = worldActorKeyOf(parsed.sourceActor);
  const locationKey = worldLocationKeyOf(parsed.location);
  const [inserted] = await executor
    .insert(worldSimulationCaches)
    .values({
      worldId: parsed.worldId,
      cacheId: parsed.cacheId,
      locationKey,
      location: parsed.location,
      sourceActorKey,
      sourceActor: parsed.sourceActor,
      items: parsed.items,
      status: parsed.status,
      claimedByKey: parsed.claimedBy
        ? worldActorKeyOf(parsed.claimedBy)
        : null,
      claimedBy: parsed.claimedBy ?? null,
      revision: worldRevisionToDb(parsed.revision),
      createdWorldRevision: worldRevisionToDb(createdWorldRevision),
      modelVersion: parsed.version,
      claimedAt: null,
    })
    .onConflictDoNothing({
      target: [worldSimulationCaches.worldId, worldSimulationCaches.cacheId],
    })
    .returning();
  if (inserted) return { created: true, cache: toWorldCache(inserted) };

  const existing = await getCache(executor, parsed.worldId, parsed.cacheId);
  if (!existing) {
    throw new Error('Cache insert was ignored without an existing row');
  }
  if (
    worldActorKeyOf(existing.sourceActor) !== sourceActorKey ||
    worldLocationKeyOf(existing.location) !== locationKey ||
    canonicalizeWorldSimulationJson(existing.items) !==
      canonicalizeWorldSimulationJson(parsed.items)
  ) {
    throw new WorldSimulationConflictError(
      'cache',
      `${parsed.worldId}/${parsed.cacheId}`,
      'stored cache identity differs from the requested cache',
    );
  }
  return { created: false, cache: existing };
}

/** CAS claim; only one available cache at the expected revision can win. */
export async function claimCacheCas(
  tx: DbTransaction,
  input: {
    worldId: string;
    cacheId: string;
    expectedRevision: number;
    revision: number;
    claimant: WorldActorRef;
    claimedAt?: Date;
  },
): Promise<WorldCacheV1> {
  if (input.revision !== input.expectedRevision + 1) {
    throw new Error('Cache claim must advance the revision exactly once');
  }
  const claimant = WorldActorRefSchema.parse(input.claimant);
  if (claimant.kind === 'world') {
    throw new Error('A cache claimant must be a concrete actor');
  }
  const claimedAt = input.claimedAt ?? new Date();
  const [row] = await tx
    .update(worldSimulationCaches)
    .set({
      status: 'claimed',
      claimedByKey: worldActorKeyOf(claimant),
      claimedBy: claimant,
      claimedAt,
      revision: worldRevisionToDb(input.revision),
      updatedAt: new Date(),
    })
    .where(
      and(
        cachePredicate(input.worldId, input.cacheId),
        eq(worldSimulationCaches.status, 'available'),
        eq(
          worldSimulationCaches.revision,
          worldRevisionToDb(input.expectedRevision),
        ),
      ),
    )
    .returning();
  if (!row) {
    throw new WorldSimulationConflictError(
      'cache',
      `${input.worldId}/${input.cacheId}`,
      'expected revision or availability no longer matches the stored cache',
    );
  }
  return toWorldCache(row);
}

/** CAS decay; claimed caches keep their claim and cannot decay. */
export async function decayCacheCas(
  tx: DbTransaction,
  input: {
    worldId: string;
    cacheId: string;
    expectedRevision: number;
    revision: number;
    decayedAt?: Date;
  },
): Promise<WorldCacheV1> {
  if (input.revision !== input.expectedRevision + 1) {
    throw new Error('Cache decay must advance the revision exactly once');
  }
  const [row] = await tx
    .update(worldSimulationCaches)
    .set({
      status: 'decayed',
      claimedByKey: null,
      claimedBy: null,
      claimedAt: null,
      decayedAt: input.decayedAt ?? new Date(),
      revision: worldRevisionToDb(input.revision),
      updatedAt: new Date(),
    })
    .where(
      and(
        cachePredicate(input.worldId, input.cacheId),
        eq(worldSimulationCaches.status, 'available'),
        eq(
          worldSimulationCaches.revision,
          worldRevisionToDb(input.expectedRevision),
        ),
      ),
    )
    .returning();
  if (!row) {
    throw new WorldSimulationConflictError(
      'cache',
      `${input.worldId}/${input.cacheId}`,
      'expected revision or availability no longer matches the stored cache',
    );
  }
  return toWorldCache(row);
}

/**
 * Persists the reducer's final cache state. A null expectedRevision creates the
 * cache directly in its final status (create+claim/decay folds into one row);
 * otherwise the row is CAS-updated to the exact final revision.
 */
export async function applyCacheDelta(
  tx: DbTransaction,
  input: {
    worldId: string;
    cache: WorldCacheV1;
    expectedRevision: number | null;
    createdWorldRevision?: number;
    claimedAt?: Date;
    decayedAt?: Date;
  },
): Promise<WorldCacheV1> {
  const parsed = WorldCacheV1Schema.parse(input.cache);
  if (parsed.worldId !== input.worldId) {
    throw new Error('Cache delta belongs to a different world');
  }
  const claimedAt =
    parsed.status === 'claimed' ? (input.claimedAt ?? new Date()) : null;
  const decayedAt =
    parsed.status === 'decayed' ? (input.decayedAt ?? new Date()) : null;

  if (input.expectedRevision === null) {
    if (
      input.createdWorldRevision === undefined ||
      !Number.isSafeInteger(input.createdWorldRevision) ||
      input.createdWorldRevision < 0
    ) {
      throw new Error('A created cache requires its world revision');
    }
    const expectedCreationRevision = parsed.status === 'available' ? 0 : 1;
    if (parsed.revision !== expectedCreationRevision) {
      throw new Error(
        `A newly created ${parsed.status} cache must be written at revision ${expectedCreationRevision}`,
      );
    }
    const [inserted] = await tx
      .insert(worldSimulationCaches)
      .values({
        worldId: parsed.worldId,
        cacheId: parsed.cacheId,
        locationKey: worldLocationKeyOf(parsed.location),
        location: parsed.location,
        sourceActorKey: worldActorKeyOf(parsed.sourceActor),
        sourceActor: parsed.sourceActor,
        items: parsed.items,
        status: parsed.status,
        claimedByKey: parsed.claimedBy
          ? worldActorKeyOf(parsed.claimedBy)
          : null,
        claimedBy: parsed.claimedBy ?? null,
        revision: worldRevisionToDb(parsed.revision),
        createdWorldRevision: worldRevisionToDb(input.createdWorldRevision),
        modelVersion: parsed.version,
        claimedAt,
        decayedAt,
      })
      .onConflictDoNothing({
        target: [worldSimulationCaches.worldId, worldSimulationCaches.cacheId],
      })
      .returning();
    if (!inserted) {
      throw new WorldSimulationConflictError(
        'cache',
        `${parsed.worldId}/${parsed.cacheId}`,
        'a cache already exists at the expected creation revision',
      );
    }
    return toWorldCache(inserted);
  }

  if (parsed.revision !== input.expectedRevision + 1) {
    throw new Error('Cache delta must advance the revision exactly once');
  }
  const [row] = await tx
    .update(worldSimulationCaches)
    .set({
      status: parsed.status,
      claimedByKey: parsed.claimedBy
        ? worldActorKeyOf(parsed.claimedBy)
        : null,
      claimedBy: parsed.claimedBy ?? null,
      claimedAt,
      decayedAt,
      revision: worldRevisionToDb(parsed.revision),
      updatedAt: new Date(),
    })
    .where(
      and(
        cachePredicate(input.worldId, parsed.cacheId),
        eq(
          worldSimulationCaches.revision,
          worldRevisionToDb(input.expectedRevision),
        ),
      ),
    )
    .returning();
  if (!row) {
    throw new WorldSimulationConflictError(
      'cache',
      `${input.worldId}/${parsed.cacheId}`,
      'expected revision no longer matches the stored cache',
    );
  }
  return toWorldCache(row);
}
