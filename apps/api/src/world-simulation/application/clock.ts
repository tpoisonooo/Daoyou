import {
  WORLD_SIMULATION_CONTRACT_VERSION,
  WorldTransitionVerdictRecordV1Schema,
} from '@daoyou/contracts/world-simulation';
import {
  CHANGQI_CACHE_TEMPLATE,
  WORLD_SIMULATION_SEED_PAYLOAD,
  WORLD_SIMULATION_WORLD_ID,
} from '@daoyou/game-content/world-simulation';
import {
  WorldTransitionVerdictV1Schema,
  type WorldMutationProgramV1,
  type WorldStateV1,
} from '@daoyou/game-domain/world-simulation';
import { createWorldSimulationRejection } from '@daoyou/game-rules/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { AppConfigService } from '@server/config/app-config.service.js';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import type { WorldSimulationClockConfig } from '@server/lib/config/environment.js';
import type { DbClient, DbExecutor } from '@server/lib/drizzle/db.js';
import {
  worldSimulationProposals,
  worldSimulationVerdicts,
} from '@server/lib/drizzle/schema.js';
import {
  isRedisLockContention,
  withRedisLock,
} from '@server/lib/redis/lock.js';
import { lockCache } from '@server/lib/repositories/world-simulation/cacheRepository.js';
import {
  claimDueWorldClocks,
  listDueWorldClocks,
} from '@server/lib/repositories/world-simulation/clockRepository.js';
import {
  WorldSimulationConflictError,
  WorldSimulationIntegrityError,
} from '@server/lib/repositories/world-simulation/errors.js';
import {
  ensureWorldCacheEscrowBacking,
  worldLedgerCacheQuantities,
  worldLedgerItemResourceIndex,
} from '@server/lib/repositories/world-simulation/ledgerRepository.js';
import {
  getProposal,
  getVerdictForProposal,
  insertVerdictIdempotent,
  listWorldProposalsByIdempotencyPrefix,
  type WorldSystemTransitionProposalV1,
} from '@server/lib/repositories/world-simulation/proposalRepository.js';
import {
  claimDueSchedules,
  completeRecurringSchedule,
  completeSchedule,
  countUnsettledDueSchedules,
  getSchedule,
  type ClaimedWorldSchedule,
} from '@server/lib/repositories/world-simulation/scheduleRepository.js';
import { getApplicationReceipt } from '@server/lib/repositories/world-simulation/transitionReceiptRepository.js';
import {
  advanceWorldClock,
  getWorldClock,
  initializeWorldClockAnchor,
  lockWorldState,
} from '@server/lib/repositories/world-simulation/worldStateRepository.js';
import { and, asc, eq, lt, notExists, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { WorldTerminalDemoService } from '../player/terminalDemo.js';
import {
  assembleWorldSimulationState,
  withWorldSimulationStateSnapshot,
  type WorldStateAssembly,
} from './catalogState.js';
import {
  WORLD_CLOCK_HANDLER_KEYS,
  buildClockScheduleHandler,
  buildDailySettlementProgram,
  compareClockSchedulePriority,
  resolveClockScheduleHandlerKey,
  type ClockProgramBuild,
} from './clockHandlers.js';
import { WorldSimulationValidationError } from './errors.js';
import { WorldSimulationExecutorService } from './executor.js';
import { hashWorldMutationProgram } from './programHash.js';
import { WorldSimulationProposalService } from './proposals.js';

const WORLD_ID = WORLD_SIMULATION_WORLD_ID;
const CLOCK_LOCK_KEY = 'lock:world-simulation:clock';
const CLOCK_LOCK_TTL_MS = 120_000;
const SCHEDULE_LEASE_MS = 60_000;
const MAX_HANDLER_ATTEMPTS = 3;
const LAZY_THROTTLE_MS = 15_000;
const SCHEDULE_CLAIM_LIMIT = 16;
const MAX_DUE_SCHEDULES_PER_TICK = 64;
const STALE_PROPOSAL_SWEEP_LIMIT = 32;
const DAILY_SETTLEMENT_HANDLER = 'daily-settlement';
const LEDGER_ITEM_RESOURCES = worldLedgerItemResourceIndex(
  WORLD_SIMULATION_SEED_PAYLOAD.resources.map((seed) => ({
    resourceId: seed.resource.resourceId,
    itemIds: seed.itemIds,
  })),
);

export interface WorldClockViewV1 {
  enabled: boolean;
  tick: number;
  revision: number;
  tickIntervalMs: number;
  settledAt: string | null;
  nextTickAt: string | null;
  dueTicks: number;
}

export interface WorldClockStatusV1 {
  enabled: boolean;
  serverNow: string;
  view: WorldClockViewV1 | null;
}

export type WorldClockSkipReason =
  | 'disabled'
  | 'busy'
  | 'redis-unavailable'
  | 'not-due'
  | 'initialized'
  | 'throttled'
  | 'blocked'
  | 'no-world';

export interface WorldClockHandlerLog {
  scheduleId: string;
  handlerKey: string;
  dueTick: number;
  status: 'applied' | 'rejected' | 'stale' | 'completed-lost';
  proposalId?: string;
  legacyUnbackedCache?: boolean;
  attempts?: number;
}

export interface WorldClockPassResult {
  source: string;
  enabled: boolean;
  skipped?: WorldClockSkipReason;
  detail?: string;
  advancedTicks: number;
  settledTicks: number[];
  worldTick: number | null;
  worldRevision: number | null;
  nextTickAt: string | null;
  handlers: WorldClockHandlerLog[];
}

interface OccurrenceProposal {
  applied: true;
  proposalId: string;
  receipt: Extract<
    Awaited<ReturnType<typeof getApplicationReceipt>>,
    { status: 'applied' }
  >;
}

interface ReusableOccurrence {
  applied: false;
  proposalId: string;
  proposal: Awaited<ReturnType<typeof getProposal>>;
  verdict: Awaited<ReturnType<typeof getVerdictForProposal>>;
}

type FoundOccurrence = OccurrenceProposal | ReusableOccurrence;

interface TickSettlementResult {
  ok: boolean;
  detail?: string;
  handlers: WorldClockHandlerLog[];
}

function clampMaxTicks(value: number, maxCatchupTicks: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 24) {
    throw new WorldSimulationValidationError(
      createWorldSimulationRejection(
        'validation',
        'invalid_validation_input',
        'maxTicks must be an integer between 1 and 24',
      ),
    );
  }
  return Math.min(value, maxCatchupTicks);
}

function dueTicksFor(
  clockSettledAt: Date | null,
  now: Date,
  tickIntervalMs: number,
): number {
  if (clockSettledAt === null) return 0;
  const elapsed = now.getTime() - clockSettledAt.getTime();
  if (elapsed < tickIntervalMs) return 0;
  return Math.floor(elapsed / tickIntervalMs);
}

export function buildWorldClockView(input: {
  world: WorldStateV1;
  clockSettledAt: Date | null;
  config: WorldSimulationClockConfig;
  now?: Date;
}): WorldClockViewV1 {
  const now = input.now ?? new Date();
  const nextTickAt =
    input.clockSettledAt === null
      ? null
      : new Date(
          input.clockSettledAt.getTime() + input.config.tickIntervalMs,
        ).toISOString();
  return {
    enabled: input.config.enabled,
    tick: input.world.tick,
    revision: input.world.revision,
    tickIntervalMs: input.config.tickIntervalMs,
    settledAt: input.clockSettledAt?.toISOString() ?? null,
    nextTickAt,
    dueTicks: dueTicksFor(
      input.clockSettledAt,
      now,
      input.config.tickIntervalMs,
    ),
  };
}

function handlerLog(
  claim: ClaimedWorldSchedule,
  status: WorldClockHandlerLog['status'],
  extras: Omit<
    WorldClockHandlerLog,
    'scheduleId' | 'handlerKey' | 'dueTick' | 'status'
  > = {},
): WorldClockHandlerLog {
  return {
    scheduleId: claim.schedule.scheduleId,
    handlerKey:
      resolveClockScheduleHandlerKey({
        scheduleId: claim.schedule.scheduleId,
        handlerKey: claim.schedule.handlerKey,
      }) ?? claim.schedule.scheduleId,
    dueTick: claim.schedule.dueTick,
    status,
    ...extras,
  };
}

async function readDatabaseNow(executor: DbExecutor): Promise<Date> {
  const result = await executor.execute<{ now: Date | string }>(
    sql`select now() as now`,
  );
  const raw = result.rows[0]?.now;
  const value = raw instanceof Date ? raw : new Date(String(raw ?? ''));
  if (Number.isNaN(value.getTime())) {
    throw new WorldSimulationIntegrityError(
      'world clock',
      WORLD_ID,
      'the database did not return a valid current timestamp',
    );
  }
  return value;
}

@Injectable()
export class WorldSimulationClockService {
  private readonly workerId = `world-clock:${process.pid}:${randomUUID().slice(0, 8)}`;
  private lastLazyAttemptAt = 0;

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: DbClient,
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(WorldSimulationProposalService)
    private readonly proposals: WorldSimulationProposalService,
    @Inject(WorldSimulationExecutorService)
    private readonly executor: WorldSimulationExecutorService,
    @Inject(WorldTerminalDemoService)
    private readonly terminalDemo: WorldTerminalDemoService,
  ) {}

  private clockConfig(): WorldSimulationClockConfig {
    return this.config.getWorldSimulationClock();
  }

  async readStatus(): Promise<WorldClockStatusV1> {
    const config = this.clockConfig();
    const clock = await getWorldClock(this.db, WORLD_ID);
    const serverNow = await readDatabaseNow(this.db);
    return {
      enabled: config.enabled,
      serverNow: serverNow.toISOString(),
      view: clock
        ? buildWorldClockView({
            world: clock.state,
            clockSettledAt: clock.clockSettledAt,
            config,
            now: serverNow,
          })
        : null,
    };
  }

  async maybeAdvance(input?: {
    now?: Date;
    source?: string;
  }): Promise<WorldClockPassResult> {
    const config = this.clockConfig();
    if (!config.enabled) {
      return {
        source: input?.source ?? 'lazy',
        enabled: false,
        skipped: 'disabled',
        advancedTicks: 0,
        settledTicks: [],
        worldTick: null,
        worldRevision: null,
        nextTickAt: null,
        handlers: [],
      };
    }
    const now = Date.now();
    if (now - this.lastLazyAttemptAt < LAZY_THROTTLE_MS) {
      const clock = await getWorldClock(this.db, WORLD_ID).catch(() => null);
      return {
        source: input?.source ?? 'lazy',
        enabled: config.enabled,
        skipped: 'throttled',
        advancedTicks: 0,
        settledTicks: [],
        worldTick: clock?.state.tick ?? null,
        worldRevision: clock?.state.revision ?? null,
        nextTickAt:
          clock?.clockSettledAt === null || clock?.clockSettledAt === undefined
            ? null
            : new Date(
                clock.clockSettledAt.getTime() + config.tickIntervalMs,
              ).toISOString(),
        handlers: [],
      };
    }
    this.lastLazyAttemptAt = now;
    return this.runTick({
      now: input?.now,
      source: input?.source ?? 'lazy',
    });
  }

  runTick(input?: {
    now?: Date;
    source?: string;
  }): Promise<WorldClockPassResult> {
    return this.advance({
      maxTicks: 1,
      now: input?.now,
      source: input?.source ?? 'tick',
    });
  }

  runCronPass(): Promise<WorldClockPassResult> {
    return this.advance({ source: 'cron' });
  }

  async advance(input?: {
    maxTicks?: number;
    now?: Date;
    source?: string;
  }): Promise<WorldClockPassResult> {
    const config = this.clockConfig();
    const source = input?.source ?? 'manual';
    if (!config.enabled) {
      return {
        source,
        enabled: false,
        skipped: 'disabled',
        advancedTicks: 0,
        settledTicks: [],
        worldTick: null,
        worldRevision: null,
        nextTickAt: null,
        handlers: [],
      };
    }
    const statusClock = await getWorldClock(this.db, WORLD_ID);
    const baseResult = (): WorldClockPassResult => ({
      source,
      enabled: config.enabled,
      advancedTicks: 0,
      settledTicks: [],
      worldTick: statusClock?.state.tick ?? null,
      worldRevision: statusClock?.state.revision ?? null,
      nextTickAt:
        statusClock?.clockSettledAt === null ||
        statusClock?.clockSettledAt === undefined
          ? null
          : new Date(
              statusClock.clockSettledAt.getTime() + config.tickIntervalMs,
            ).toISOString(),
      handlers: [],
    });
    if (!config.enabled) {
      return { ...baseResult(), skipped: 'disabled' };
    }
    const maxTicks = clampMaxTicks(
      input?.maxTicks ?? config.maxCatchupTicks,
      config.maxCatchupTicks,
    );
    if (
      input?.now !== undefined &&
      this.config.get('NODE_ENV') === 'production'
    ) {
      throw new WorldSimulationValidationError(
        createWorldSimulationRejection(
          'validation',
          'invalid_validation_input',
          'A forced clock instant is only available outside production',
        ),
      );
    }
    const passNow = input?.now ?? (await readDatabaseNow(this.db));
    if (statusClock) {
      const dueWorlds = await listDueWorldClocks(this.db, {
        now: passNow,
        tickIntervalMs: config.tickIntervalMs,
        limit: 8,
      });
      if (!dueWorlds.some((world) => world.state.worldId === WORLD_ID)) {
        return { ...baseResult(), skipped: 'not-due' };
      }
    }
    let started = false;
    try {
      const result = await withRedisLock(
        {
          key: CLOCK_LOCK_KEY,
          context: 'world-simulation:clock',
          timeoutMs: CLOCK_LOCK_TTL_MS,
          retries: 0,
          delayMs: 50,
        },
        async (lease) => {
          started = true;
          const pass = await this.runPass({
            config,
            maxTicks,
            passNow,
            source,
          });
          lease.assertHeld();
          return pass;
        },
      );
      return result;
    } catch (error) {
      if (!started) {
        console.warn(
          '[world-simulation] clock pass lock unavailable; skipping',
          {
            source,
            contention: isRedisLockContention(error),
          },
        );
        return {
          ...baseResult(),
          skipped: isRedisLockContention(error) ? 'busy' : 'redis-unavailable',
        };
      }
      throw error;
    }
  }

  private async runPass(input: {
    config: WorldSimulationClockConfig;
    maxTicks: number;
    passNow: Date;
    source: string;
  }): Promise<WorldClockPassResult> {
    const advancedTicks: number[] = [];
    const handlers: WorldClockHandlerLog[] = [];
    let skipped: WorldClockSkipReason | undefined;
    let detail: string | undefined;
    for (let step = 0; step < input.maxTicks; step += 1) {
      const clock = await getWorldClock(this.db, WORLD_ID);
      if (!clock) {
        skipped = 'no-world';
        break;
      }
      if (clock.clockSettledAt === null) {
        const initialized = await this.initializeAnchor(input.passNow);
        skipped = initialized ? 'initialized' : 'not-due';
        break;
      }
      if (
        dueTicksFor(
          clock.clockSettledAt,
          input.passNow,
          input.config.tickIntervalMs,
        ) < 1
      ) {
        if (advancedTicks.length === 0) skipped = 'not-due';
        break;
      }
      const settlement = await this.settleTick({
        tick: clock.state.tick,
        passNow: input.passNow,
      });
      handlers.push(...settlement.handlers);
      if (!settlement.ok) {
        skipped = 'blocked';
        detail = settlement.detail;
        break;
      }
      const advanced = await this.advanceOneTick({
        expectedTick: clock.state.tick,
        passNow: input.passNow,
        tickIntervalMs: input.config.tickIntervalMs,
      });
      if (!advanced.ok) {
        skipped = 'blocked';
        detail = advanced.detail;
        break;
      }
      advancedTicks.push(clock.state.tick);
      await this.rejectStaleProposals(advanced.revision);
    }
    const finalClock = await getWorldClock(this.db, WORLD_ID);
    return {
      source: input.source,
      enabled: input.config.enabled,
      ...(skipped === undefined ? {} : { skipped }),
      ...(detail === undefined ? {} : { detail }),
      advancedTicks: advancedTicks.length,
      settledTicks: advancedTicks,
      worldTick: finalClock?.state.tick ?? null,
      worldRevision: finalClock?.state.revision ?? null,
      nextTickAt:
        finalClock?.clockSettledAt === null ||
        finalClock?.clockSettledAt === undefined
          ? null
          : new Date(
              finalClock.clockSettledAt.getTime() + input.config.tickIntervalMs,
            ).toISOString(),
      handlers,
    };
  }

  private async initializeAnchor(settledAt: Date): Promise<boolean> {
    const clock = await getWorldClock(this.db, WORLD_ID);
    if (!clock || clock.clockSettledAt !== null) return false;
    return this.db.transaction(async (tx) => {
      const initialized = await initializeWorldClockAnchor(tx, {
        worldId: WORLD_ID,
        expectedRevision: clock.state.revision,
        settledAt,
      });
      return initialized !== null;
    });
  }

  private async settleTick(input: {
    tick: number;
    passNow: Date;
  }): Promise<TickSettlementResult> {
    const handlers: WorldClockHandlerLog[] = [];
    const daily = await this.ensureDailySettlement(input.tick);
    if (!daily.ok) {
      return { ok: false, detail: daily.detail, handlers };
    }
    let processed = 0;
    while (processed < MAX_DUE_SCHEDULES_PER_TICK) {
      const claims = await this.db.transaction((tx) =>
        claimDueSchedules(tx, {
          worldId: WORLD_ID,
          dueTick: input.tick,
          claimedBy: this.workerId,
          limit: SCHEDULE_CLAIM_LIMIT,
          leaseMs: SCHEDULE_LEASE_MS,
          now: input.passNow,
          handlerKeys: WORLD_CLOCK_HANDLER_KEYS,
        }),
      );
      if (claims.length === 0) break;
      claims.sort(compareClockSchedulePriority);
      for (const claim of claims) {
        const result = await this.processSchedule(claim, input.tick);
        handlers.push(...result.handlers);
        if (!result.ok) {
          return { ok: false, detail: result.detail, handlers };
        }
        processed += 1;
        if (processed >= MAX_DUE_SCHEDULES_PER_TICK) {
          return {
            ok: false,
            detail: `tick ${input.tick} has more than ${MAX_DUE_SCHEDULES_PER_TICK} due schedules`,
            handlers,
          };
        }
      }
    }
    return { ok: true, handlers };
  }

  private async processSchedule(
    claim: ClaimedWorldSchedule,
    tick: number,
  ): Promise<{
    ok: boolean;
    detail?: string;
    handlers: WorldClockHandlerLog[];
  }> {
    const handlerKey = resolveClockScheduleHandlerKey({
      scheduleId: claim.schedule.scheduleId,
      handlerKey: claim.schedule.handlerKey,
    });
    if (!handlerKey) {
      return {
        ok: false,
        detail: `schedule ${claim.schedule.scheduleId} has no deterministic handler`,
        handlers: [],
      };
    }
    if (handlerKey === 'cache.changqi.decay') {
      await this.ensureCacheEscrowBackingForHandler();
    }
    if (handlerKey === 'changqi.terminal-demo') {
      for (let attempt = 1; attempt <= MAX_HANDLER_ATTEMPTS; attempt += 1) {
        const result = await this.terminalDemo.bootstrap();
        if (result.receipt.status !== 'applied') {
          continue;
        }
        const completed = await this.completeClaimedSchedule({
          claim,
          proposalId: result.proposalId,
        });
        return {
          ok: completed,
          ...(completed
            ? {}
            : {
                detail: `schedule ${claim.schedule.scheduleId} applied but its lease could not be completed`,
              }),
          handlers: [
            handlerLog(claim, completed ? 'applied' : 'completed-lost', {
              proposalId: result.proposalId,
              attempts: attempt,
            }),
          ],
        };
      }
      return {
        ok: false,
        detail: `terminal demo did not apply after ${MAX_HANDLER_ATTEMPTS} attempts`,
        handlers: [handlerLog(claim, 'rejected')],
      };
    }
    const prefix = `clock.${handlerKey}.t${claim.schedule.dueTick}.`;
    for (let attempt = 1; attempt <= MAX_HANDLER_ATTEMPTS; attempt += 1) {
      const found = await this.findOccurrence(prefix);
      if (found?.applied === true) {
        const completed = await this.completeClaimedSchedule({
          claim,
          proposalId: found.proposalId,
        });
        return {
          ok: completed,
          ...(completed
            ? {}
            : {
                detail: `schedule ${claim.schedule.scheduleId} applied but its lease could not be completed`,
              }),
          handlers: [
            handlerLog(claim, completed ? 'applied' : 'completed-lost', {
              proposalId: found.proposalId,
              attempts: attempt,
            }),
          ],
        };
      }
      const clock = await getWorldClock(this.db, WORLD_ID);
      if (!clock || clock.state.tick !== tick) {
        return {
          ok: false,
          detail: `world tick moved away from ${tick} while settling ${claim.schedule.scheduleId}`,
          handlers: [],
        };
      }
      const assembly = await withWorldSimulationStateSnapshot(this.db, (tx) =>
        assembleWorldSimulationState(tx),
      );
      if (assembly.world.tick !== tick) {
        return {
          ok: false,
          detail: `assembled tick ${assembly.world.tick} does not match ${tick}`,
          handlers: [],
        };
      }
      const build = buildClockScheduleHandler({
        assembly,
        worldTick: tick,
        schedule: {
          scheduleId: claim.schedule.scheduleId,
          dueTick: claim.schedule.dueTick,
          handlerKey: claim.schedule.handlerKey,
          actor: claim.schedule.actor,
          intent: claim.schedule.intent,
        },
      });
      if (build.kind !== 'program') {
        return {
          ok: false,
          detail: `handler ${handlerKey} returned a terminal build on the program path`,
          handlers: [],
        };
      }
      const applied = await this.submitAdjudicateApply({
        assembly,
        prefix,
        attempt,
        build,
        reusable: found?.applied === false ? found : null,
      });
      if (applied.status === 'applied') {
        const completed = await this.completeClaimedSchedule({
          claim,
          proposalId: applied.proposalId,
        });
        return {
          ok: completed,
          ...(completed
            ? {}
            : {
                detail: `schedule ${claim.schedule.scheduleId} applied but its lease could not be completed`,
              }),
          handlers: [
            handlerLog(claim, completed ? 'applied' : 'completed-lost', {
              proposalId: applied.proposalId,
              attempts: attempt,
              ...(build.legacyUnbackedCache === true
                ? { legacyUnbackedCache: true }
                : {}),
            }),
          ],
        };
      }
      if (applied.status === 'rejected') {
        console.warn('[world-simulation] clock handler rejected; retrying', {
          scheduleId: claim.schedule.scheduleId,
          handlerKey,
          rationale: applied.rationale,
          attempt,
        });
      }
    }
    return {
      ok: false,
      detail: `schedule ${claim.schedule.scheduleId} (${handlerKey}) did not apply after ${MAX_HANDLER_ATTEMPTS} attempts`,
      handlers: [handlerLog(claim, 'rejected')],
    };
  }

  private async ensureDailySettlement(
    tick: number,
  ): Promise<{ ok: boolean; detail?: string }> {
    const prefix = `clock.${DAILY_SETTLEMENT_HANDLER}.t${tick}.`;
    for (let attempt = 1; attempt <= MAX_HANDLER_ATTEMPTS; attempt += 1) {
      const found = await this.findOccurrence(prefix);
      if (found?.applied === true) return { ok: true };
      const clock = await getWorldClock(this.db, WORLD_ID);
      if (!clock || clock.state.tick !== tick) {
        return {
          ok: false,
          detail: `world tick moved away from ${tick} before daily settlement`,
        };
      }
      const assembly = await withWorldSimulationStateSnapshot(this.db, (tx) =>
        assembleWorldSimulationState(tx),
      );
      const build = buildDailySettlementProgram({
        assembly,
        tick,
      });
      const applied = await this.submitAdjudicateApply({
        assembly,
        prefix,
        attempt,
        build,
        reusable: found?.applied === false ? found : null,
      });
      if (applied.status === 'applied') return { ok: true };
    }
    return {
      ok: false,
      detail: `daily settlement for tick ${tick} did not apply after ${MAX_HANDLER_ATTEMPTS} attempts`,
    };
  }

  private async findOccurrence(
    prefix: string,
  ): Promise<FoundOccurrence | null> {
    const proposals = await listWorldProposalsByIdempotencyPrefix(
      this.db,
      WORLD_ID,
      prefix,
      16,
    );
    for (const proposal of proposals) {
      const receipt = await getApplicationReceipt(
        this.db,
        WORLD_ID,
        proposal.proposalId,
      );
      if (receipt?.status === 'applied') {
        return {
          applied: true,
          proposalId: proposal.proposalId,
          receipt,
        };
      }
      if (receipt?.status === 'stale') continue;
      const verdict = await getVerdictForProposal(this.db, proposal.proposalId);
      if (verdict?.verdict.decision === 'rejected') continue;
      return {
        applied: false,
        proposalId: proposal.proposalId,
        proposal,
        verdict,
      };
    }
    return null;
  }

  private async submitAdjudicateApply(input: {
    assembly: WorldStateAssembly;
    prefix: string;
    attempt: number;
    build: ClockProgramBuild;
    reusable: ReusableOccurrence | null;
  }): Promise<
    | { status: 'applied'; proposalId: string }
    | { status: 'rejected'; rationale: string }
    | { status: 'stale' }
  > {
    const revision = input.assembly.world.revision;
    const reusable =
      input.reusable && input.reusable.proposal?.baseWorldRevision === revision
        ? input.reusable
        : null;
    let proposalId: string;
    let verdict = reusable?.verdict ?? null;
    if (reusable && reusable.proposal) {
      proposalId = reusable.proposal.proposalId;
    } else {
      const program: WorldMutationProgramV1 = input.build.program;
      const proposal: WorldSystemTransitionProposalV1 = {
        version: 1,
        kind: 'world.transition.proposed',
        proposalId: randomUUID(),
        worldId: WORLD_ID,
        tick: input.assembly.world.tick,
        baseWorldRevision: revision,
        actor: { kind: 'world', id: WORLD_ID },
        intent: {
          summary: input.build.summary,
          rationale: input.build.rationale,
          knowledgeRefs: input.build.knowledgeRefs,
        },
        originalProgram: program,
        originalProgramHash: hashWorldMutationProgram(program),
        idempotencyKey: `${input.prefix}rev-${revision}.a${input.attempt}`,
        createdAt: new Date().toISOString(),
      };
      const submitted = await this.proposals.submitSystem({
        version: 1,
        kind: 'world.transition.proposal.submission',
        proposal,
      });
      proposalId = submitted.proposal.proposalId;
      verdict = await getVerdictForProposal(this.db, proposalId);
    }
    if (!verdict) {
      verdict = (await this.proposals.adjudicate({ proposalId })).verdict;
    }
    const outcome = await this.executor.apply({
      proposalId,
      verdictId: verdict.verdict.verdictId,
    });
    if (outcome.status === 'applied') {
      return { status: 'applied', proposalId };
    }
    if (outcome.status === 'stale') return { status: 'stale' };
    return { status: 'rejected', rationale: outcome.verdict.verdict.rationale };
  }

  /**
   * A cache created before cache-storage escrow existed is backfilled from its
   * source actor under the world row + cache row locks. This never mints and is
   * idempotent; the claim/decay program that follows can then move the escrow
   * balance with a balanced ledger leg.
   */
  private async ensureCacheEscrowBackingForHandler(): Promise<void> {
    await this.db.transaction(async (tx) => {
      const world = await lockWorldState(tx, WORLD_ID);
      const cache = await lockCache(
        tx,
        WORLD_ID,
        CHANGQI_CACHE_TEMPLATE.cacheId,
      );
      if (cache.status !== 'available') return;
      await ensureWorldCacheEscrowBacking(tx, {
        worldId: WORLD_ID,
        worldRevision: world.revision,
        backingRef: cache.cacheId,
        sourceActor: cache.sourceActor,
        items: worldLedgerCacheQuantities(cache.items, LEDGER_ITEM_RESOURCES),
      });
    });
  }

  private async completeClaimedSchedule(input: {
    claim: ClaimedWorldSchedule;
    proposalId: string;
  }): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const schedule = await getSchedule(
        tx,
        WORLD_ID,
        input.claim.schedule.scheduleId,
      );
      if (!schedule) return false;
      const receipt = await getApplicationReceipt(
        tx,
        WORLD_ID,
        input.proposalId,
      );
      if (receipt?.status !== 'applied') return false;
      if (schedule.status === 'completed') return true;
      if (
        schedule.status === 'pending' &&
        schedule.dueTick > input.claim.schedule.dueTick
      ) {
        return true;
      }
      if (
        schedule.status !== 'claimed' ||
        schedule.claimedBy !== input.claim.claimedBy ||
        schedule.leaseToken !== input.claim.leaseToken
      ) {
        return false;
      }
      const completedAt = new Date();
      const completed =
        schedule.repeatEveryTicks !== null
          ? await completeRecurringSchedule(tx, {
              worldId: WORLD_ID,
              scheduleId: schedule.scheduleId,
              claimedBy: input.claim.claimedBy,
              leaseToken: input.claim.leaseToken,
              completedAt,
            })
          : await completeSchedule(tx, {
              worldId: WORLD_ID,
              scheduleId: schedule.scheduleId,
              claimedBy: input.claim.claimedBy,
              leaseToken: input.claim.leaseToken,
              completedAt,
            });
      return completed !== null;
    });
  }

  private async advanceOneTick(input: {
    expectedTick: number;
    passNow: Date;
    tickIntervalMs: number;
  }): Promise<{ ok: true; revision: number } | { ok: false; detail: string }> {
    return this.db.transaction(async (tx) => {
      const claimed = await claimDueWorldClocks(tx, {
        now: input.passNow,
        tickIntervalMs: input.tickIntervalMs,
        limit: 8,
      });
      const clock = claimed.find((world) => world.state.worldId === WORLD_ID);
      if (!clock) {
        return {
          ok: false as const,
          detail:
            'the world clock row is not claimable (not due or locked by another pass)',
        };
      }
      if (clock.state.tick !== input.expectedTick) {
        return {
          ok: false as const,
          detail: `claimed tick ${clock.state.tick} differs from expected ${input.expectedTick}`,
        };
      }
      if (clock.clockSettledAt === null) {
        return {
          ok: false as const,
          detail: 'the world clock anchor disappeared before advance',
        };
      }
      const unsettled = await countUnsettledDueSchedules(tx, {
        worldId: WORLD_ID,
        dueTick: input.expectedTick,
      });
      if (unsettled > 0) {
        return {
          ok: false as const,
          detail: `${unsettled} due handled schedule(s) remain unsettled at tick ${input.expectedTick}`,
        };
      }
      const dailyPrefix = `clock.${DAILY_SETTLEMENT_HANDLER}.t${input.expectedTick}.`;
      const dailyProposals = await listWorldProposalsByIdempotencyPrefix(
        tx,
        WORLD_ID,
        dailyPrefix,
        16,
      );
      let dailyApplied = false;
      for (const proposal of dailyProposals) {
        const receipt = await getApplicationReceipt(
          tx,
          WORLD_ID,
          proposal.proposalId,
        );
        if (receipt?.status === 'applied') {
          dailyApplied = true;
          break;
        }
      }
      if (!dailyApplied) {
        return {
          ok: false as const,
          detail: `daily settlement for tick ${input.expectedTick} is not applied`,
        };
      }
      const settledAt = new Date(
        Math.min(
          input.passNow.getTime(),
          clock.clockSettledAt.getTime() + input.tickIntervalMs,
        ),
      );
      const advanced = await advanceWorldClock(tx, {
        worldId: WORLD_ID,
        expectedRevision: clock.state.revision,
        expectedTick: input.expectedTick,
        stepTicks: 1,
        settledAt,
      });
      if (!advanced) {
        return {
          ok: false as const,
          detail: `world revision ${clock.state.revision} could not advance tick ${input.expectedTick}`,
        };
      }
      return { ok: true as const, revision: advanced.state.revision };
    });
  }

  /**
   * A clock roll invalidates every unadjudicated proposal bound to an older
   * base revision. Persist one rules-rejected verdict per proposal so a slow
   * adjudicator cannot spend model calls on a decision the world already
   * invalidated. Producers re-propose at the new tick/revision.
   */
  private async rejectStaleProposals(currentRevision: number): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        const rows = await tx
          .select({
            proposalId: worldSimulationProposals.proposalId,
            worldId: worldSimulationProposals.worldId,
            baseWorldRevision: worldSimulationProposals.baseWorldRevision,
            originalProgramHash: worldSimulationProposals.originalProgramHash,
          })
          .from(worldSimulationProposals)
          .where(
            and(
              eq(worldSimulationProposals.worldId, WORLD_ID),
              lt(
                worldSimulationProposals.baseWorldRevision,
                BigInt(currentRevision),
              ),
              notExists(
                tx
                  .select({ one: sql`1` })
                  .from(worldSimulationVerdicts)
                  .where(
                    eq(
                      worldSimulationVerdicts.proposalId,
                      worldSimulationProposals.proposalId,
                    ),
                  ),
              ),
            ),
          )
          .orderBy(asc(worldSimulationProposals.createdAt))
          .limit(STALE_PROPOSAL_SWEEP_LIMIT);
        for (const row of rows) {
          const baseRevision = Number(row.baseWorldRevision);
          if (baseRevision >= currentRevision) continue;
          const verdict = WorldTransitionVerdictV1Schema.parse({
            version: 1,
            kind: 'world.transition.verdict',
            verdictId: randomUUID(),
            proposalId: row.proposalId,
            worldId: row.worldId,
            originalProgramHash: row.originalProgramHash,
            decision: 'rejected',
            rationale: `World clock advanced to revision ${currentRevision}; proposal base revision ${baseRevision} is stale. Re-propose at the current world tick.`,
            changes: [],
          });
          const record = WorldTransitionVerdictRecordV1Schema.parse({
            version: WORLD_SIMULATION_CONTRACT_VERSION,
            kind: 'world.transition.verdict.record',
            decidedBy: 'rules',
            decidedAt: new Date().toISOString(),
            decidedAtWorldRevision: currentRevision,
            verdict,
          });
          try {
            await insertVerdictIdempotent(tx, record);
          } catch (error) {
            if (error instanceof WorldSimulationConflictError) continue;
            throw error;
          }
        }
      });
    } catch (error) {
      console.warn(
        '[world-simulation] stale proposal sweep failed; producers may still re-propose later',
        { currentRevision, error },
      );
    }
  }
}
