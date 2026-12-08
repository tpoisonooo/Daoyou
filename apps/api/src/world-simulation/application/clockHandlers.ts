import {
  BAISHUI_LIVING_ROUTE_IDS,
  BAISHUI_LIVING_ROUTINES,
  BAISHUI_PROVISIONAL_PROFILE,
  BAISHUI_SCHEDULE_HANDLERS,
  CHANGQI_TERMINAL_DEMO,
  WORLD_ACTOR_REFS,
  WORLD_SIMULATION_SEED_PAYLOAD,
  WORLD_SIMULATION_WORLD_ID,
  type WorldBaishuiLivingRouteStepV1,
  type WorldBaishuiLivingStandingFlowV1,
  type WorldBaishuiScheduleHandlerV1,
} from '@daoyou/game-content/world-simulation';
import {
  WORLD_ACTIVITY_SUMMARY_MAX_LENGTH,
  WorldMutationProgramV1Schema,
  formatWorldAmount,
  parseWorldAmount,
  sameWorldActor,
  sameWorldLocation,
  worldActorKey,
  worldLocationKey,
  worldResourceLedgerAccountKey,
  worldStockKey,
  type WorldActivityCategory,
  type WorldActorRef,
  type WorldKnowledgeRef,
  type WorldLocationRef,
  type WorldMutationOperation,
  type WorldMutationProgramV1,
  type WorldNpcStateV1,
  type WorldPopulationCohortV1,
  type WorldResourceLedgerAccountRef,
  type WorldStockRef,
  type WorldTransitionIntent,
} from '@daoyou/game-domain/world-simulation';
import {
  resolveWorldStockGrowthMode,
  worldStockGrowthMode,
  type WorldSimulationCatalogV1,
  type WorldSimulationStateV1,
  type WorldStockGrowthModePolicyV1,
} from '@daoyou/game-rules/world-simulation';
import { WorldSimulationIntegrityError } from '@server/lib/repositories/world-simulation/errors.js';
import {
  WORLD_LEDGER_EXTERNAL_IDS,
  worldLedgerCacheQuantities,
  worldLedgerItemResourceIndex,
} from '@server/lib/repositories/world-simulation/ledgerRepository.js';
import {
  locationGrowthRuleId,
  type WorldStateAssembly,
} from './catalogState.js';

const WORLD_ID = WORLD_SIMULATION_WORLD_ID;
const GROWTH_PROFILE = WORLD_SIMULATION_SEED_PAYLOAD.growthProfile;
const NUMBERS = BAISHUI_PROVISIONAL_PROFILE;
const WANQIAO_ORDER_EXTERNAL_ID = 'asset.wanqiao.pharmacy-order';
const HUANGFENG_TAX_EXTERNAL_ID = 'asset.huangfeng.drug-tax';
const CACHE_STORAGE_EXTERNAL_ID = WORLD_LEDGER_EXTERNAL_IDS.cacheStorage;
const MAX_GROWTH_CHUNKS_PER_STOCK = 16;
const MAX_PROGRAM_OPS = 60;
const DAWN_FERRY_ACTIVITY_ID = 'activity.baishui-town.dawn-ferry';
const SEARCH_CHANGQI_ACTIVITY_ID = 'activity.baishui-town.search-changqi';
const LEDGER_ITEM_RESOURCES = worldLedgerItemResourceIndex(
  WORLD_SIMULATION_SEED_PAYLOAD.resources.map((seed) => ({
    resourceId: seed.resource.resourceId,
    itemIds: seed.itemIds,
  })),
);

const GROWTH_MODE_POLICY: WorldStockGrowthModePolicyV1 = {
  thresholdPercentOfCapacity:
    GROWTH_PROFILE.recovering.thresholdPercentOfCapacity,
  recoveringDurationDays: GROWTH_PROFILE.recovering.durationTicks,
  recoveringMultiplierNumerator: GROWTH_PROFILE.recovering.multiplierNumerator,
  recoveringMultiplierDenominator:
    GROWTH_PROFILE.recovering.multiplierDenominator,
  dormantDurationDays: GROWTH_PROFILE.dormant.durationTicks,
};

export interface ClockProgramBuild {
  kind: 'program';
  program: WorldMutationProgramV1;
  summary: string;
  rationale: string;
  knowledgeRefs: WorldKnowledgeRef[];
  /** The program only carries the revision assertion; no world row changed. */
  markerOnly: boolean;
  /** A legacy cache without an escrow balance; no ledger leg was emitted. */
  legacyUnbackedCache?: boolean;
}

export interface ClockTerminalDemoBuild {
  kind: 'terminal-demo';
  summary: string;
  rationale: string;
  knowledgeRefs: WorldKnowledgeRef[];
}

export type ClockScheduleHandlerBuild =
  ClockProgramBuild | ClockTerminalDemoBuild;

export interface ClockScheduleHandlerInput {
  assembly: WorldStateAssembly;
  worldTick: number;
  schedule: {
    scheduleId: string;
    dueTick: number;
    handlerKey: string | null;
    actor: WorldActorRef;
    intent: WorldTransitionIntent;
  };
}

interface WorkingStock {
  stock: WorldStockRef;
  amount: bigint;
  capacity: bigint;
  revision: number;
  lastSettledTick: number;
}

interface WorkingWorld {
  stocks: Map<string, WorkingStock>;
  ledger: Map<string, bigint>;
}

interface Rational {
  numerator: bigint;
  denominator: bigint;
}

function fail(detail: string): never {
  throw new WorldSimulationIntegrityError(
    'world clock handler',
    WORLD_ID,
    detail,
  );
}

function compareStrings(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function locationLabel(location: WorldLocationRef): string {
  return location.kind === 'area' ? location.placeId : location.nodeId;
}

function pharmacyLocationOrFail(): WorldLocationRef {
  const location = WORLD_SIMULATION_SEED_PAYLOAD.locations.find(
    (seed) =>
      seed.location.kind === 'area' && seed.location.placeId === 'baishui-town',
  )?.location;
  if (!location) fail('the Baishui town pharmacy location is missing');
  return location;
}

export function compareClockSchedulePriority(
  left: {
    schedule: {
      handlerKey: string | null;
      dueTick: number;
      scheduleId: string;
    };
  },
  right: {
    schedule: {
      handlerKey: string | null;
      dueTick: number;
      scheduleId: string;
    };
  },
): number {
  const priority = (handlerKey: string | null): number => {
    switch (handlerKey) {
      case 'changqi.terminal-demo':
        return 10;
      case 'baishui-town.pharmacy-consumption':
        return 20;
      case 'huangfeng.drug-tax':
        return 30;
      case 'wanqiao.herb-order':
        return 40;
      case 'baishui-town.population-check':
      case 'baishui-town.births':
      case 'baishui-town.deaths':
        return 50;
      case 'ahe.daily-ferry':
        return 60;
      case 'huangfeng.patrol.foothill':
      case 'huangfeng.patrol.ferry':
        return 70;
      case 'baishui-town.search-changqi':
        return 80;
      case 'cache.changqi.decay':
        return 90;
      case 'baishui-town.dawn-ferry':
        return 95;
      default:
        return 100;
    }
  };
  const byPriority =
    priority(left.schedule.handlerKey) - priority(right.schedule.handlerKey);
  if (byPriority !== 0) return byPriority;
  if (left.schedule.dueTick !== right.schedule.dueTick) {
    return left.schedule.dueTick - right.schedule.dueTick;
  }
  return compareStrings(left.schedule.scheduleId, right.schedule.scheduleId);
}

function assertWorldRevision(
  revision: number,
): Extract<WorldMutationOperation, { op: 'assert.worldRevision' }> {
  return { op: 'assert.worldRevision', expectedRevision: revision };
}

function dedupeKnowledgeRefs(
  refs: readonly WorldKnowledgeRef[],
): WorldKnowledgeRef[] {
  const byKey = new Map<string, WorldKnowledgeRef>();
  for (const ref of refs) {
    byKey.set(`${ref.source}:${ref.refId}`, ref);
  }
  return [...byKey.values()].slice(0, 32);
}

function buildIntent(input: {
  summary: string;
  rationale: string;
  knowledgeRefs: readonly WorldKnowledgeRef[];
}): { summary: string; rationale: string; knowledgeRefs: WorldKnowledgeRef[] } {
  return {
    summary: input.summary.trim().slice(0, 500),
    rationale: input.rationale.trim().slice(0, 2000),
    knowledgeRefs: dedupeKnowledgeRefs(input.knowledgeRefs),
  };
}

function scheduleIntent(
  input: ClockScheduleHandlerInput,
  detail: string,
): { summary: string; rationale: string; knowledgeRefs: WorldKnowledgeRef[] } {
  return buildIntent({
    summary: `第 ${input.worldTick} 日：${input.schedule.intent.summary}${
      detail.length > 0 ? `；${detail}` : ''
    }`,
    rationale: `世界时钟确定性处理器 ${input.schedule.handlerKey ?? input.schedule.scheduleId} 在 dueTick ${input.schedule.dueTick}（执行于第 ${input.worldTick} 日）结算。${input.schedule.intent.rationale} 处理器不调用 LLM，也不读取玩家输入。`,
    knowledgeRefs: input.schedule.intent.knowledgeRefs,
  });
}

function markerBuild(
  input: ClockScheduleHandlerInput,
  detail: string,
): ClockProgramBuild {
  const program = WorldMutationProgramV1Schema.parse({
    version: 1,
    kind: 'world.mutation.program',
    ops: [assertWorldRevision(input.assembly.world.revision)],
  });
  return {
    kind: 'program',
    program,
    ...scheduleIntent(input, detail),
    markerOnly: true,
  };
}

function programBuild(input: {
  ops: WorldMutationOperation[];
  summary: string;
  rationale: string;
  knowledgeRefs: readonly WorldKnowledgeRef[];
  markerOnly?: boolean;
  legacyUnbackedCache?: boolean;
}): ClockProgramBuild {
  if (input.ops.length === 0) {
    fail('a clock program must contain at least one operation');
  }
  if (input.ops.length > MAX_PROGRAM_OPS) {
    fail(`a clock program exceeded ${MAX_PROGRAM_OPS} operations`);
  }
  return {
    kind: 'program',
    program: WorldMutationProgramV1Schema.parse({
      version: 1,
      kind: 'world.mutation.program',
      ops: input.ops,
    }),
    summary: input.summary.trim().slice(0, 500),
    rationale: input.rationale.trim().slice(0, 2000),
    knowledgeRefs: dedupeKnowledgeRefs(input.knowledgeRefs),
    markerOnly: input.markerOnly ?? false,
    ...(input.legacyUnbackedCache === undefined
      ? {}
      : { legacyUnbackedCache: input.legacyUnbackedCache }),
  };
}

function scheduleSeedLocation(scheduleId: string): WorldLocationRef | null {
  return (
    WORLD_SIMULATION_SEED_PAYLOAD.schedules.find(
      (seed) => seed.scheduleId === scheduleId,
    )?.location ?? null
  );
}

function activityOperation(input: {
  activityId: string;
  location: WorldLocationRef;
  category: WorldActivityCategory;
  summary: string;
  evidenceRefs: readonly WorldKnowledgeRef[];
}): Extract<WorldMutationOperation, { op: 'activity.observe' }> {
  const evidenceRefs = dedupeKnowledgeRefs(input.evidenceRefs).slice(0, 16);
  const summary = input.summary
    .trim()
    .slice(0, WORLD_ACTIVITY_SUMMARY_MAX_LENGTH);
  if (summary.length === 0 || evidenceRefs.length === 0) {
    fail(`activity ${input.activityId} needs a visible summary and evidence`);
  }
  return {
    op: 'activity.observe',
    activityId: input.activityId,
    location: input.location,
    category: input.category,
    summary,
    evidenceRefs,
  };
}

function activityBuild(input: {
  handler: ClockScheduleHandlerInput;
  activityId: string;
  location: WorldLocationRef;
  category: WorldActivityCategory;
  summary: string;
  evidenceRefs: readonly WorldKnowledgeRef[];
  detail: string;
}): ClockProgramBuild {
  return programBuild({
    ops: [
      assertWorldRevision(input.handler.assembly.world.revision),
      activityOperation(input),
    ],
    ...scheduleIntent(input.handler, input.detail),
  });
}

function readWorkingWorld(state: WorldSimulationStateV1): WorkingWorld {
  return {
    stocks: new Map(
      state.stocks.map((entry) => [
        worldStockKey(entry.stock),
        {
          stock: entry.stock,
          amount: BigInt(entry.amount),
          capacity: BigInt(entry.capacity),
          revision: entry.revision,
          lastSettledTick: entry.lastSettledTick,
        },
      ]),
    ),
    ledger: new Map(
      state.ledger.map((balance) => [
        worldResourceLedgerAccountKey(balance.endpoint),
        BigInt(balance.amount),
      ]),
    ),
  };
}

function readStock(working: WorkingWorld, stock: WorldStockRef): WorkingStock {
  const entry = working.stocks.get(worldStockKey(stock));
  if (!entry) {
    fail(`stock ${worldStockKey(stock)} is missing`);
  }
  return entry;
}

function locationEndpoint(
  resourceId: string,
  location: WorldLocationRef,
): WorldResourceLedgerAccountRef {
  return { resourceId, account: { kind: 'location', location } };
}

function actorEndpoint(
  resourceId: string,
  actor: WorldActorRef,
): WorldResourceLedgerAccountRef {
  return { resourceId, account: { kind: 'actor', actor } };
}

function externalEndpoint(
  resourceId: string,
  externalId: string,
): WorldResourceLedgerAccountRef {
  return { resourceId, account: { kind: 'external', externalId } };
}

function transferOperation(input: {
  from: WorldResourceLedgerAccountRef;
  to: WorldResourceLedgerAccountRef;
  amount: bigint;
  reason: Extract<WorldMutationOperation, { op: 'stock.transfer' }>['reason'];
}): Extract<WorldMutationOperation, { op: 'stock.transfer' }> {
  if (input.amount <= 0n) {
    fail('a stock transfer must move a positive amount');
  }
  return {
    op: 'stock.transfer',
    from: input.from,
    to: input.to,
    amount: formatWorldAmount(input.amount),
    reason: input.reason,
  };
}

function applyWorkingTransfer(
  working: WorkingWorld,
  from: WorldResourceLedgerAccountRef,
  to: WorldResourceLedgerAccountRef,
  amount: bigint,
): void {
  const adjust = (
    endpoint: WorldResourceLedgerAccountRef,
    delta: bigint,
  ): void => {
    if (endpoint.account.kind === 'location') {
      const stock = readStock(working, {
        location: endpoint.account.location,
        resourceId: endpoint.resourceId,
      });
      stock.amount += delta;
      return;
    }
    if (
      endpoint.account.kind === 'actor' ||
      endpoint.account.kind === 'external'
    ) {
      const key = worldResourceLedgerAccountKey(endpoint);
      working.ledger.set(key, (working.ledger.get(key) ?? 0n) + delta);
    }
  };
  adjust(from, -amount);
  adjust(to, amount);
}

function growthStocks(
  assembly: WorldStateAssembly,
): Array<{ stock: WorldStockRef; location: WorldLocationRef }> {
  const growingResourceIds = new Set(
    assembly.catalog.resources
      .filter((resource) => resource.naturallyGrowing)
      .map((resource) => resource.resourceId),
  );
  return assembly.state.stocks
    .filter((entry) => growingResourceIds.has(entry.stock.resourceId))
    .filter((entry) =>
      assembly.catalog.growthRules.some(
        (rule) =>
          rule.growthRuleId === seasonalRuleId(entry.stock.location) &&
          rule.resourceId === entry.stock.resourceId &&
          worldLocationKey(rule.location) ===
            worldLocationKey(entry.stock.location),
      ),
    )
    .map((entry) => ({
      stock: entry.stock,
      location: entry.stock.location,
    }))
    .sort((left, right) =>
      compareStrings(worldStockKey(left.stock), worldStockKey(right.stock)),
    );
}

function seasonalRuleId(location: WorldLocationRef): string {
  const season = GROWTH_PROFILE.seasons.find(
    (entry) => entry.season === GROWTH_PROFILE.defaultSeason,
  );
  if (!season) {
    fail(`the growth profile has no ${GROWTH_PROFILE.defaultSeason} season`);
  }
  return locationGrowthRuleId(season.ruleId, location);
}

function growthRule(
  catalog: WorldSimulationCatalogV1,
  stock: WorldStockRef,
  growthRuleId: string,
) {
  const rule = catalog.growthRules.find(
    (candidate) =>
      candidate.growthRuleId === growthRuleId &&
      candidate.resourceId === stock.resourceId &&
      worldLocationKey(candidate.location) === worldLocationKey(stock.location),
  );
  if (!rule) {
    fail(
      `growth rule ${growthRuleId} is not registered for ${worldStockKey(stock)}`,
    );
  }
  return rule;
}

function buildGrowthOperations(input: {
  assembly: WorldStateAssembly;
  working: WorkingWorld;
  tick: number;
  ops: WorldMutationOperation[];
  notes: string[];
}): void {
  for (const target of growthStocks(input.assembly)) {
    const stock = readStock(input.working, target.stock);
    const days =
      stock.lastSettledTick === input.tick
        ? 1
        : input.tick - stock.lastSettledTick;
    if (days < 0) {
      fail(
        `tick ${input.tick} precedes lastSettledTick ${stock.lastSettledTick} for ${worldStockKey(target.stock)}`,
      );
    }
    const mode = worldStockGrowthMode({
      amount: formatWorldAmount(stock.amount),
      capacity: formatWorldAmount(stock.capacity),
      thresholdPercentOfCapacity: GROWTH_MODE_POLICY.thresholdPercentOfCapacity,
    });
    const seasonRuleId = seasonalRuleId(target.location);
    const seasonRule = growthRule(
      input.assembly.catalog,
      target.stock,
      seasonRuleId,
    );
    const resolution = resolveWorldStockGrowthMode({
      amount: formatWorldAmount(stock.amount),
      capacity: formatWorldAmount(stock.capacity),
      daysElapsed: days,
      seasonalAmountPerWorldDay: seasonRule.amountPerWorldDay,
      policy: GROWTH_MODE_POLICY,
    });
    const authority = BigInt(resolution.authority);
    if (authority === 0n) {
      input.notes.push(
        `${worldStockKey(target.stock)} 在 ${mode} 窗口内不结算生长`,
      );
      continue;
    }
    const remaining = stock.capacity - stock.amount;
    if (remaining === 0n) {
      input.ops.push({
        op: 'stock.settle',
        stock: target.stock,
        expectedRevision: stock.revision,
      });
      input.notes.push(`${worldStockKey(target.stock)} 已满，仅推进结算日`);
      continue;
    }
    let budget = authority < remaining ? authority : remaining;
    const perApplication = BigInt(seasonRule.maxAmountPerApplication);
    let chunks = 0;
    while (budget > 0n) {
      if (chunks >= MAX_GROWTH_CHUNKS_PER_STOCK) {
        fail(
          `growth window for ${worldStockKey(target.stock)} exceeds ${MAX_GROWTH_CHUNKS_PER_STOCK} chunks`,
        );
      }
      const amount = budget < perApplication ? budget : perApplication;
      input.ops.push({
        op: 'stock.grow',
        stock: target.stock,
        growthRuleId: seasonRuleId,
        amount: formatWorldAmount(amount),
      });
      stock.amount += amount;
      budget -= amount;
      chunks += 1;
    }
    input.notes.push(
      `${worldStockKey(target.stock)} 按 ${mode} 模式结算 ${authority} 份生长授权`,
    );
  }
}

function buildStandingFlows(input: {
  assembly: WorldStateAssembly;
  working: WorkingWorld;
  tick: number;
  ops: WorldMutationOperation[];
  notes: string[];
}): void {
  const pharmacyLocation = pharmacyLocationOrFail();
  const flows = [...BAISHUI_LIVING_ROUTINES.standingFlows].sort((left, right) =>
    compareStrings(left.handlerKey, right.handlerKey),
  );
  for (const flow of flows) {
    const amount = standingFlowAmount(input, flow, pharmacyLocation);
    if (amount <= 0n) continue;
    const from = locationEndpoint(flow.resourceId, flow.location);
    const to = locationEndpoint(flow.resourceId, pharmacyLocation);
    input.ops.push(transferOperation({ from, to, amount, reason: 'harvest' }));
    applyWorkingTransfer(input.working, from, to, amount);
    input.notes.push(
      `${flow.handlerKey} 从 ${locationLabel(flow.location)} 采 ${formatWorldAmount(amount)} 份入药铺`,
    );
  }
}

function standingFlowAmount(
  input: {
    assembly: WorldStateAssembly;
    working: WorkingWorld;
    tick: number;
    notes: string[];
  },
  flow: WorldBaishuiLivingStandingFlowV1,
  pharmacyLocation: WorldLocationRef,
): bigint {
  if (input.tick < flow.startsAtTick) return 0n;
  if ((input.tick - flow.startsAtTick) % flow.rate.everyTicks !== 0) return 0n;
  if (flow.stopsAfterNpcTerminal) {
    const npc = input.assembly.state.npcStates.find((entry) =>
      sameWorldActor(entry.npc, flow.stopsAfterNpcTerminal!),
    );
    if (!npc || npc.status !== 'active') {
      input.notes.push(
        `${flow.handlerKey} 因 ${flow.stopsAfterNpcTerminal.id} 不再采药而跳过`,
      );
      return 0n;
    }
    if (
      flow.supersededByTerminalDemoId &&
      input.tick >= CHANGQI_TERMINAL_DEMO.atTick
    ) {
      input.notes.push(`${flow.handlerKey} 已由终局示范接管，跳过`);
      return 0n;
    }
  }
  const source = readStock(input.working, {
    location: flow.location,
    resourceId: flow.resourceId,
  });
  const destination = readStock(input.working, {
    location: pharmacyLocation,
    resourceId: flow.resourceId,
  });
  const requested = parseWorldAmount(flow.rate.amount);
  const destinationRoom = destination.capacity - destination.amount;
  if (destinationRoom <= 0n) {
    input.notes.push(`${flow.handlerKey} 因药铺已满跳过`);
    return 0n;
  }
  const available = source.amount < requested ? source.amount : requested;
  return available < destinationRoom ? available : destinationRoom;
}

export function buildDailySettlementProgram(input: {
  assembly: WorldStateAssembly;
  tick: number;
}): ClockProgramBuild {
  if (input.assembly.world.tick !== input.tick) {
    fail(
      `daily settlement tick ${input.tick} does not match the assembled world tick ${input.assembly.world.tick}`,
    );
  }
  const working = readWorkingWorld(input.assembly.state);
  const ops: WorldMutationOperation[] = [
    assertWorldRevision(input.assembly.world.revision),
  ];
  const notes: string[] = [];
  buildGrowthOperations({
    assembly: input.assembly,
    working,
    tick: input.tick,
    ops,
    notes,
  });
  buildStandingFlows({
    assembly: input.assembly,
    working,
    tick: input.tick,
    ops,
    notes,
  });
  return programBuild({
    ops,
    summary: `第 ${input.tick} 日世界日结算：自然生长与既有采药流入。${
      notes.length > 0 ? notes.join('；') : '本日没有新的资源结算。'
    }`,
    rationale:
      '世界时钟在推进到下一日前结算当前世界日：先按 M25 的生长模式（正常/恢复/枯竭）结算自然生长，再执行 M27 的常设采药流入。所有数值来自内容基准并通过规则裁决与执行器落账；不调用 LLM，不读取玩家输入。',
    knowledgeRefs: [
      ...BAISHUI_LIVING_ROUTINES.standingFlows.flatMap(
        (flow) => flow.note.sourceRefs,
      ),
      ...BAISHUI_LIVING_ROUTINES.sourceRefs,
    ],
    markerOnly: ops.length === 1,
  });
}

function contentScheduleHandler(
  scheduleId: string,
): WorldBaishuiScheduleHandlerV1 | null {
  const handlers = BAISHUI_SCHEDULE_HANDLERS as unknown as Record<
    string,
    WorldBaishuiScheduleHandlerV1 | undefined
  >;
  return handlers[scheduleId] ?? null;
}

export function resolveClockScheduleHandlerKey(input: {
  scheduleId: string;
  handlerKey: string | null;
}): string | null {
  if (input.handlerKey !== null) return input.handlerKey;
  return contentScheduleHandler(input.scheduleId)?.handlerKey ?? null;
}

function findNpcState(
  assembly: WorldStateAssembly,
  npc: WorldActorRef,
): WorldNpcStateV1 | null {
  return (
    assembly.state.npcStates.find((entry) => sameWorldActor(entry.npc, npc)) ??
    null
  );
}

function findCohort(
  assembly: WorldStateAssembly,
  cohortId: string,
): WorldPopulationCohortV1 {
  const cohort = assembly.state.cohorts.find(
    (entry) => entry.cohort.cohortId === cohortId,
  );
  if (!cohort) {
    fail(`population cohort ${cohortId} is missing`);
  }
  return cohort;
}

function routeStep(
  routeId: string,
  tick: number,
): {
  route: (typeof BAISHUI_LIVING_ROUTINES.routes)[number];
  step: WorldBaishuiLivingRouteStepV1;
} {
  const route = BAISHUI_LIVING_ROUTINES.routes.find(
    (entry) => entry.routeId === routeId,
  );
  if (!route) {
    fail(`living route ${routeId} is missing`);
  }
  const step = route.steps[tick % route.steps.length];
  if (!step) {
    fail(`living route ${routeId} has no step for tick ${tick}`);
  }
  return { route, step };
}

function aheDailyFerry(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const { route, step } = routeStep(
    BAISHUI_LIVING_ROUTE_IDS.aheMorningFerry,
    input.worldTick,
  );
  const npcState = findNpcState(input.assembly, WORLD_ACTOR_REFS.ahe);
  if (!npcState) {
    fail('Ahe has no world NPC state');
  }
  if (npcState.status !== 'active') {
    return markerBuild(
      input,
      `阿禾当前为 ${npcState.status}，今天不安排船期，也不伪造移动。`,
    );
  }
  if (sameWorldLocation(npcState.location, step.location)) {
    return markerBuild(
      input,
      `阿禾已在${locationLabel(step.location)}，今日是同一站位的回船日，不重复移动。`,
    );
  }
  const evidence = dedupeKnowledgeRefs([
    ...step.visibleEvidence.sourceRefs,
    ...route.summary.sourceRefs,
  ]).slice(0, 16);
  if (evidence.length === 0) {
    fail('Ahe route step has no evidence refs');
  }
  return programBuild({
    ops: [
      assertWorldRevision(input.assembly.world.revision),
      {
        op: 'npc.move',
        npc: npcState.npc,
        expectedRevision: npcState.revision,
        fromLocation: npcState.location,
        toLocation: step.location,
        reason: step.activityKey,
        evidenceRefs: evidence,
      },
    ],
    ...scheduleIntent(
      input,
      `阿禾按第 ${input.worldTick} 日路线从${locationLabel(npcState.location)}到${locationLabel(step.location)}；${step.visibleEvidence.text}`,
    ),
  });
}

function townDawnFerry(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'baishui-town.dawn-ferry') {
    fail('the town dawn ferry handler binding is missing');
  }
  // The landing is where the crossing becomes publicly visible. Recording it
  // there is the narrow world-only silent-zone exception for schedule
  // categories; the summary keeps the boat out of the reed-berth window.
  return activityBuild({
    handler: input,
    activityId: DAWN_FERRY_ACTIVITY_ID,
    location: handler.to,
    category: 'ferry',
    summary:
      '镇渡天亮从白水镇开船，横渡到白水渡石阶靠岸，客人先下、药包后卸；只在渡埠停靠，不往芦苇后的旧泊位去。',
    evidenceRefs: input.schedule.intent.knowledgeRefs,
    detail: `镇渡班次按例开行，停靠${locationLabel(handler.to)}渡埠；只记录可见班次，不改动聚合人口或库存。`,
  });
}

function patrolRouteStep(
  routeId: string,
  location: WorldLocationRef,
): {
  route: (typeof BAISHUI_LIVING_ROUTINES.routes)[number];
  step: WorldBaishuiLivingRouteStepV1;
} {
  const route = BAISHUI_LIVING_ROUTINES.routes.find(
    (entry) => entry.routeId === routeId,
  );
  if (!route) {
    fail(`living route ${routeId} is missing`);
  }
  const step = route.steps.find((entry) =>
    sameWorldLocation(entry.location, location),
  );
  if (!step) {
    fail(`living route ${routeId} has no step at ${locationLabel(location)}`);
  }
  return { route, step };
}

function huangfengPatrol(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (
    handler?.handlerKey !== 'huangfeng.patrol.foothill' &&
    handler?.handlerKey !== 'huangfeng.patrol.ferry'
  ) {
    fail('the Huangfeng patrol handler binding is missing');
  }
  const location = scheduleSeedLocation(input.schedule.scheduleId);
  if (!location) {
    fail(
      `schedule ${input.schedule.scheduleId} has no visible patrol location`,
    );
  }
  const { route, step } = patrolRouteStep(handler.routeId, location);
  return activityBuild({
    handler: input,
    activityId: step.activityKey,
    location,
    category: 'patrol',
    summary: step.visibleEvidence.text,
    evidenceRefs: [
      ...step.visibleEvidence.sourceRefs,
      ...route.summary.sourceRefs,
    ],
    detail: `${
      handler.patrolLeg === 'foothill' ? '接引亭' : '白水渡'
    }一段巡山按例出现：${step.visibleEvidence.text}`,
  });
}

function wanqiaoHerbOrder(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'wanqiao.herb-order') {
    fail('the Wanqiao herb order handler binding is missing');
  }
  const stock = readStock(readWorkingWorld(input.assembly.state), {
    location: handler.destination,
    resourceId: handler.resourceId,
  });
  if (stock.amount <= 0n) {
    return markerBuild(
      input,
      '药铺没有可交付的白节根，本单顺延，不制造欠账库存。',
    );
  }
  const requested = parseWorldAmount(handler.orderAmount);
  const amount = stock.amount < requested ? stock.amount : requested;
  return programBuild({
    ops: [
      assertWorldRevision(input.assembly.world.revision),
      transferOperation({
        from: locationEndpoint(handler.resourceId, handler.destination),
        to: externalEndpoint(handler.resourceId, WANQIAO_ORDER_EXTERNAL_ID),
        amount,
        reason: 'trade',
      }),
    ],
    ...scheduleIntent(
      input,
      `药铺向万窍山外部账交付 ${formatWorldAmount(amount)} 份白节根；镇民常用药优先，订单只取剩余。`,
    ),
  });
}

function pharmacyConsumption(
  input: ClockScheduleHandlerInput,
): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'baishui-town.pharmacy-consumption') {
    fail('the pharmacy consumption handler binding is missing');
  }
  const stock = readStock(readWorkingWorld(input.assembly.state), {
    location: handler.location,
    resourceId: handler.resourceId,
  });
  const resident = parseWorldAmount(handler.residentConsumptionPerTick);
  const spoilage = parseWorldAmount(handler.spoilagePerTick);
  const upkeep = stock.amount < resident ? stock.amount : resident;
  const afterUpkeep = stock.amount - upkeep;
  const spoiled = afterUpkeep < spoilage ? afterUpkeep : spoilage;
  if (upkeep === 0n && spoiled === 0n) {
    return markerBuild(
      input,
      '药铺已空，镇民消耗与自然损耗都无可扣减，不制造负库存。',
    );
  }
  const ops: WorldMutationOperation[] = [
    assertWorldRevision(input.assembly.world.revision),
  ];
  const burn = (amount: bigint, reason: 'upkeep' | 'other') => {
    ops.push(
      transferOperation({
        from: locationEndpoint(handler.resourceId, handler.location),
        to: { resourceId: handler.resourceId, account: { kind: 'burn' } },
        amount,
        reason,
      }),
    );
  };
  if (upkeep > 0n) burn(upkeep, 'upkeep');
  if (spoiled > 0n) burn(spoiled, 'other');
  return programBuild({
    ops,
    ...scheduleIntent(
      input,
      `镇民消耗 ${formatWorldAmount(upkeep)} 份、自然损耗 ${formatWorldAmount(spoiled)} 份；先保常用药，再记损耗。`,
    ),
  });
}

function huangfengDrugTax(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'huangfeng.drug-tax') {
    fail('the Huangfeng drug tax handler binding is missing');
  }
  const stock = readStock(readWorkingWorld(input.assembly.state), {
    location: handler.location,
    resourceId: handler.resourceId,
  });
  if (stock.amount <= 0n) {
    return markerBuild(input, '药铺无药可抽，本日税额记零；不制造负库存。');
  }
  const requested = parseWorldAmount(handler.taxPerTick);
  const amount = stock.amount < requested ? stock.amount : requested;
  return programBuild({
    ops: [
      assertWorldRevision(input.assembly.world.revision),
      transferOperation({
        from: locationEndpoint(handler.resourceId, handler.location),
        to: externalEndpoint(handler.resourceId, HUANGFENG_TAX_EXTERNAL_ID),
        amount,
        reason: 'tribute',
      }),
    ],
    ...scheduleIntent(
      input,
      `黄枫谷按例从药铺外部账抽 ${formatWorldAmount(amount)} 份白节根税。`,
    ),
  });
}

function rateRational(rate: { amount: string; everyTicks: number }): Rational {
  return {
    numerator: parseWorldAmount(rate.amount),
    denominator: BigInt(rate.everyTicks),
  };
}

function populationCheck(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'baishui-town.population-check') {
    fail('the population check handler binding is missing');
  }
  const cohort = findCohort(input.assembly, handler.cohortId);
  const size = BigInt(cohort.size);
  if (size === 0n) {
    return markerBuild(input, '白水镇已无人可迁出，人口检查记为无事发生。');
  }
  const inventory = readWorkingWorld(input.assembly.state);
  const pharmacy = readStock(inventory, {
    location: pharmacyLocationOrFail(),
    resourceId: NUMBERS.pharmacy.resourceId,
  });
  const townFlow = BAISHUI_LIVING_ROUTINES.standingFlows.find(
    (flow) => flow.handlerKey === 'pharmacy.gatherer-inflow',
  );
  if (!townFlow) {
    fail('the town gatherer inflow is missing');
  }
  let inflow = rateRational(townFlow.rate);
  const changqiFlow = BAISHUI_LIVING_ROUTINES.standingFlows.find(
    (flow) => flow.handlerKey === 'changqi.daily-harvest',
  );
  if (changqiFlow) {
    const changqi = findNpcState(input.assembly, changqiFlow.actor);
    if (
      changqi?.status === 'active' &&
      input.worldTick < CHANGQI_TERMINAL_DEMO.atTick
    ) {
      const other = rateRational(changqiFlow.rate);
      inflow = {
        numerator:
          inflow.numerator * other.denominator +
          other.numerator * inflow.denominator,
        denominator: inflow.denominator * other.denominator,
      };
    }
  }
  const order = rateRational({
    amount: NUMBERS.pharmacy.wanqiaoOrderAmount,
    everyTicks: NUMBERS.pharmacy.wanqiaoOrderEveryTicks,
  });
  const consumption: Rational = {
    numerator:
      (parseWorldAmount(NUMBERS.pharmacy.residentConsumptionPerTick) +
        parseWorldAmount(NUMBERS.pharmacy.spoilagePerTick) +
        parseWorldAmount(NUMBERS.pharmacy.huangfengTaxPerTick)) *
        order.denominator +
      order.numerator,
    denominator: order.denominator,
  };
  const deficitNumerator =
    consumption.numerator * inflow.denominator -
    inflow.numerator * consumption.denominator;
  const deficitDenominator = consumption.denominator * inflow.denominator;
  const turnoverBelowTwo =
    pharmacy.amount * consumption.denominator < 2n * consumption.numerator;
  let departure = 0n;
  let reason = '药铺周转与缺口都在可承受范围，本日不迁出。';
  if (deficitNumerator > 0n) {
    const deficitDaysAtMost = (days: bigint): boolean =>
      pharmacy.amount * deficitDenominator <= days * deficitNumerator;
    if (deficitDaysAtMost(3n)) {
      departure = 2n;
      reason = '药铺缺口已不足三日，镇民成批迁出，人口减二。';
    } else if (deficitDaysAtMost(7n)) {
      departure = 1n;
      reason = '药铺缺口不足七日，镇民开始迁出，人口减一。';
    } else if (turnoverBelowTwo) {
      departure = 1n;
      reason = '药铺周转不足两日，镇民迁出，人口减一。';
    }
  } else if (turnoverBelowTwo) {
    departure = 1n;
    reason = '药铺周转不足两日，镇民迁出，人口减一。';
  }
  if (departure > size) departure = size;
  if (departure === 0n) {
    return markerBuild(input, reason);
  }
  return programBuild({
    ops: [
      assertWorldRevision(input.assembly.world.revision),
      {
        op: 'population.transition',
        cohort: cohort.cohort,
        expectedRevision: cohort.revision,
        births: '0',
        deaths: '0',
        arrivals: '0',
        departures: formatWorldAmount(departure),
      },
    ],
    ...scheduleIntent(
      input,
      `${reason} V1 只结算可观测的药铺库存/周转子集；信任、恐惧与采药人补位尚未持久化，不凭空判断。`,
    ),
  });
}

function births(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'baishui-town.births') {
    fail('the births handler binding is missing');
  }
  const cohort = findCohort(input.assembly, handler.cohortId);
  const amount = parseWorldAmount(handler.rate.amount);
  if (parseWorldAmount(cohort.size) >= parseWorldAmount(cohort.capacity)) {
    return markerBuild(input, '白水镇人口已到容量上限，本日出生不落账。');
  }
  return programBuild({
    ops: [
      assertWorldRevision(input.assembly.world.revision),
      {
        op: 'population.transition',
        cohort: cohort.cohort,
        expectedRevision: cohort.revision,
        births: formatWorldAmount(amount),
        deaths: '0',
        arrivals: '0',
        departures: '0',
      },
    ],
    ...scheduleIntent(
      input,
      `白水镇聚合人口出生 +${formatWorldAmount(amount)}。`,
    ),
  });
}

function deaths(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'baishui-town.deaths') {
    fail('the deaths handler binding is missing');
  }
  const cohort = findCohort(input.assembly, handler.cohortId);
  const amount = parseWorldAmount(handler.rate.amount);
  if (parseWorldAmount(cohort.size) === 0n) {
    return markerBuild(input, '白水镇已无人可计死亡，本日不落账。');
  }
  return programBuild({
    ops: [
      assertWorldRevision(input.assembly.world.revision),
      {
        op: 'population.transition',
        cohort: cohort.cohort,
        expectedRevision: cohort.revision,
        births: '0',
        deaths: formatWorldAmount(amount),
        arrivals: '0',
        departures: '0',
      },
    ],
    ...scheduleIntent(
      input,
      `白水镇聚合人口死亡 -${formatWorldAmount(amount)}。`,
    ),
  });
}

function searchChangqi(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'baishui-town.search-changqi') {
    fail('the Changqi search handler binding is missing');
  }
  const missing = findNpcState(input.assembly, handler.missingNpc);
  if (!missing || missing.status === 'active') {
    return markerBuild(
      input,
      '常青仍为 active，镇里尚未形成搜寻依据；本日只保留日程，不伪造证词。',
    );
  }
  const location =
    scheduleSeedLocation(input.schedule.scheduleId) ?? handler.searchRoute[0];
  if (!location) {
    fail('the Changqi search has no visible search location');
  }
  return activityBuild({
    handler: input,
    activityId: SEARCH_CHANGQI_ACTIVITY_ID,
    location,
    category: 'search',
    summary:
      '常青没有按日到药铺送货，镇里沿白水渡到柳坡问询阿禾、镇渡船工与巡山，派人搜寻；只在渡埠与坡面寻人，不进入芦苇后的旧泊位。',
    evidenceRefs: handler.witnessRefs,
    detail: `搜寻从${locationLabel(location)}起，沿${handler.searchRoute
      .map((entry) => locationLabel(entry))
      .join('到')}问询；证词来自 ${handler.witnessRefs
      .map((ref) => ref.refId)
      .join('、')}，只记录可见搜寻，不取走遗藏、不推断死因。`,
  });
}

function terminalDemo(
  input: ClockScheduleHandlerInput,
): ClockTerminalDemoBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'changqi.terminal-demo') {
    fail('the terminal demo handler binding is missing');
  }
  return {
    kind: 'terminal-demo',
    summary: `第 ${input.worldTick} 日：常青在柳坡的确定性终局示范。`,
    rationale:
      '复用 WorldTerminalDemoService.bootstrap()：采三份白节根、常青死亡、生成遗藏、人口减一。bootstrap 以自身幂等键检查已应用回执，绝不在时钟重复采摘或重复生成遗藏。V1 不调用 LLM。',
    knowledgeRefs: dedupeKnowledgeRefs([
      ...input.schedule.intent.knowledgeRefs,
      ...CHANGQI_TERMINAL_DEMO.evidenceRefs,
    ]),
  };
}

interface ConservedCacheItem {
  resourceId: string;
  quantity: bigint;
}

function conservedCacheItems(
  items: readonly { itemId: string; quantity: string }[],
): ConservedCacheItem[] {
  return worldLedgerCacheQuantities(items, LEDGER_ITEM_RESOURCES).map(
    (item) => ({
      resourceId: item.resourceId,
      quantity: parseWorldAmount(item.quantity),
    }),
  );
}

function externalBalance(
  state: WorldSimulationStateV1,
  resourceId: string,
  externalId: string,
): bigint {
  return BigInt(
    state.ledger.find(
      (balance) =>
        balance.endpoint.resourceId === resourceId &&
        balance.endpoint.account.kind === 'external' &&
        balance.endpoint.account.externalId === externalId,
    )?.amount ?? '0',
  );
}

function cacheHandler(input: ClockScheduleHandlerInput): ClockProgramBuild {
  const handler = contentScheduleHandler(input.schedule.scheduleId);
  if (handler?.handlerKey !== 'cache.changqi.decay') {
    fail('the Changqi cache handler binding is missing');
  }
  const cache = input.assembly.state.caches.find(
    (entry) => entry.cacheId === handler.cacheId,
  );
  if (!cache) {
    fail(`cache ${handler.cacheId} is missing at tick ${input.worldTick}`);
  }
  if (cache.status !== 'available') {
    return markerBuild(input, `遗藏已是 ${cache.status}，本日不再认领或衰败。`);
  }
  const protectedActors = new Set(
    input.assembly.catalog.storyProtection.nonClaimantActors.map((actor) =>
      worldActorKey(actor),
    ),
  );
  const claimant = handler.thirdPartyClaimOrder.find((actor) =>
    input.assembly.catalog.actors.some(
      (candidate) =>
        worldActorKey(candidate) === worldActorKey(actor) &&
        !protectedActors.has(worldActorKey(actor)),
    ),
  );
  const items = conservedCacheItems(cache.items);
  const fullyBacked = items.every(
    (item) =>
      externalBalance(
        input.assembly.state,
        item.resourceId,
        CACHE_STORAGE_EXTERNAL_ID,
      ) >= item.quantity,
  );
  const ops: WorldMutationOperation[] = [
    assertWorldRevision(input.assembly.world.revision),
  ];
  if (claimant) {
    if (fullyBacked) {
      const pharmacyLocation = pharmacyLocationOrFail();
      const working = readWorkingWorld(input.assembly.state);
      const townPopulaceKey = worldActorKey(WORLD_ACTOR_REFS.townPopulace);
      for (const item of items) {
        const pharmacy = working.stocks.get(
          worldStockKey({
            location: pharmacyLocation,
            resourceId: item.resourceId,
          }),
        );
        const toPharmacy =
          worldActorKey(claimant) === townPopulaceKey &&
          pharmacy !== undefined &&
          pharmacy.capacity - pharmacy.amount >= item.quantity;
        ops.push(
          transferOperation({
            from: externalEndpoint(item.resourceId, CACHE_STORAGE_EXTERNAL_ID),
            to: toPharmacy
              ? locationEndpoint(item.resourceId, pharmacyLocation)
              : actorEndpoint(item.resourceId, claimant),
            amount: item.quantity,
            reason: 'other',
          }),
        );
      }
    }
    ops.push({
      op: 'cache.claim',
      cacheId: cache.cacheId,
      expectedRevision: cache.revision,
      claimant,
    });
    return programBuild({
      ops,
      ...scheduleIntent(
        input,
        `${worldActorKey(claimant)} 在遗藏到期前认领；${
          fullyBacked
            ? '白节根从缓存托管账转入药铺或认领方账。'
            : '缓存托管账未覆盖这批旧遗藏，按无账本腿的旧数据兼容路径认领，不铸造库存。'
        }`,
      ),
      legacyUnbackedCache: !fullyBacked,
    });
  }
  if (fullyBacked) {
    for (const item of items) {
      ops.push(
        transferOperation({
          from: externalEndpoint(item.resourceId, CACHE_STORAGE_EXTERNAL_ID),
          to: { resourceId: item.resourceId, account: { kind: 'burn' } },
          amount: item.quantity,
          reason: 'other',
        }),
      );
    }
  }
  ops.push({
    op: 'cache.decay',
    cacheId: cache.cacheId,
    expectedRevision: cache.revision,
    reason: 'unclaimed-timeout',
  });
  return programBuild({
    ops,
    ...scheduleIntent(
      input,
      `无人认领的遗藏按第五日衰败；${
        fullyBacked
          ? '白节根从缓存托管账销毁，木牌短刀不在资源账本中。'
          : '缓存托管账未覆盖这批旧遗藏，按无账本腿的旧数据兼容路径衰败，不铸造库存。'
      }`,
    ),
    legacyUnbackedCache: !fullyBacked,
  });
}

const HANDLERS: Record<
  string,
  (input: ClockScheduleHandlerInput) => ClockScheduleHandlerBuild
> = {
  'ahe.daily-ferry': aheDailyFerry,
  'baishui-town.dawn-ferry': townDawnFerry,
  'huangfeng.patrol.foothill': huangfengPatrol,
  'huangfeng.patrol.ferry': huangfengPatrol,
  'wanqiao.herb-order': wanqiaoHerbOrder,
  'baishui-town.pharmacy-consumption': pharmacyConsumption,
  'huangfeng.drug-tax': huangfengDrugTax,
  'baishui-town.population-check': populationCheck,
  'baishui-town.births': births,
  'baishui-town.deaths': deaths,
  'baishui-town.search-changqi': searchChangqi,
  'changqi.terminal-demo': terminalDemo,
  'cache.changqi.decay': cacheHandler,
};

export const WORLD_CLOCK_HANDLER_KEYS = Object.keys(HANDLERS);

export function buildClockScheduleHandler(
  input: ClockScheduleHandlerInput,
): ClockScheduleHandlerBuild {
  const handlerKey = resolveClockScheduleHandlerKey({
    scheduleId: input.schedule.scheduleId,
    handlerKey: input.schedule.handlerKey,
  });
  if (!handlerKey) {
    throw new WorldSimulationIntegrityError(
      'world clock handler',
      input.schedule.scheduleId,
      'a due schedule has no deterministic handler key',
    );
  }
  const handler = HANDLERS[handlerKey];
  if (!handler) {
    throw new WorldSimulationIntegrityError(
      'world clock handler',
      handlerKey,
      'the schedule handler key is not registered',
    );
  }
  return handler(input);
}
