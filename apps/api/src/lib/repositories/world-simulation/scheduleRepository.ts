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
import {
  worldSimulationApplications,
  worldSimulationSchedules,
} from '@server/lib/drizzle/schema.js';
import { randomUUID } from 'crypto';
import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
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
  repeatEveryTicks?: number;
  handlerKey?: string;
  actor: WorldActorRef;
  intent: WorldTransitionIntent;
  sourceApplicationId?: string;
  sourceWorldRevision?: number;
}

export interface WorldScheduleRow {
  worldId: string;
  scheduleId: string;
  dueTick: number;
  repeatEveryTicks: number | null;
  handlerKey: string | null;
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

const ScheduleRepeatEveryTicksSchema = z.number().int().min(1).max(3650);
const ScheduleHandlerKeySchema = WorldStableIdSchema;

function toSchedule(row: ScheduleRow): WorldScheduleRow {
  return {
    worldId: row.worldId,
    scheduleId: row.scheduleId,
    dueTick: worldTickFromDb(row.dueTick),
    repeatEveryTicks:
      row.repeatEveryTicks === null
        ? null
        : ScheduleRepeatEveryTicksSchema.parse(row.repeatEveryTicks),
    handlerKey:
      row.handlerKey === null
        ? null
        : ScheduleHandlerKeySchema.parse(row.handlerKey),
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

interface WorldScheduleProvenance {
  sourceApplicationId: string | null;
  sourceWorldRevision: number;
}

interface StoredApplicationProvenance {
  status: 'applied' | 'stale';
  toWorldRevision: number | null;
}

async function loadAppliedApplicationRevision(
  executor: DbExecutor,
  worldId: string,
  applicationId: string,
): Promise<number> {
  const [row] = await executor
    .select({
      status: worldSimulationApplications.status,
      toWorldRevision: worldSimulationApplications.toWorldRevision,
    })
    .from(worldSimulationApplications)
    .where(
      and(
        eq(worldSimulationApplications.worldId, worldId),
        eq(worldSimulationApplications.applicationId, applicationId),
      ),
    )
    .limit(1);
  if (!row) {
    throw new WorldSimulationConflictError(
      'schedule provenance',
      `${worldId}/${applicationId}`,
      'source application does not exist',
    );
  }
  if (row.status !== 'applied' || row.toWorldRevision === null) {
    throw new WorldSimulationConflictError(
      'schedule provenance',
      `${worldId}/${applicationId}`,
      'source application is not an applied transition',
    );
  }
  return worldRevisionFromDb(row.toWorldRevision);
}

/**
 * Schedules have exactly two provenance shapes: a seed created before any
 * transition (no application, revision 0), or an application schedule bound to
 * a stored applied receipt at exactly its toWorldRevision.
 */
async function resolveScheduleProvenance(
  executor: DbExecutor,
  input: {
    worldId: string;
    sourceApplicationId?: string;
    sourceWorldRevision?: number;
  },
): Promise<WorldScheduleProvenance> {
  if (input.sourceApplicationId === undefined) {
    if (input.sourceWorldRevision !== 0) {
      throw new Error(
        'Seed schedules require no source application and sourceWorldRevision 0',
      );
    }
    return { sourceApplicationId: null, sourceWorldRevision: 0 };
  }
  const applicationId = z.uuid().parse(input.sourceApplicationId);
  if (input.sourceWorldRevision === undefined) {
    throw new Error(
      'A schedule with a source application requires its world revision',
    );
  }
  worldRevisionToDb(input.sourceWorldRevision);
  if (input.sourceWorldRevision < 1) {
    throw new Error(
      'An application-created schedule requires a world revision of at least 1',
    );
  }
  const appliedRevision = await loadAppliedApplicationRevision(
    executor,
    input.worldId,
    applicationId,
  );
  if (appliedRevision !== input.sourceWorldRevision) {
    throw new WorldSimulationConflictError(
      'schedule provenance',
      `${input.worldId}/${applicationId}`,
      `source world revision ${input.sourceWorldRevision} does not match the applied receipt revision ${appliedRevision}`,
    );
  }
  return {
    sourceApplicationId: applicationId,
    sourceWorldRevision: input.sourceWorldRevision,
  };
}

async function loadApplicationProvenance(
  executor: DbExecutor,
  worldId: string,
  applicationIds: string[],
): Promise<Map<string, StoredApplicationProvenance>> {
  if (applicationIds.length === 0) return new Map();
  const rows = await executor
    .select({
      applicationId: worldSimulationApplications.applicationId,
      status: worldSimulationApplications.status,
      toWorldRevision: worldSimulationApplications.toWorldRevision,
    })
    .from(worldSimulationApplications)
    .where(
      and(
        eq(worldSimulationApplications.worldId, worldId),
        inArray(worldSimulationApplications.applicationId, applicationIds),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.applicationId,
      {
        status: row.status,
        toWorldRevision:
          row.toWorldRevision === null
            ? null
            : worldRevisionFromDb(row.toWorldRevision),
      },
    ]),
  );
}

/**
 * State assembly accepts only seed schedules (no application, revision 0) and
 * application schedules whose stored applied receipt has exactly the persisted
 * creation revision. Malformed persisted pairings fail instead of being guessed.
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
  const applicationIds = [
    ...new Set(
      rows
        .map((row) => row.sourceApplicationId)
        .filter(
          (applicationId): applicationId is string => applicationId !== null,
        ),
    ),
  ];
  const applications = await loadApplicationProvenance(
    executor,
    worldId,
    applicationIds,
  );
  return rows.map((row) => {
    const schedule = toSchedule(row);
    const createdRevision = schedule.sourceWorldRevision;
    if (createdRevision === null) {
      throw new WorldSimulationIntegrityError(
        'schedule',
        `${schedule.worldId}/${schedule.scheduleId}`,
        'missing source world revision provenance',
      );
    }
    if (schedule.sourceApplicationId === null) {
      if (createdRevision !== 0) {
        throw new WorldSimulationIntegrityError(
          'schedule',
          `${schedule.worldId}/${schedule.scheduleId}`,
          'a seed schedule must create at world revision 0 without a source application',
        );
      }
    } else {
      const application = applications.get(schedule.sourceApplicationId);
      if (!application) {
        throw new WorldSimulationIntegrityError(
          'schedule',
          `${schedule.worldId}/${schedule.scheduleId}`,
          'source application is missing',
        );
      }
      if (application.status !== 'applied') {
        throw new WorldSimulationIntegrityError(
          'schedule',
          `${schedule.worldId}/${schedule.scheduleId}`,
          `source application is ${application.status}`,
        );
      }
      if (application.toWorldRevision === null) {
        throw new WorldSimulationIntegrityError(
          'schedule',
          `${schedule.worldId}/${schedule.scheduleId}`,
          'source application has no applied world revision',
        );
      }
      if (application.toWorldRevision !== createdRevision) {
        throw new WorldSimulationIntegrityError(
          'schedule',
          `${schedule.worldId}/${schedule.scheduleId}`,
          'source world revision does not match the applied receipt revision',
        );
      }
    }
    return WorldSimulationScheduleV1Schema.parse({
      version: 1,
      worldId: schedule.worldId,
      scheduleId: schedule.scheduleId,
      dueTick: schedule.dueTick,
      repeatEveryTicks: schedule.repeatEveryTicks,
      handlerKey: schedule.handlerKey,
      actor: schedule.actor,
      intent: schedule.intent,
      createdRevision,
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
  const repeatEveryTicks =
    input.repeatEveryTicks === undefined
      ? null
      : ScheduleRepeatEveryTicksSchema.parse(input.repeatEveryTicks);
  const handlerKey =
    input.handlerKey === undefined
      ? null
      : ScheduleHandlerKeySchema.parse(input.handlerKey);
  const actor = WorldActorRefSchema.parse(input.actor);
  const intent = WorldTransitionIntentSchema.parse(input.intent);
  const provenance = await resolveScheduleProvenance(executor, input);
  const actorKey = worldActorKeyOf(actor);
  const [inserted] = await executor
    .insert(worldSimulationSchedules)
    .values({
      worldId: input.worldId,
      scheduleId: input.scheduleId,
      dueTick: worldTickToDb(dueTick),
      repeatEveryTicks,
      handlerKey,
      actorKind: actor.kind,
      actorId: actor.id,
      actorKey,
      actor,
      intent,
      sourceApplicationId: provenance.sourceApplicationId,
      sourceWorldRevision: worldRevisionToDb(provenance.sourceWorldRevision),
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
  const effectiveRepeat = existing.repeatEveryTicks ?? repeatEveryTicks;
  const dueTickMatches =
    existing.dueTick === dueTick ||
    (effectiveRepeat !== null &&
      existing.dueTick > dueTick &&
      (existing.dueTick - dueTick) % effectiveRepeat === 0);
  if (
    !dueTickMatches ||
    (existing.repeatEveryTicks !== null &&
      existing.repeatEveryTicks !== repeatEveryTicks) ||
    (existing.handlerKey !== null && existing.handlerKey !== handlerKey) ||
    worldActorKeyOf(existing.actor) !== actorKey ||
    canonicalizeWorldSimulationJson(existing.intent) !==
      canonicalizeWorldSimulationJson(intent) ||
    existing.sourceApplicationId !== provenance.sourceApplicationId ||
    existing.sourceWorldRevision !== provenance.sourceWorldRevision
  ) {
    throw new WorldSimulationConflictError(
      'schedule',
      `${input.worldId}/${input.scheduleId}`,
      'stored schedule differs from the requested schedule',
    );
  }
  const repeatUpgrade =
    existing.repeatEveryTicks === null && repeatEveryTicks !== null;
  const handlerUpgrade = existing.handlerKey === null && handlerKey !== null;
  if (repeatUpgrade || handlerUpgrade) {
    const [upgraded] = await executor
      .update(worldSimulationSchedules)
      .set({
        repeatEveryTicks,
        handlerKey,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(worldSimulationSchedules.worldId, input.worldId),
          eq(worldSimulationSchedules.scheduleId, input.scheduleId),
        ),
      )
      .returning();
    if (!upgraded) {
      throw new Error('Schedule legacy upgrade was ignored');
    }
    return { created: false, schedule: toSchedule(upgraded) };
  }
  return { created: false, schedule: existing };
}

/**
 * Application-created schedules must bind an applied receipt whose
 * toWorldRevision exactly equals the supplied creation revision.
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
    /** Empty means no route is handled; omitted means every schedule. */
    handlerKeys?: readonly string[];
  },
): Promise<ClaimedWorldSchedule[]> {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 64) {
    throw new Error('Schedule claim limit must be between 1 and 64');
  }
  if (!Number.isFinite(input.leaseMs) || input.leaseMs <= 0) {
    throw new Error('Schedule claim lease must be positive');
  }
  const handlerKeys =
    input.handlerKeys === undefined
      ? null
      : [
          ...new Set(
            input.handlerKeys.map((key) => ScheduleHandlerKeySchema.parse(key)),
          ),
        ];
  if (handlerKeys !== null && handlerKeys.length === 0) return [];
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
        handlerKeys === null
          ? undefined
          : inArray(worldSimulationSchedules.handlerKey, handlerKeys),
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

/**
 * Pre-advance guard: due schedules with a runtime handler must be settled
 * before the clock rolls. Unhandled rows (handler_key NULL) belong to agents or
 * manual paths and must not block the deterministic clock.
 */
export async function countUnsettledDueSchedules(
  executor: DbExecutor,
  input: { worldId: string; dueTick: number },
): Promise<number> {
  const dueTick = worldTickToDb(WorldTickSchema.parse(input.dueTick));
  const [row] = await executor
    .select({ unsettled: count() })
    .from(worldSimulationSchedules)
    .where(
      and(
        eq(worldSimulationSchedules.worldId, input.worldId),
        lte(worldSimulationSchedules.dueTick, dueTick),
        inArray(worldSimulationSchedules.status, ['pending', 'claimed']),
        isNotNull(worldSimulationSchedules.handlerKey),
      ),
    );
  return Number(row?.unsettled ?? 0);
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

/**
 * Complete one recurring occurrence by advancing the same row to its next due
 * tick (`previous dueTick + repeatEveryTicks`), resetting it to pending and
 * clearing the lease. Lease token/owner fencing makes a retried completion a
 * no-op instead of skipping an extra occurrence. Creation provenance columns
 * stay untouched so seed/application readers keep validating the same receipt
 * chain. One-shot schedules (null repeatEveryTicks) never match.
 *
 * Pending rows must have completed_at NULL, so the occurrence completion time
 * only stamps updated_at; the next pending row is the durable continuation.
 */
export async function completeRecurringSchedule(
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
      dueTick: sql`${worldSimulationSchedules.dueTick} + ${worldSimulationSchedules.repeatEveryTicks}`,
      status: 'pending',
      claimedBy: null,
      claimedAt: null,
      leaseUntil: null,
      leaseToken: null,
      completedAt: null,
      updatedAt: completedAt,
    })
    .where(
      and(
        eq(worldSimulationSchedules.worldId, input.worldId),
        eq(worldSimulationSchedules.scheduleId, input.scheduleId),
        eq(worldSimulationSchedules.status, 'claimed'),
        eq(worldSimulationSchedules.claimedBy, input.claimedBy),
        eq(worldSimulationSchedules.leaseToken, input.leaseToken),
        isNotNull(worldSimulationSchedules.repeatEveryTicks),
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
