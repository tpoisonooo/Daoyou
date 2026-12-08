import type { DbExecutor, DbTransaction } from '@server/lib/drizzle/db.js';
import { worldSimulationWorlds } from '@server/lib/drizzle/schema.js';
import { asc, isNull, lte, or, sql } from 'drizzle-orm';
import {
  worldClockStateFromRow,
  type WorldClockState,
} from './worldStateRepository.js';

export interface WorldClockScanInput {
  /** Wall-clock instant of the scan; defaults to now. */
  now?: Date;
  /** Real milliseconds that one world tick represents. */
  tickIntervalMs: number;
  limit?: number;
}

const DEFAULT_CLOCK_SCAN_LIMIT = 1;
const MAX_CLOCK_SCAN_LIMIT = 64;

function normalizeClockScan(input: WorldClockScanInput): {
  threshold: Date;
  limit: number;
} {
  const now = input.now ?? new Date();
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new Error('Clock scan now must be a valid Date');
  }
  if (!Number.isSafeInteger(input.tickIntervalMs) || input.tickIntervalMs < 1) {
    throw new Error(
      `Clock tick interval must be a positive safe integer: ${input.tickIntervalMs}`,
    );
  }
  const limit = input.limit ?? DEFAULT_CLOCK_SCAN_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CLOCK_SCAN_LIMIT) {
    throw new Error(
      `Clock scan limit must be between 1 and ${MAX_CLOCK_SCAN_LIMIT}`,
    );
  }
  const threshold = new Date(now.getTime() - input.tickIntervalMs);
  if (Number.isNaN(threshold.getTime())) {
    throw new Error('Clock scan threshold is outside the valid Date range');
  }
  return { threshold, limit };
}

function dueWorldClockWhere(threshold: Date) {
  return or(
    isNull(worldSimulationWorlds.clockSettledAt),
    lte(worldSimulationWorlds.clockSettledAt, threshold),
  );
}

/**
 * Read worlds whose last clock anchor is missing (legacy or never initialized)
 * or old enough for another tick. This is a scheduling hint, not a claim: the
 * runtime must call `claimDueWorldClocks` or `lockWorldClock` before settling.
 */
export async function listDueWorldClocks(
  executor: DbExecutor,
  input: WorldClockScanInput,
): Promise<WorldClockState[]> {
  const { threshold, limit } = normalizeClockScan(input);
  const rows = await executor
    .select()
    .from(worldSimulationWorlds)
    .where(dueWorldClockWhere(threshold))
    .orderBy(
      sql`${worldSimulationWorlds.clockSettledAt} ASC NULLS FIRST`,
      asc(worldSimulationWorlds.worldId),
    )
    .limit(limit);
  return rows.map(worldClockStateFromRow);
}

/**
 * Claim due worlds for this transaction with `FOR UPDATE SKIP LOCKED`. Another
 * instance skips a world that is already being settled; the caller must settle
 * the current tick and call `advanceWorldClock`/`initializeWorldClockAnchor`
 * in the same transaction so the row lock and CAS cover the whole pass.
 */
export async function claimDueWorldClocks(
  tx: DbTransaction,
  input: WorldClockScanInput,
): Promise<WorldClockState[]> {
  const { threshold, limit } = normalizeClockScan(input);
  const rows = await tx
    .select()
    .from(worldSimulationWorlds)
    .where(dueWorldClockWhere(threshold))
    .orderBy(
      sql`${worldSimulationWorlds.clockSettledAt} ASC NULLS FIRST`,
      asc(worldSimulationWorlds.worldId),
    )
    .limit(limit)
    .for('update', { skipLocked: true });
  return rows.map(worldClockStateFromRow);
}
