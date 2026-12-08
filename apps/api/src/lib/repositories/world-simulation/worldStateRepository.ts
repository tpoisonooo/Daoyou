import {
  WorldStateV1Schema,
  type WorldStateV1,
} from '@daoyou/game-domain/world-simulation';
import type {
  DbExecutor,
  DbTransaction,
} from '@server/lib/drizzle/db.js';
import { worldSimulationWorlds } from '@server/lib/drizzle/schema.js';
import { and, eq, isNull, lte, sql } from 'drizzle-orm';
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

export interface WorldClockState {
  state: WorldStateV1;
  /** Wall-clock anchor of the last settled clock pass; null for legacy rows. */
  clockSettledAt: Date | null;
}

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

export function worldClockStateFromRow(row: WorldRow): WorldClockState {
  return {
    state: toWorldState(row),
    clockSettledAt: row.clockSettledAt ?? null,
  };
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

export async function getWorldClock(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldClockState | null> {
  const [row] = await executor
    .select()
    .from(worldSimulationWorlds)
    .where(eq(worldSimulationWorlds.worldId, worldId))
    .limit(1);
  return row ? worldClockStateFromRow(row) : null;
}

/** Lock the world row and read both its state and clock anchor. */
export async function lockWorldClock(
  tx: DbTransaction,
  worldId: string,
): Promise<WorldClockState> {
  const [row] = await tx
    .select()
    .from(worldSimulationWorlds)
    .where(eq(worldSimulationWorlds.worldId, worldId))
    .for('update')
    .limit(1);
  if (!row) throw new WorldSimulationNotFoundError('world', worldId);
  return worldClockStateFromRow(row);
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

function assertClockSettledAt(value: Date): void {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new Error('Clock settledAt must be a valid Date');
  }
}

export interface InitializeWorldClockInput {
  worldId: string;
  expectedRevision: number;
  settledAt: Date;
}

/**
 * Initialize the wall-clock anchor of a legacy world without advancing its
 * tick. The world row lock plus revision CAS makes concurrent initialization
 * single-winner; an already initialized world returns null.
 */
export async function initializeWorldClockAnchor(
  tx: DbTransaction,
  input: InitializeWorldClockInput,
): Promise<WorldClockState | null> {
  const expectedRevision = worldRevisionToDb(input.expectedRevision);
  assertClockSettledAt(input.settledAt);
  const current = await lockWorldClock(tx, input.worldId);
  if (
    current.clockSettledAt !== null ||
    current.state.revision !== input.expectedRevision
  ) {
    return null;
  }
  const [row] = await tx
    .update(worldSimulationWorlds)
    .set({
      clockSettledAt: input.settledAt,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(worldSimulationWorlds.worldId, input.worldId),
        eq(worldSimulationWorlds.revision, expectedRevision),
        isNull(worldSimulationWorlds.clockSettledAt),
      ),
    )
    .returning();
  return row ? worldClockStateFromRow(row) : null;
}

export interface AdvanceWorldClockInput {
  worldId: string;
  expectedRevision: number;
  expectedTick: number;
  stepTicks: number;
  settledAt: Date;
}

/**
 * Settle one clock pass under the world row lock. A clock tick is a committed
 * world state change, so it advances both tick and revision by the exact step;
 * the revision CAS keeps concurrent clock workers and content transitions
 * single-winner. Callers must settle all due schedules/growth for the current
 * tick in the same transaction before advancing.
 */
export async function advanceWorldClock(
  tx: DbTransaction,
  input: AdvanceWorldClockInput,
): Promise<WorldClockState | null> {
  const expectedRevision = worldRevisionToDb(input.expectedRevision);
  const expectedTick = worldTickToDb(input.expectedTick);
  if (!Number.isSafeInteger(input.stepTicks) || input.stepTicks < 1) {
    throw new Error(
      `Clock advance step must be a positive safe integer: ${input.stepTicks}`,
    );
  }
  const nextTick = input.expectedTick + input.stepTicks;
  if (!Number.isSafeInteger(nextTick)) {
    throw new Error(
      `Clock advance exceeds the safe tick range: ${input.expectedTick} + ${input.stepTicks}`,
    );
  }
  assertClockSettledAt(input.settledAt);

  const current = await lockWorldClock(tx, input.worldId);
  if (
    current.state.revision !== input.expectedRevision ||
    current.state.tick !== input.expectedTick
  ) {
    return null;
  }

  const [row] = await tx
    .update(worldSimulationWorlds)
    .set({
      revision: sql`${worldSimulationWorlds.revision} + 1`,
      tick: worldTickToDb(nextTick),
      clockSettledAt: input.settledAt,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(worldSimulationWorlds.worldId, input.worldId),
        eq(worldSimulationWorlds.revision, expectedRevision),
        eq(worldSimulationWorlds.tick, expectedTick),
      ),
    )
    .returning();
  return row ? worldClockStateFromRow(row) : null;
}

export async function readWorldStateOrThrow(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldStateV1> {
  const world = await getWorldState(executor, worldId);
  if (!world) throw new WorldSimulationNotFoundError('world', worldId);
  return world;
}
