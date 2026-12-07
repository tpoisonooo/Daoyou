import {
  WorldPopulationCohortRefSchema,
  WorldPopulationCohortV1Schema,
  type WorldPopulationCohortRef,
  type WorldPopulationCohortV1,
} from '@daoyou/game-domain/world-simulation';
import type {
  DbExecutor,
  DbTransaction,
} from '@server/lib/drizzle/db.js';
import { worldSimulationPopulationCohorts } from '@server/lib/drizzle/schema.js';
import { and, asc, eq } from 'drizzle-orm';
import {
  worldActorKeyOf,
  worldAmountFromDb,
  worldAmountToDb,
  worldLocationKeyOf,
  worldRevisionFromDb,
  worldRevisionToDb,
} from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationNotFoundError,
} from './errors.js';

type CohortRow = typeof worldSimulationPopulationCohorts.$inferSelect;

function toPopulationCohort(row: CohortRow): WorldPopulationCohortV1 {
  return WorldPopulationCohortV1Schema.parse({
    version: 1,
    worldId: row.worldId,
    cohort: {
      cohortId: row.cohortId,
      actor: { kind: 'aggregate', id: row.actorKey.slice('aggregate:'.length) },
      location: row.location,
    },
    resourceId: row.resourceId,
    size: worldAmountFromDb(row.size),
    capacity: worldAmountFromDb(row.capacity),
    revision: worldRevisionFromDb(row.revision),
  });
}

function cohortPredicate(worldId: string, cohort: WorldPopulationCohortRef) {
  return and(
    eq(worldSimulationPopulationCohorts.worldId, worldId),
    eq(worldSimulationPopulationCohorts.cohortId, cohort.cohortId),
    eq(
      worldSimulationPopulationCohorts.actorKey,
      worldActorKeyOf(cohort.actor),
    ),
    eq(
      worldSimulationPopulationCohorts.locationKey,
      worldLocationKeyOf(cohort.location),
    ),
  );
}

export async function getPopulationCohort(
  executor: DbExecutor,
  worldId: string,
  cohort: WorldPopulationCohortRef,
): Promise<WorldPopulationCohortV1 | null> {
  const parsed = WorldPopulationCohortRefSchema.parse(cohort);
  const [row] = await executor
    .select()
    .from(worldSimulationPopulationCohorts)
    .where(cohortPredicate(worldId, parsed))
    .limit(1);
  return row ? toPopulationCohort(row) : null;
}

export async function listPopulationCohorts(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldPopulationCohortV1[]> {
  const rows = await executor
    .select()
    .from(worldSimulationPopulationCohorts)
    .where(eq(worldSimulationPopulationCohorts.worldId, worldId))
    .orderBy(asc(worldSimulationPopulationCohorts.cohortId));
  return rows.map(toPopulationCohort);
}

export async function insertPopulationCohortIfAbsent(
  executor: DbExecutor,
  cohort: WorldPopulationCohortV1,
): Promise<{ created: boolean; cohort: WorldPopulationCohortV1 }> {
  const parsed = WorldPopulationCohortV1Schema.parse(cohort);
  const actorKey = worldActorKeyOf(parsed.cohort.actor);
  const locationKey = worldLocationKeyOf(parsed.cohort.location);
  const [inserted] = await executor
    .insert(worldSimulationPopulationCohorts)
    .values({
      worldId: parsed.worldId,
      cohortId: parsed.cohort.cohortId,
      actorKey,
      locationKey,
      location: parsed.cohort.location,
      resourceId: parsed.resourceId,
      size: worldAmountToDb(parsed.size),
      capacity: worldAmountToDb(parsed.capacity),
      revision: worldRevisionToDb(parsed.revision),
      modelVersion: parsed.version,
    })
    .onConflictDoNothing({
      target: [
        worldSimulationPopulationCohorts.worldId,
        worldSimulationPopulationCohorts.cohortId,
      ],
    })
    .returning();
  if (inserted) return { created: true, cohort: toPopulationCohort(inserted) };

  const existing = await getPopulationCohort(
    executor,
    parsed.worldId,
    parsed.cohort,
  );
  if (!existing) {
    throw new Error('Population cohort insert was ignored without an existing row');
  }
  if (
    worldActorKeyOf(existing.cohort.actor) !== actorKey ||
    worldLocationKeyOf(existing.cohort.location) !== locationKey ||
    existing.resourceId !== parsed.resourceId
  ) {
    throw new WorldSimulationConflictError(
      'population cohort',
      `${parsed.worldId}/${parsed.cohort.cohortId}`,
      'stored cohort identity differs from the seed',
    );
  }
  return { created: false, cohort: existing };
}

export async function lockPopulationCohort(
  tx: DbTransaction,
  worldId: string,
  cohort: WorldPopulationCohortRef,
): Promise<WorldPopulationCohortV1> {
  const parsed = WorldPopulationCohortRefSchema.parse(cohort);
  const [row] = await tx
    .select()
    .from(worldSimulationPopulationCohorts)
    .where(cohortPredicate(worldId, parsed))
    .for('update')
    .limit(1);
  if (!row) {
    throw new WorldSimulationNotFoundError(
      'population cohort',
      `${worldId}/${parsed.cohortId}`,
    );
  }
  return toPopulationCohort(row);
}

/**
 * Exact-target CAS update. The caller writes the reducer's final revision once
 * per entity and application; a missing row or stale revision rolls back.
 */
export async function updatePopulationCohortCas(
  tx: DbTransaction,
  input: {
    worldId: string;
    cohort: WorldPopulationCohortRef;
    expectedRevision: number;
    revision: number;
    size: string;
    capacity: string;
  },
): Promise<WorldPopulationCohortV1> {
  if (input.revision !== input.expectedRevision + 1) {
    throw new Error('Population delta must advance the revision exactly once');
  }
  const parsed = WorldPopulationCohortRefSchema.parse(input.cohort);
  const [row] = await tx
    .update(worldSimulationPopulationCohorts)
    .set({
      size: worldAmountToDb(input.size),
      capacity: worldAmountToDb(input.capacity),
      revision: worldRevisionToDb(input.revision),
      updatedAt: new Date(),
    })
    .where(
      and(
        cohortPredicate(input.worldId, parsed),
        eq(
          worldSimulationPopulationCohorts.revision,
          worldRevisionToDb(input.expectedRevision),
        ),
      ),
    )
    .returning();
  if (!row) {
    throw new WorldSimulationConflictError(
      'population cohort',
      `${input.worldId}/${parsed.cohortId}`,
      'expected revision no longer matches the stored cohort',
    );
  }
  return toPopulationCohort(row);
}
