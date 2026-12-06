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
import {
  WorldSimulationScheduleV1Schema,
  type WorldSimulationScheduleV1,
} from '@daoyou/game-rules/world-simulation';
import type { DbExecutor, DbTransaction } from '@server/lib/drizzle/db.js';
import { worldSimulationSchedules } from '@server/lib/drizzle/schema.js';
import { randomUUID } from 'crypto';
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
  WorldSimulationIntegrityError,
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
  leaseToken: string | null;
  completedAt: Date | null;
}

export interface ClaimedWorldSchedule {
  schedule: WorldScheduleRow;
  claimedBy: string;
  leaseUntil: Date;
  leaseToken: string;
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
    leaseToken: row.leaseToken ?? null,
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

/**
 * State assembly requires the creation world revision. Seed schedules carry
 * revision 0 without an application; executor-created schedules must carry both
 * the application identity and its world revision.
 */
export async function listSchedules(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldSimulationScheduleV1[]> {
  const rows = await executor
    .select()
    .from(worldSimulationSchedules)
    .where(eq(worldSimulationSchedules.worldId, worldId))
    .orderBy(asc(worldSimulationSchedules.scheduleId));
  return rows.map((row) => {
    const schedule = toSchedule(row);
    if (schedule.sourceWorldRevision === null) {
      throw new WorldSimulationIntegrityError(
        'schedule',
        `${schedule.worldId}/${schedule.scheduleId}`,
        'missing source world revision provenance',
      );
    }
    return WorldSimulationScheduleV1Schema.parse({
      version: 1,
      worldId: schedule.worldId,
      scheduleId: schedule.scheduleId,
      dueTick: schedule.dueTick,
      actor: schedule.actor,
      intent: schedule.intent,
      createdRevision: schedule.sourceWorldRevision,
    });
  });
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
  if (
    input.sourceApplicationId !== undefined &&
    input.sourceWorldRevision === undefined
  ) {
    throw new Error(
      'A schedule with a source application requires its world revision',
    );
  }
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
      canonicalizeWorldSimulationJson(intent) ||
    existing.sourceApplicationId !== (input.sourceApplicationId ?? null) ||
    existing.sourceWorldRevision !== (input.sourceWorldRevision ?? null)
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
 * Application-created schedules must bind both the producing receipt and its
 * world revision; state assembly rejects rows without that provenance.
 */
export async function insertScheduleFromApplication(
  executor: DbExecutor,
  input: Omit<
    WorldScheduleInput,
    'sourceApplicationId' | 'sourceWorldRevision'
  > & {
    sourceApplicationId: string;
    sourceWorldRevision: number;
  },
): Promise<{ created: boolean; schedule: WorldScheduleRow }> {
  if (input.sourceApplicationId.trim().length === 0) {
    throw new Error('A schedule source application id cannot be empty');
  }
  worldRevisionToDb(input.sourceWorldRevision);
  return insertScheduleIfAbsent(executor, {
    ...input,
    sourceApplicationId: input.sourceApplicationId,
    sourceWorldRevision: input.sourceWorldRevision,
  });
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

  const leaseToken = randomUUID();
  const rows = await tx
    .update(worldSimulationSchedules)
    .set({
      status: 'claimed',
      claimedBy: input.claimedBy,
      claimedAt: now,
      leaseUntil,
      leaseToken,
      updatedAt: now,
    })
    .where(
      and(
        eq(worldSimulationSchedules.worldId, input.worldId),
        inArray(
          worldSimulationSchedules.scheduleId,
          candidates.map((candidate) => candidate.scheduleId),
        ),
        or(
          and(
            eq(worldSimulationSchedules.status, 'pending'),
            isNull(worldSimulationSchedules.leaseUntil),
          ),
          and(
            eq(worldSimulationSchedules.status, 'claimed'),
            lt(worldSimulationSchedules.leaseUntil, now),
          ),
        ),
      ),
    )
    .returning();
  return rows.map((row) => ({
    schedule: toSchedule(row),
    claimedBy: input.claimedBy,
    leaseUntil,
    leaseToken,
  }));
}

export async function completeSchedule(
  tx: DbTransaction,
  input: {
    worldId: string;
    scheduleId: string;
    claimedBy: string;
    leaseToken: string;
    completedAt?: Date;
  },
): Promise<WorldScheduleRow | null> {
  const completedAt = input.completedAt ?? new Date();
  const [row] = await tx
    .update(worldSimulationSchedules)
    .set({
      status: 'completed',
      claimedBy: null,
      claimedAt: null,
      leaseUntil: null,
      leaseToken: null,
      completedAt,
      updatedAt: completedAt,
    })
    .where(
      and(
        eq(worldSimulationSchedules.worldId, input.worldId),
        eq(worldSimulationSchedules.scheduleId, input.scheduleId),
        eq(worldSimulationSchedules.status, 'claimed'),
        eq(worldSimulationSchedules.claimedBy, input.claimedBy),
        eq(worldSimulationSchedules.leaseToken, input.leaseToken),
      ),
    )
    .returning();
  return row ? toSchedule(row) : null;
}

export async function cancelSchedule(
  tx: DbTransaction,
  input: {
    worldId: string;
    scheduleId: string;
    claimedBy: string;
    leaseToken: string;
  },
): Promise<WorldScheduleRow | null> {
  const [row] = await tx
    .update(worldSimulationSchedules)
    .set({
      status: 'cancelled',
      claimedBy: null,
      claimedAt: null,
      leaseUntil: null,
      leaseToken: null,
      completedAt: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(worldSimulationSchedules.worldId, input.worldId),
        eq(worldSimulationSchedules.scheduleId, input.scheduleId),
        eq(worldSimulationSchedules.status, 'claimed'),
        eq(worldSimulationSchedules.claimedBy, input.claimedBy),
        eq(worldSimulationSchedules.leaseToken, input.leaseToken),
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
