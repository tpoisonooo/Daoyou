import {
  WorldActorRefSchema,
  WorldStableIdSchema,
  WorldTickSchema,
  WorldTransitionIntentSchema,
  WorldWorldIdSchema,
  canonicalizeWorldSimulationJson,
  type WorldActorRef,
  type WorldTransitionIntent,
} from '@daoyou/game-domain/world-simulation';
import type { DbExecutor, DbTransaction } from '@server/lib/drizzle/db.js';
import { worldSimulationSchedules } from '@server/lib/drizzle/schema.js';
import {
  and,
  asc,
  eq,
  inArray,
  isNull,
  lte,
  lt,
  or,
} from 'drizzle-orm';
import {
  worldActorKeyOf,
  worldRevisionFromDb,
  worldRevisionToDb,
  worldTickFromDb,
  worldTickToDb,
} from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationNotFoundError,
} from './errors.js';

export interface WorldScheduleInput {
  worldId: string;
  scheduleId: string;
  dueTick: number;
  actor: WorldActorRef;
  intent: WorldTransitionIntent;
  sourceApplicationId?: string;
  sourceWorldRevision?: number;
}

export interface WorldScheduleRow {
  worldId: string;
  scheduleId: string;
  dueTick: number;
  actor: WorldActorRef;
  intent: WorldTransitionIntent;
  status: 'pending' | 'claimed' | 'completed' | 'cancelled';
  sourceApplicationId: string | null;
  sourceWorldRevision: number | null;
  claimedBy: string | null;
  leaseUntil: Date | null;
  completedAt: Date | null;
}

export interface ClaimedWorldSchedule {
  schedule: WorldScheduleRow;
  claimedBy: string;
  leaseUntil: Date;
}

type ScheduleRow = typeof worldSimulationSchedules.$inferSelect;

function toSchedule(row: ScheduleRow): WorldScheduleRow {
  return {
    worldId: row.worldId,
    scheduleId: row.scheduleId,
    dueTick: worldTickFromDb(row.dueTick),
    actor: WorldActorRefSchema.parse(row.actor),
    intent: WorldTransitionIntentSchema.parse(row.intent),
    status: row.status,
    sourceApplicationId: row.sourceApplicationId ?? null,
    sourceWorldRevision:
      row.sourceWorldRevision === null
        ? null
        : worldRevisionFromDb(row.sourceWorldRevision),
    claimedBy: row.claimedBy ?? null,
    leaseUntil: row.leaseUntil ?? null,
    completedAt: row.completedAt ?? null,
  };
}

export async function getSchedule(
  executor: DbExecutor,
  worldId: string,
  scheduleId: string,
): Promise<WorldScheduleRow | null> {
  const [row] = await executor
    .select()
    .from(worldSimulationSchedules)
    .where(
      and(
        eq(worldSimulationSchedules.worldId, worldId),
        eq(worldSimulationSchedules.scheduleId, scheduleId),
      ),
    )
    .limit(1);
  return row ? toSchedule(row) : null;
}

/** Idempotent schedule creation keyed by the stable scheduleId. */
export async function insertScheduleIfAbsent(
  executor: DbExecutor,
  input: WorldScheduleInput,
): Promise<{ created: boolean; schedule: WorldScheduleRow }> {
  WorldWorldIdSchema.parse(input.worldId);
  WorldStableIdSchema.parse(input.scheduleId);
  const dueTick = WorldTickSchema.parse(input.dueTick);
  const actor = WorldActorRefSchema.parse(input.actor);
  const intent = WorldTransitionIntentSchema.parse(input.intent);
  const actorKey = worldActorKeyOf(actor);
  const [inserted] = await executor
    .insert(worldSimulationSchedules)
    .values({
      worldId: input.worldId,
      scheduleId: input.scheduleId,
      dueTick: worldTickToDb(dueTick),
      actorKind: actor.kind,
      actorId: actor.id,
      actorKey,
      actor,
      intent,
      sourceApplicationId: input.sourceApplicationId ?? null,
      sourceWorldRevision:
        input.sourceWorldRevision === undefined
          ? null
          : worldRevisionToDb(input.sourceWorldRevision),
    })
    .onConflictDoNothing({
      target: [
        worldSimulationSchedules.worldId,
        worldSimulationSchedules.scheduleId,
      ],
    })
    .returning();
  if (inserted) return { created: true, schedule: toSchedule(inserted) };

  const existing = await getSchedule(executor, input.worldId, input.scheduleId);
  if (!existing) {
    throw new Error('Schedule insert was ignored without an existing row');
  }
  if (
    existing.dueTick !== dueTick ||
    worldActorKeyOf(existing.actor) !== actorKey ||
    canonicalizeWorldSimulationJson(existing.intent) !==
      canonicalizeWorldSimulationJson(intent)
  ) {
    throw new WorldSimulationConflictError(
      'schedule',
      `${input.worldId}/${input.scheduleId}`,
      'stored schedule differs from the requested schedule',
    );
  }
  return { created: false, schedule: existing };
}

/**
 * Claim due schedules with SKIP LOCKED and a persisted lease. The lease is
 * released by completion/cancellation; expiry allows another worker to retry.
 */
export async function claimDueSchedules(
  tx: DbTransaction,
  input: {
    worldId: string;
    dueTick: number;
    claimedBy: string;
    limit: number;
    leaseMs: number;
    now?: Date;
  },
): Promise<ClaimedWorldSchedule[]> {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 64) {
    throw new Error('Schedule claim limit must be between 1 and 64');
  }
  if (!Number.isFinite(input.leaseMs) || input.leaseMs <= 0) {
    throw new Error('Schedule claim lease must be positive');
  }
  const now = input.now ?? new Date();
  const leaseUntil = new Date(now.getTime() + input.leaseMs);
  const dueTick = worldTickToDb(WorldTickSchema.parse(input.dueTick));
  const candidates = await tx
    .select({ scheduleId: worldSimulationSchedules.scheduleId })
    .from(worldSimulationSchedules)
    .where(
      and(
        eq(worldSimulationSchedules.worldId, input.worldId),
        lte(worldSimulationSchedules.dueTick, dueTick),
        inArray(worldSimulationSchedules.status, ['pending', 'claimed']),
        or(
          isNull(worldSimulationSchedules.leaseUntil),
          lt(worldSimulationSchedules.leaseUntil, now),
        ),
      ),
    )
    .orderBy(
      asc(worldSimulationSchedules.dueTick),
      asc(worldSimulationSchedules.createdAt),
      asc(worldSimulationSchedules.scheduleId),
    )
    .limit(input.limit)
    .for('update', { skipLocked: true });
  if (candidates.length === 0) return [];

  const rows = await tx
    .update(worldSimulationSchedules)
    .set({
      status: 'claimed',
      claimedBy: input.claimedBy,
      claimedAt: now,
      leaseUntil,
      updatedAt: now,
    })
    .where(
      inArray(
        worldSimulationSchedules.scheduleId,
        candidates.map((candidate) => candidate.scheduleId),
      ),
    )
    .returning();
  return rows.map((row) => ({
    schedule: toSchedule(row),
    claimedBy: input.claimedBy,
    leaseUntil,
  }));
}

export async function completeSchedule(
  tx: DbTransaction,
  input: {
    worldId: string;
    scheduleId: string;
    completedAt?: Date;
  },
): Promise<WorldScheduleRow | null> {
  const completedAt = input.completedAt ?? new Date();
  const [row] = await tx
    .update(worldSimulationSchedules)
    .set({
      status: 'completed',
      completedAt,
      updatedAt: completedAt,
    })
    .where(
      and(
        eq(worldSimulationSchedules.worldId, input.worldId),
        eq(worldSimulationSchedules.scheduleId, input.scheduleId),
        inArray(worldSimulationSchedules.status, ['pending', 'claimed']),
      ),
    )
    .returning();
  return row ? toSchedule(row) : null;
}

export async function cancelSchedule(
  tx: DbTransaction,
  input: { worldId: string; scheduleId: string },
): Promise<WorldScheduleRow | null> {
  const [row] = await tx
    .update(worldSimulationSchedules)
    .set({
      status: 'cancelled',
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(worldSimulationSchedules.worldId, input.worldId),
        eq(worldSimulationSchedules.scheduleId, input.scheduleId),
        inArray(worldSimulationSchedules.status, ['pending', 'claimed']),
      ),
    )
    .returning();
  return row ? toSchedule(row) : null;
}

export async function readScheduleOrThrow(
  executor: DbExecutor,
  worldId: string,
  scheduleId: string,
): Promise<WorldScheduleRow> {
  const schedule = await getSchedule(executor, worldId, scheduleId);
  if (!schedule) {
    throw new WorldSimulationNotFoundError(
      'schedule',
      `${worldId}/${scheduleId}`,
    );
  }
  return schedule;
}
