import {
  WorldStateV1Schema,
  type WorldStateV1,
} from '@daoyou/game-domain/world-simulation';
import type {
  DbExecutor,
  DbTransaction,
} from '@server/lib/drizzle/db.js';
import { worldSimulationWorlds } from '@server/lib/drizzle/schema.js';
import { and, eq, lte, sql } from 'drizzle-orm';
import {
  worldRevisionFromDb,
  worldRevisionToDb,
  worldTickFromDb,
  worldTickToDb,
} from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationIntegrityError,
  WorldSimulationNotFoundError,
} from './errors.js';

type WorldRow = typeof worldSimulationWorlds.$inferSelect;

function toWorldState(row: WorldRow): WorldStateV1 {
  if (row.modelVersion !== 1) {
    throw new WorldSimulationIntegrityError(
      'world',
      row.worldId,
      `unsupported stored model version ${row.modelVersion}`,
    );
  }
  return WorldStateV1Schema.parse({
    version: row.modelVersion,
    worldId: row.worldId,
    revision: worldRevisionFromDb(row.revision),
    tick: worldTickFromDb(row.tick),
    seedVersion: row.seedVersion,
    seedHash: row.seedHash,
  });
}

export async function getWorldState(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldStateV1 | null> {
  const [row] = await executor
    .select()
    .from(worldSimulationWorlds)
    .where(eq(worldSimulationWorlds.worldId, worldId))
    .limit(1);
  return row ? toWorldState(row) : null;
}

/** Lock the single world row before any revision-advancing transaction. */
export async function lockWorldState(
  tx: DbTransaction,
  worldId: string,
): Promise<WorldStateV1> {
  const [row] = await tx
    .select()
    .from(worldSimulationWorlds)
    .where(eq(worldSimulationWorlds.worldId, worldId))
    .for('update')
    .limit(1);
  if (!row) throw new WorldSimulationNotFoundError('world', worldId);
  return toWorldState(row);
}

/**
 * Seed initialization is idempotent per worldId. Re-running a seed only
 * succeeds when the stored seed identity is unchanged.
 */
export async function insertWorldIfAbsent(
  executor: DbExecutor,
  state: WorldStateV1,
): Promise<{ created: boolean; state: WorldStateV1 }> {
  const parsed = WorldStateV1Schema.parse(state);
  const [inserted] = await executor
    .insert(worldSimulationWorlds)
    .values({
      worldId: parsed.worldId,
      revision: worldRevisionToDb(parsed.revision),
      tick: worldTickToDb(parsed.tick),
      seedVersion: parsed.seedVersion,
      seedHash: parsed.seedHash,
      modelVersion: parsed.version,
    })
    .onConflictDoNothing({ target: worldSimulationWorlds.worldId })
    .returning();
  if (inserted) return { created: true, state: toWorldState(inserted) };

  const existing = await getWorldState(executor, parsed.worldId);
  if (!existing) {
    throw new WorldSimulationConflictError(
      'world',
      parsed.worldId,
      'insert was ignored but no world row exists',
    );
  }
  if (
    existing.seedVersion !== parsed.seedVersion ||
    existing.seedHash !== parsed.seedHash
  ) {
    throw new WorldSimulationConflictError(
      'world',
      parsed.worldId,
      'seed identity differs from the stored world',
    );
  }
  return { created: false, state: existing };
}

/**
 * Conditional revision advance. Returns null instead of partially applying
 * when another transition already advanced the world or moved time backwards.
 */
export async function advanceWorldRevision(
  tx: DbTransaction,
  input: {
    worldId: string;
    expectedRevision: number;
    nextTick: number;
  },
): Promise<WorldStateV1 | null> {
  const nextTick = worldTickToDb(input.nextTick);
  const [row] = await tx
    .update(worldSimulationWorlds)
    .set({
      revision: sql`${worldSimulationWorlds.revision} + 1`,
      tick: nextTick,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(worldSimulationWorlds.worldId, input.worldId),
        eq(
          worldSimulationWorlds.revision,
          worldRevisionToDb(input.expectedRevision),
        ),
        lte(worldSimulationWorlds.tick, nextTick),
      ),
    )
    .returning();
  return row ? toWorldState(row) : null;
}

export async function readWorldStateOrThrow(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldStateV1> {
  const world = await getWorldState(executor, worldId);
  if (!world) throw new WorldSimulationNotFoundError('world', worldId);
  return world;
}
