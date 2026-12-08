import { z } from 'zod';

import {
  WORLD_STOCK_TRANSFER_REASONS,
  WorldActorRefSchema,
  WorldCacheItemSchema,
  WorldLocationRefSchema,
  WorldMutationAmountSchema,
  WorldMutationProgramV1Schema,
  WorldResourceLedgerAccountRefSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldTickSchema,
  compareWorldAmounts,
  formatWorldAmount,
  sameWorldResourceLedgerAccount,
  worldActorKey,
  worldLocationKey,
  worldResourceLedgerAccountKey,
  worldStockKey,
  type WorldActorRef,
  type WorldCacheV1,
  type WorldDoctrineRevisionV1,
  type WorldFactV1,
  type WorldLocationStockV1,
  type WorldMutationProgramV1,
  type WorldNpcPlayerRelationV1,
  type WorldNpcStateV1,
  type WorldPopulationCohortV1,
  type WorldProgramHash,
  type WorldResourceKindV1,
  type WorldResourceLedgerAccountRef,
  type WorldRevision,
  type WorldTick,
  type WorldWorldId,
} from '@daoyou/game-domain/world-simulation';

import {
  parseWorldSimulationCatalog,
  type WorldSimulationCatalogIndex,
} from './catalog.js';
import type { WorldProgramHasher } from './hash.js';
import {
  compareWorldSimulationKeys,
  worldCohortKey,
  worldRelationKey,
} from './keys.js';
import {
  createWorldSimulationRejection,
  type WorldSimulationRejection,
} from './rejections.js';
import {
  WorldSimulationStateV1Schema,
  buildWorldSimulationStateIndex,
  validateWorldSimulationState,
  type WorldSimulationLedgerBalanceV1,
  type WorldSimulationScheduleV1,
  type WorldSimulationStateDeltasV1,
  type WorldSimulationStateV1,
} from './state.js';
import {
  WORLD_SIMULATION_BUDGETS_V1,
  validateParsedWorldSimulationProgram,
  type WorldSimulationBudgetsV1,
} from './validate.js';
import { firstZodIssueMessage } from './zod.js';

function refineMovementEndpoints(
  from: WorldResourceLedgerAccountRef,
  to: WorldResourceLedgerAccountRef,
  ctx: z.RefinementCtx,
): void {
  if (sameWorldResourceLedgerAccount(from, to)) {
    ctx.addIssue({
      code: 'custom',
      message: 'A ledger movement requires distinct accounts',
      path: ['to', 'account'],
    });
  }
  if (from.account.kind === 'burn') {
    ctx.addIssue({
      code: 'custom',
      message: 'A burn account cannot source a ledger movement',
      path: ['from', 'account', 'kind'],
    });
  }
  if (to.account.kind === 'mint') {
    ctx.addIssue({
      code: 'custom',
      message: 'A mint account cannot receive a ledger movement',
      path: ['to', 'account', 'kind'],
    });
  }
  if (from.account.kind === 'mint' && to.account.kind === 'burn') {
    ctx.addIssue({
      code: 'custom',
      message: 'A ledger movement cannot mint directly into burn',
      path: ['to', 'account', 'kind'],
    });
  }
}

export const WORLD_SIMULATION_GROWTH_LEDGER_REASON = 'growth' as const;

const WorldSimulationTransferMovementV1Schema = z
  .strictObject({
    version: z.literal(1),
    kind: z.literal('transfer'),
    from: WorldResourceLedgerAccountRefSchema,
    to: WorldResourceLedgerAccountRefSchema,
    amount: WorldMutationAmountSchema,
    reason: z.enum(WORLD_STOCK_TRANSFER_REASONS),
  })
  .superRefine((movement, ctx) => {
    if (movement.from.resourceId !== movement.to.resourceId) {
      ctx.addIssue({
        code: 'custom',
        message: 'A ledger movement must preserve the resource kind',
        path: ['to', 'resourceId'],
      });
    }
    refineMovementEndpoints(movement.from, movement.to, ctx);
  });

const WorldSimulationGrowthMovementV1Schema = z
  .strictObject({
    version: z.literal(1),
    kind: z.literal('growth'),
    from: WorldResourceLedgerAccountRefSchema,
    to: WorldResourceLedgerAccountRefSchema,
    amount: WorldMutationAmountSchema,
    reason: z.literal(WORLD_SIMULATION_GROWTH_LEDGER_REASON),
  })
  .superRefine((movement, ctx) => {
    if (movement.from.resourceId !== movement.to.resourceId) {
      ctx.addIssue({
        code: 'custom',
        message: 'A ledger movement must preserve the resource kind',
        path: ['to', 'resourceId'],
      });
    }
    refineMovementEndpoints(movement.from, movement.to, ctx);
    if (movement.from.account.kind !== 'mint') {
      ctx.addIssue({
        code: 'custom',
        message: 'Growth must originate from the mint account',
        path: ['from', 'account', 'kind'],
      });
    }
    if (movement.to.account.kind !== 'location') {
      ctx.addIssue({
        code: 'custom',
        message: 'Growth must land in a location stock',
        path: ['to', 'account', 'kind'],
      });
    }
  });

export const WorldSimulationLedgerMovementV1Schema = z.discriminatedUnion(
  'kind',
  [
    WorldSimulationTransferMovementV1Schema,
    WorldSimulationGrowthMovementV1Schema,
  ],
);

export const WorldSimulationCacheClaimV1Schema = z.strictObject({
  version: z.literal(1),
  cacheId: WorldStableIdSchema,
  location: WorldLocationRefSchema,
  claimant: WorldActorRefSchema,
  items: z.array(WorldCacheItemSchema).min(1),
});

export type WorldSimulationLedgerMovementV1 = z.infer<
  typeof WorldSimulationLedgerMovementV1Schema
>;
export type WorldSimulationCacheClaimV1 = z.infer<
  typeof WorldSimulationCacheClaimV1Schema
>;

/**
 * A host-journaled deterministic source. First-slice rules make no draws; the
 * result reports zero draws so replay never depends on hidden randomness.
 */
export type WorldSimulationRandomSource = {
  nextUint32: () => number;
};

/**
 * Executes an already-adjudicated program. The caller must pass the verdict's
 * adjudicated program and its host-computed hash; this reducer re-verifies that
 * hash and never accepts an original program.
 */
export type WorldSimulationApplyInput = {
  worldId: WorldWorldId;
  actor: WorldActorRef;
  program: unknown;
  programHash: WorldProgramHash;
  hasher: WorldProgramHasher;
  expectedWorldRevision: WorldRevision;
  tick: WorldTick;
  state: unknown;
  catalog: unknown;
  randomness: WorldSimulationRandomSource;
  budgets?: WorldSimulationBudgetsV1;
};

export type WorldSimulationPlanV1 = {
  version: 1;
  ok: true;
  worldId: WorldWorldId;
  fromWorldRevision: WorldRevision;
  toWorldRevision: WorldRevision;
  tick: WorldTick;
  programHash: WorldProgramHash;
  facts: WorldFactV1[];
  ledger: WorldSimulationLedgerMovementV1[];
  stateDeltas: WorldSimulationStateDeltasV1;
  cacheClaims: WorldSimulationCacheClaimV1[];
  randomDraws: number;
};

export type WorldSimulationResultV1 =
  WorldSimulationPlanV1 | WorldSimulationRejection;

type WorkingState = {
  stocks: Map<string, WorldLocationStockV1>;
  cohorts: Map<string, WorldPopulationCohortV1>;
  caches: Map<string, WorldCacheV1>;
  npcStates: Map<string, WorldNpcStateV1>;
  relations: Map<string, WorldNpcPlayerRelationV1>;
  doctrines: WorldDoctrineRevisionV1[];
  doctrineIds: Set<string>;
  schedules: Map<string, WorldSimulationScheduleV1>;
  ledger: Map<string, WorldSimulationLedgerBalanceV1>;
  changedStocks: Set<string>;
  changedCohorts: Set<string>;
  changedCaches: Set<string>;
  createdCaches: Set<string>;
  changedNpcStates: Set<string>;
  changedRelations: Set<string>;
  createdRelations: Set<string>;
  changedLedger: Set<string>;
  newDoctrines: WorldDoctrineRevisionV1[];
  newSchedules: WorldSimulationScheduleV1[];
  facts: WorldFactV1[];
  movements: WorldSimulationLedgerMovementV1[];
  cacheClaims: WorldSimulationCacheClaimV1[];
};

type ApplyContext = {
  state: WorldSimulationStateV1;
  worldId: WorldWorldId;
  tick: WorldTick;
  toRevision: WorldRevision;
  catalogIndex: WorldSimulationCatalogIndex;
};

function rejection(
  code: Parameters<typeof createWorldSimulationRejection>[1],
  message: string,
  context: { opIndex: number; op: WorldMutationProgramV1['ops'][number]['op'] },
): WorldSimulationRejection {
  return createWorldSimulationRejection('apply', code, message, context);
}

function activeNpcState(
  npc: WorldActorRef,
  working: WorkingState,
): WorldNpcStateV1 | WorldSimulationRejection {
  const npcState = working.npcStates.get(worldActorKey(npc));
  if (!npcState) {
    return createWorldSimulationRejection(
      'apply',
      'unknown_npc_state',
      `No world state exists for ${worldActorKey(npc)}`,
    );
  }
  if (npcState.status !== 'active') {
    return createWorldSimulationRejection(
      'apply',
      'npc_not_active',
      `${worldActorKey(npc)} is ${npcState.status}`,
    );
  }
  return npcState;
}

function findDoctrineHeadInWorking(
  working: WorkingState,
  npcKey: string,
  doctrineRef: string,
): WorldDoctrineRevisionV1 | undefined {
  for (
    let position = working.doctrines.length - 1;
    position >= 0;
    position -= 1
  ) {
    const revision = working.doctrines[position];
    if (!revision) continue;
    if (
      revision.doctrineRef === doctrineRef &&
      worldActorKey(revision.npc) === npcKey
    ) {
      return revision;
    }
  }
  return undefined;
}

function resourceFor(
  endpoint: WorldResourceLedgerAccountRef,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldResourceKindV1 | null {
  return catalogIndex.resourceById.get(endpoint.resourceId) ?? null;
}

function readEndpointAmount(
  endpoint: WorldResourceLedgerAccountRef,
  working: WorkingState,
): bigint | null {
  const account = endpoint.account;
  if (account.kind === 'location') {
    const stock = working.stocks.get(
      worldStockKey({
        location: account.location,
        resourceId: endpoint.resourceId,
      }),
    );
    return stock ? BigInt(stock.amount) : null;
  }
  if (
    account.kind === 'actor' ||
    account.kind === 'escrow' ||
    account.kind === 'external'
  ) {
    return BigInt(
      working.ledger.get(worldResourceLedgerAccountKey(endpoint))?.amount ??
        '0',
    );
  }
  return null;
}

function writeEndpointAmount(
  endpoint: WorldResourceLedgerAccountRef,
  amount: bigint,
  context: ApplyContext,
  working: WorkingState,
  opContext: {
    opIndex: number;
    op: WorldMutationProgramV1['ops'][number]['op'];
  },
): WorldSimulationRejection | null {
  const resource = resourceFor(endpoint, context.catalogIndex);
  if (!resource) {
    return rejection(
      'unknown_resource',
      `Unknown resource ${endpoint.resourceId}`,
      opContext,
    );
  }
  const account = endpoint.account;
  if (account.kind === 'burn' || account.kind === 'mint') {
    return null;
  }
  if (account.kind === 'location') {
    const key = worldStockKey({
      location: account.location,
      resourceId: endpoint.resourceId,
    });
    const stock = working.stocks.get(key);
    if (!stock) {
      return rejection(
        'unknown_stock',
        `No stock exists for ${account.location.kind}/${endpoint.resourceId}`,
        opContext,
      );
    }
    if (amount > BigInt(stock.capacity)) {
      return rejection(
        'capacity_exceeded',
        `Stock ${key} would exceed its capacity`,
        opContext,
      );
    }
    if (amount > BigInt(resource.maxAmount)) {
      return rejection(
        'capacity_exceeded',
        `Stock ${key} would exceed the resource maximum`,
        opContext,
      );
    }
    if (stock.revision >= Number.MAX_SAFE_INTEGER) {
      return rejection(
        'stock_revision_overflow',
        'Stock revision overflow',
        opContext,
      );
    }
    working.stocks.set(key, {
      ...stock,
      amount: formatWorldAmount(amount),
    });
    working.changedStocks.add(key);
    return null;
  }

  if (amount > BigInt(resource.maxAmount)) {
    return rejection(
      'capacity_exceeded',
      `Account ${worldResourceLedgerAccountKey(endpoint)} would exceed the resource maximum`,
      opContext,
    );
  }
  const key = worldResourceLedgerAccountKey(endpoint);
  working.ledger.set(key, {
    version: 1,
    endpoint,
    amount: formatWorldAmount(amount),
  });
  working.changedLedger.add(key);
  return null;
}

function applyTransfer(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'stock.transfer' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const resource = resourceFor(op.from, context.catalogIndex);
  if (!resource) {
    return rejection(
      'unknown_resource',
      `Unknown resource ${op.from.resourceId}`,
      opContext,
    );
  }
  const sourceAmount = readEndpointAmount(op.from, working);
  if (sourceAmount === null) {
    return op.from.account.kind === 'location'
      ? rejection('unknown_stock', 'The source stock does not exist', opContext)
      : rejection(
          'unknown_ledger_account',
          'The source ledger account does not exist',
          opContext,
        );
  }
  const amount = BigInt(op.amount);
  if (sourceAmount < amount) {
    return op.from.account.kind === 'location'
      ? rejection(
          'insufficient_stock',
          `Stock ${worldStockKey({
            location: op.from.account.location,
            resourceId: op.from.resourceId,
          })} holds less than ${op.amount}`,
          opContext,
        )
      : rejection(
          'insufficient_balance',
          `Account ${worldResourceLedgerAccountKey(op.from)} holds less than ${op.amount}`,
          opContext,
        );
  }

  const destinationAmount = readEndpointAmount(op.to, working);
  if (destinationAmount === null && op.to.account.kind === 'location') {
    return rejection(
      'unknown_stock',
      'The destination stock does not exist',
      opContext,
    );
  }

  const debit = writeEndpointAmount(
    op.from,
    sourceAmount - amount,
    context,
    working,
    opContext,
  );
  if (debit) return debit;
  const credit = writeEndpointAmount(
    op.to,
    (destinationAmount ?? 0n) + amount,
    context,
    working,
    opContext,
  );
  if (credit) return credit;

  working.facts.push({
    kind: 'stock.transferred',
    from: op.from,
    to: op.to,
    amount: op.amount,
    reason: op.reason,
  });
  working.movements.push({
    version: 1,
    kind: 'transfer',
    from: op.from,
    to: op.to,
    amount: op.amount,
    reason: op.reason,
  });
  return null;
}

function applyGrowth(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'stock.grow' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const key = worldStockKey(op.stock);
  const stock = working.stocks.get(key);
  if (!stock) {
    return rejection(
      'unknown_stock',
      'The growth stock does not exist',
      opContext,
    );
  }
  const settledThisTick = working.facts.some(
    (fact) =>
      fact.kind === 'stock.settled' && worldStockKey(fact.stock) === key,
  );
  if (settledThisTick) {
    return rejection(
      'duplicate_identifier',
      `Stock ${key} settled at tick ${context.tick} and cannot grow again`,
      opContext,
    );
  }
  const remaining = BigInt(stock.capacity) - BigInt(stock.amount);
  if (BigInt(op.amount) > remaining) {
    return rejection(
      'capacity_exceeded',
      `Growth would exceed the capacity of ${key}`,
      opContext,
    );
  }
  if (stock.revision >= Number.MAX_SAFE_INTEGER) {
    return rejection(
      'stock_revision_overflow',
      'Stock revision overflow',
      opContext,
    );
  }
  const amountAfter = BigInt(stock.amount) + BigInt(op.amount);
  working.stocks.set(key, {
    ...stock,
    amount: formatWorldAmount(amountAfter),
    lastSettledTick: context.tick,
  });
  working.changedStocks.add(key);
  working.facts.push({
    kind: 'stock.grown',
    stock: op.stock,
    amount: op.amount,
    amountAfter: formatWorldAmount(amountAfter),
  });
  working.movements.push({
    version: 1,
    kind: 'growth',
    from: { resourceId: op.stock.resourceId, account: { kind: 'mint' } },
    to: {
      resourceId: op.stock.resourceId,
      account: { kind: 'location', location: op.stock.location },
    },
    amount: op.amount,
    reason: WORLD_SIMULATION_GROWTH_LEDGER_REASON,
  });
  return null;
}

/**
 * Advances a full stock's settlement cursor without touching its amount or the
 * ledger. The stock cursor already equals the current tick after a stock.grown
 * or stock.settled fact, so an equal cursor plus a same-program stock fact both
 * prove this world day is settled; a second settlement is rejected instead of
 * double-counting it.
 */
function applyStockSettle(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'stock.settle' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const key = worldStockKey(op.stock);
  const stock = working.stocks.get(key);
  if (!stock) {
    return rejection(
      'unknown_stock',
      'The settle stock does not exist',
      opContext,
    );
  }
  if (stock.revision !== op.expectedRevision) {
    return rejection(
      'stale_stock_revision',
      `Stock ${key} is at revision ${stock.revision}`,
      opContext,
    );
  }
  if (BigInt(stock.amount) !== BigInt(stock.capacity)) {
    return rejection(
      'capacity_not_full',
      `Stock ${key} holds ${stock.amount}/${stock.capacity} and cannot settle`,
      opContext,
    );
  }
  if (context.tick < stock.lastSettledTick) {
    return rejection(
      'tick_regression',
      `Settle tick ${context.tick} precedes lastSettledTick ${stock.lastSettledTick} for ${key}`,
      opContext,
    );
  }
  const alreadySettled =
    context.tick === stock.lastSettledTick ||
    working.facts.some(
      (fact) =>
        (fact.kind === 'stock.grown' || fact.kind === 'stock.settled') &&
        worldStockKey(fact.stock) === key,
    );
  if (alreadySettled) {
    return rejection(
      'duplicate_identifier',
      `Stock ${key} already settled at tick ${context.tick}`,
      opContext,
    );
  }
  if (stock.revision >= Number.MAX_SAFE_INTEGER) {
    return rejection(
      'stock_revision_overflow',
      'Stock revision overflow',
      opContext,
    );
  }
  working.stocks.set(key, { ...stock, lastSettledTick: context.tick });
  working.changedStocks.add(key);
  working.facts.push({
    kind: 'stock.settled',
    stock: op.stock,
    fromTick: stock.lastSettledTick,
    toTick: context.tick,
  });
  return null;
}

function applyPopulation(
  op: Extract<
    WorldMutationProgramV1['ops'][number],
    { op: 'population.transition' }
  >,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const key = worldCohortKey(op.cohort);
  const cohort = working.cohorts.get(key);
  if (!cohort) {
    return rejection(
      'unknown_cohort',
      'The population cohort does not exist',
      opContext,
    );
  }
  const resource = context.catalogIndex.resourceById.get(cohort.resourceId);
  if (!resource) {
    return rejection(
      'unknown_resource',
      `Cohort ${op.cohort.cohortId} uses an unknown resource`,
      opContext,
    );
  }
  if (resource.transferable || resource.accounting === 'conserved') {
    return rejection(
      'resource_not_transferable',
      'Population cohorts cannot use transferable or conserved resources',
      opContext,
    );
  }
  if (cohort.revision !== op.expectedRevision) {
    return rejection(
      'stale_population_revision',
      `Cohort ${op.cohort.cohortId} is at revision ${cohort.revision}`,
      opContext,
    );
  }
  const size = BigInt(cohort.size);
  const births = BigInt(op.births);
  const deaths = BigInt(op.deaths);
  const arrivals = BigInt(op.arrivals);
  const departures = BigInt(op.departures);
  if (deaths + departures > size) {
    return rejection(
      'population_insufficient',
      `Cohort ${op.cohort.cohortId} cannot lose more people than it holds`,
      opContext,
    );
  }
  const after = size + births + arrivals - deaths - departures;
  if (after > BigInt(cohort.capacity)) {
    return rejection(
      'population_capacity_exceeded',
      `Cohort ${op.cohort.cohortId} would exceed its capacity`,
      opContext,
    );
  }
  if (cohort.revision >= Number.MAX_SAFE_INTEGER) {
    return rejection(
      'revision_overflow',
      'Cohort revision overflow',
      opContext,
    );
  }
  working.cohorts.set(key, {
    ...cohort,
    size: formatWorldAmount(after),
  });
  working.changedCohorts.add(key);
  working.facts.push({
    kind: 'population.transitioned',
    cohort: op.cohort,
    births: op.births,
    deaths: op.deaths,
    arrivals: op.arrivals,
    departures: op.departures,
    sizeAfter: formatWorldAmount(after),
  });
  return null;
}

function applyCacheCreate(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'cache.create' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  if (working.caches.has(op.cacheId)) {
    return rejection(
      'cache_already_exists',
      `Cache ${op.cacheId} already exists`,
      opContext,
    );
  }
  const cache: WorldCacheV1 = {
    version: 1,
    worldId: context.worldId,
    cacheId: op.cacheId,
    location: op.location,
    sourceActor: op.sourceActor,
    items: op.items,
    status: 'available',
    revision: 0,
  };
  working.caches.set(op.cacheId, cache);
  working.changedCaches.add(op.cacheId);
  working.createdCaches.add(op.cacheId);
  working.facts.push({
    kind: 'cache.created',
    cacheId: op.cacheId,
    location: op.location,
  });
  return null;
}

function applyNpcMove(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'npc.move' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const key = worldActorKey(op.npc);
  const npcState = working.npcStates.get(key);
  if (!npcState) {
    return rejection(
      'unknown_npc_state',
      `No world state exists for ${key}`,
      opContext,
    );
  }
  if (npcState.status !== 'active') {
    return rejection(
      'npc_not_active',
      `${key} is ${npcState.status}`,
      opContext,
    );
  }
  if (npcState.revision !== op.expectedRevision) {
    return rejection(
      'stale_npc_revision',
      `NPC ${key} is at revision ${npcState.revision}`,
      opContext,
    );
  }
  if (
    worldLocationKey(npcState.location) !== worldLocationKey(op.fromLocation)
  ) {
    return rejection(
      'npc_location_mismatch',
      `NPC ${key} is not at the move origin`,
      opContext,
    );
  }
  if (npcState.revision >= Number.MAX_SAFE_INTEGER) {
    return rejection('revision_overflow', 'NPC revision overflow', opContext);
  }
  working.npcStates.set(key, { ...npcState, location: op.toLocation });
  working.changedNpcStates.add(key);
  working.facts.push({
    kind: 'npc.moved',
    npc: op.npc,
    fromLocation: op.fromLocation,
    toLocation: op.toLocation,
    reason: op.reason,
    evidenceRefs: op.evidenceRefs,
  });
  return null;
}

function applyNpcTerminal(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'npc.terminal' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const key = worldActorKey(op.npc);
  const npcState = working.npcStates.get(key);
  if (!npcState) {
    return rejection(
      'unknown_npc_state',
      `No world state exists for ${key}`,
      opContext,
    );
  }
  if (npcState.status !== op.fromStatus) {
    return rejection(
      'npc_not_active',
      `${key} is ${npcState.status}`,
      opContext,
    );
  }
  if (npcState.revision !== op.expectedRevision) {
    return rejection(
      'stale_npc_revision',
      `NPC ${key} is at revision ${npcState.revision}`,
      opContext,
    );
  }
  if (worldLocationKey(npcState.location) !== worldLocationKey(op.location)) {
    return rejection(
      'npc_location_mismatch',
      `NPC ${key} is not at the terminal location`,
      opContext,
    );
  }
  if (npcState.revision >= Number.MAX_SAFE_INTEGER) {
    return rejection('revision_overflow', 'NPC revision overflow', opContext);
  }
  working.npcStates.set(key, {
    ...npcState,
    status: op.toStatus,
    location: op.location,
  });
  working.changedNpcStates.add(key);
  working.facts.push({
    kind: 'npc.terminated',
    npc: op.npc,
    fromStatus: op.fromStatus,
    toStatus: op.toStatus,
    location: op.location,
    cause: op.cause,
    evidenceRefs: op.evidenceRefs,
  });
  return null;
}

function applyCacheDecay(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'cache.decay' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const cache = working.caches.get(op.cacheId);
  if (!cache || cache.status !== 'available') {
    return rejection(
      'cache_unavailable',
      `Cache ${op.cacheId} is not available`,
      opContext,
    );
  }
  if (
    context.catalogIndex.silentLocationKeys.has(
      worldLocationKey(cache.location),
    )
  ) {
    return rejection(
      'silent_location',
      'A cache cannot decay inside a silent story location',
      opContext,
    );
  }
  if (cache.revision !== op.expectedRevision) {
    return rejection(
      'stale_cache_revision',
      `Cache ${op.cacheId} is at revision ${cache.revision}`,
      opContext,
    );
  }
  if (cache.revision >= Number.MAX_SAFE_INTEGER) {
    return rejection('revision_overflow', 'Cache revision overflow', opContext);
  }
  working.caches.set(op.cacheId, {
    ...cache,
    status: 'decayed',
  });
  working.changedCaches.add(op.cacheId);
  working.facts.push({
    kind: 'cache.decayed',
    cacheId: op.cacheId,
    location: cache.location,
    items: cache.items,
    reason: op.reason,
  });
  return null;
}

function applyCacheClaim(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'cache.claim' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const cache = working.caches.get(op.cacheId);
  if (!cache) {
    return rejection(
      'cache_unavailable',
      `Cache ${op.cacheId} does not exist`,
      opContext,
    );
  }
  if (cache.status !== 'available') {
    return rejection(
      'cache_unavailable',
      `Cache ${op.cacheId} is ${cache.status}`,
      opContext,
    );
  }
  if (
    context.catalogIndex.silentLocationKeys.has(
      worldLocationKey(cache.location),
    )
  ) {
    return rejection(
      'silent_location',
      'A cache cannot be claimed inside a silent story location',
      opContext,
    );
  }
  if (cache.revision !== op.expectedRevision) {
    return rejection(
      'stale_cache_revision',
      `Cache ${op.cacheId} is at revision ${cache.revision}`,
      opContext,
    );
  }
  if (op.claimant.kind === 'npc') {
    const npcState = working.npcStates.get(worldActorKey(op.claimant));
    if (!npcState) {
      return rejection(
        'unknown_npc_state',
        `No world state exists for ${worldActorKey(op.claimant)}`,
        opContext,
      );
    }
    if (npcState.status !== 'active') {
      return rejection(
        'npc_not_active',
        `${worldActorKey(op.claimant)} is ${npcState.status}`,
        opContext,
      );
    }
    if (
      worldLocationKey(npcState.location) !== worldLocationKey(cache.location)
    ) {
      return rejection(
        'claimant_not_present',
        'The NPC claimant is not at the cache location',
        opContext,
      );
    }
  }
  if (cache.revision >= Number.MAX_SAFE_INTEGER) {
    return rejection('revision_overflow', 'Cache revision overflow', opContext);
  }
  working.caches.set(op.cacheId, {
    ...cache,
    status: 'claimed',
    claimedBy: op.claimant,
  });
  working.changedCaches.add(op.cacheId);
  working.facts.push({
    kind: 'cache.claimed',
    cacheId: op.cacheId,
    claimant: op.claimant,
  });
  working.cacheClaims.push({
    version: 1,
    cacheId: op.cacheId,
    location: cache.location,
    claimant: op.claimant,
    items: cache.items,
  });
  return null;
}

function applyRelation(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'relation.upsert' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const npcState = activeNpcState(op.npc, working);
  if ('ok' in npcState) return npcState;
  const key = worldRelationKey(op.npc, op.player);
  const existing = working.relations.get(key);
  if (existing) {
    if (existing.revision !== op.expectedRevision) {
      return rejection(
        'stale_relation_revision',
        `Relation ${key} is at revision ${existing.revision}`,
        opContext,
      );
    }
  } else if (op.expectedRevision !== 0) {
    return rejection(
      'relation_revision_invalid',
      'A new relation must start from revision 0',
      opContext,
    );
  }
  if (existing && existing.revision >= Number.MAX_SAFE_INTEGER) {
    return rejection(
      'revision_overflow',
      'Relation revision overflow',
      opContext,
    );
  }
  const relation: WorldNpcPlayerRelationV1 = {
    version: 1,
    worldId: context.worldId,
    npc: op.npc,
    player: op.player,
    scores: op.scores,
    revision: existing ? existing.revision : 0,
    evidenceRefs: op.evidenceRefs,
  };
  working.relations.set(key, relation);
  working.changedRelations.add(key);
  if (!existing) {
    working.createdRelations.add(key);
  }
  working.facts.push({
    kind: 'relation.updated',
    npc: op.npc,
    player: op.player,
    revision: existing ? existing.revision + 1 : 1,
  });
  return null;
}

function applyDoctrine(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'doctrine.revise' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  const npcState = activeNpcState(op.npc, working);
  if ('ok' in npcState) return npcState;
  if (working.doctrineIds.has(op.revision.revisionId)) {
    return rejection(
      'doctrine_duplicate',
      `Doctrine revision ${op.revision.revisionId} already exists`,
      opContext,
    );
  }
  const head = findDoctrineHeadInWorking(
    working,
    worldActorKey(op.npc),
    op.revision.doctrineRef,
  );
  if (head) {
    if (op.revision.basedOnRevisionId !== head.revisionId) {
      return rejection(
        'doctrine_basis_invalid',
        `Doctrine ${op.revision.doctrineRef} must build on ${head.revisionId}`,
        opContext,
      );
    }
  } else if (op.revision.basedOnRevisionId !== undefined) {
    return rejection(
      'doctrine_basis_invalid',
      'A first doctrine revision cannot name a prior revision',
      opContext,
    );
  }
  const revision: WorldDoctrineRevisionV1 = {
    version: 1,
    worldId: context.worldId,
    npc: op.npc,
    revisionId: op.revision.revisionId,
    ...(op.revision.basedOnRevisionId === undefined
      ? {}
      : { basedOnRevisionId: op.revision.basedOnRevisionId }),
    doctrineRef: op.revision.doctrineRef,
    evidenceRefs: op.revision.evidenceRefs,
    summary: op.revision.summary,
    worldRevision: context.toRevision,
  };
  working.doctrines.push(revision);
  working.doctrineIds.add(revision.revisionId);
  working.newDoctrines.push(revision);
  working.facts.push({
    kind: 'doctrine.revised',
    npc: op.npc,
    revisionId: revision.revisionId,
  });
  return null;
}

function applySchedule(
  op: Extract<WorldMutationProgramV1['ops'][number], { op: 'schedule.create' }>,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  if (working.schedules.has(op.scheduleId)) {
    return rejection(
      'schedule_exists',
      `Schedule ${op.scheduleId} already exists`,
      opContext,
    );
  }
  if (op.dueTick < context.tick) {
    return rejection(
      'schedule_tick_invalid',
      'A schedule cannot be created in the past',
      opContext,
    );
  }
  const schedule: WorldSimulationScheduleV1 = {
    version: 1,
    worldId: context.worldId,
    scheduleId: op.scheduleId,
    dueTick: op.dueTick,
    actor: op.actor,
    intent: op.intent,
    createdRevision: context.toRevision,
  };
  working.schedules.set(op.scheduleId, schedule);
  working.newSchedules.push(schedule);
  working.facts.push({
    kind: 'schedule.created',
    scheduleId: op.scheduleId,
    dueTick: op.dueTick,
  });
  return null;
}

/**
 * A visible activity is a durable, auditable fact and nothing else: it must
 * not touch stocks, caches, populations, NPC state or the ledger.
 */
function applyActivityObserve(
  op: Extract<
    WorldMutationProgramV1['ops'][number],
    { op: 'activity.observe' }
  >,
  _opIndex: number,
  _context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  working.facts.push({
    kind: 'activity.observed',
    activityId: op.activityId,
    location: op.location,
    category: op.category,
    summary: op.summary,
    evidenceRefs: op.evidenceRefs,
  });
  return null;
}

function applyAssertions(
  op: Extract<
    WorldMutationProgramV1['ops'][number],
    {
      op:
        | 'assert.worldRevision'
        | 'assert.stockRevision'
        | 'assert.stockAtLeast'
        | 'assert.cacheAvailable';
    }
  >,
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  const opContext = { opIndex, op: op.op } as const;
  switch (op.op) {
    case 'assert.worldRevision':
      if (context.state.world.revision !== op.expectedRevision) {
        return rejection(
          'stale_world_revision',
          `World is at revision ${context.state.world.revision}`,
          opContext,
        );
      }
      return null;
    case 'assert.stockRevision': {
      const stock = working.stocks.get(worldStockKey(op.stock));
      if (!stock) {
        return rejection(
          'unknown_stock',
          'The asserted stock does not exist',
          opContext,
        );
      }
      if (stock.revision !== op.expectedRevision) {
        return rejection(
          'stale_stock_revision',
          `Stock ${worldStockKey(op.stock)} is at revision ${stock.revision}`,
          opContext,
        );
      }
      return null;
    }
    case 'assert.stockAtLeast': {
      const stock = working.stocks.get(worldStockKey(op.stock));
      if (!stock) {
        return rejection(
          'unknown_stock',
          'The asserted stock does not exist',
          opContext,
        );
      }
      if (compareWorldAmounts(stock.amount, op.amount) < 0) {
        return rejection(
          'stock_assertion_failed',
          `Stock ${worldStockKey(op.stock)} holds ${stock.amount}, below ${op.amount}`,
          opContext,
        );
      }
      return null;
    }
    case 'assert.cacheAvailable': {
      const cache = working.caches.get(op.cacheId);
      if (!cache || cache.status !== 'available') {
        return rejection(
          'cache_unavailable',
          `Cache ${op.cacheId} is not available`,
          opContext,
        );
      }
      if (cache.revision !== op.expectedRevision) {
        return rejection(
          'stale_cache_revision',
          `Cache ${op.cacheId} is at revision ${cache.revision}`,
          opContext,
        );
      }
      return null;
    }
  }
}

function applyOperation(
  op: WorldMutationProgramV1['ops'][number],
  opIndex: number,
  context: ApplyContext,
  working: WorkingState,
): WorldSimulationRejection | null {
  switch (op.op) {
    case 'assert.worldRevision':
    case 'assert.stockRevision':
    case 'assert.stockAtLeast':
    case 'assert.cacheAvailable':
      return applyAssertions(op, opIndex, context, working);
    case 'stock.grow':
      return applyGrowth(op, opIndex, context, working);
    case 'stock.settle':
      return applyStockSettle(op, opIndex, context, working);
    case 'stock.transfer':
      return applyTransfer(op, opIndex, context, working);
    case 'population.transition':
      return applyPopulation(op, opIndex, context, working);
    case 'cache.create':
      return applyCacheCreate(op, opIndex, context, working);
    case 'cache.claim':
      return applyCacheClaim(op, opIndex, context, working);
    case 'cache.decay':
      return applyCacheDecay(op, opIndex, context, working);
    case 'npc.move':
      return applyNpcMove(op, opIndex, context, working);
    case 'npc.terminal':
      return applyNpcTerminal(op, opIndex, context, working);
    case 'relation.upsert':
      return applyRelation(op, opIndex, context, working);
    case 'doctrine.revise':
      return applyDoctrine(op, opIndex, context, working);
    case 'schedule.create':
      return applySchedule(op, opIndex, context, working);
    case 'activity.observe':
      return applyActivityObserve(op, opIndex, context, working);
  }
}

function buildDeltas(
  world: WorldSimulationStateDeltasV1['world'],
  working: WorkingState,
): WorldSimulationStateDeltasV1 {
  const stocks = [...working.changedStocks]
    .map((key) => working.stocks.get(key))
    .filter((stock): stock is WorldLocationStockV1 => stock !== undefined)
    .map((stock) => ({ ...stock, revision: stock.revision + 1 }))
    .sort((left, right) =>
      compareWorldSimulationKeys(
        worldStockKey(left.stock),
        worldStockKey(right.stock),
      ),
    );
  const cohorts = [...working.changedCohorts]
    .map((key) => working.cohorts.get(key))
    .filter((cohort): cohort is WorldPopulationCohortV1 => cohort !== undefined)
    .map((cohort) => ({ ...cohort, revision: cohort.revision + 1 }))
    .sort((left, right) =>
      compareWorldSimulationKeys(
        worldCohortKey(left.cohort),
        worldCohortKey(right.cohort),
      ),
    );
  const caches = [...working.changedCaches]
    .map((key) => working.caches.get(key))
    .filter((cache): cache is WorldCacheV1 => cache !== undefined)
    .map((cache) => ({
      ...cache,
      revision: working.createdCaches.has(cache.cacheId)
        ? cache.status === 'available'
          ? 0
          : 1
        : cache.revision + 1,
    }))
    .sort((left, right) =>
      compareWorldSimulationKeys(left.cacheId, right.cacheId),
    );
  const npcStates = [...working.changedNpcStates]
    .map((key) => working.npcStates.get(key))
    .filter((npcState): npcState is WorldNpcStateV1 => npcState !== undefined)
    .map((npcState) => ({
      ...npcState,
      revision: npcState.revision + 1,
    }))
    .sort((left, right) =>
      compareWorldSimulationKeys(
        worldActorKey(left.npc),
        worldActorKey(right.npc),
      ),
    );
  const relations = [...working.changedRelations]
    .map((key) => working.relations.get(key))
    .filter(
      (relation): relation is WorldNpcPlayerRelationV1 =>
        relation !== undefined,
    )
    .map((relation) => ({
      ...relation,
      revision: working.createdRelations.has(
        worldRelationKey(relation.npc, relation.player),
      )
        ? 1
        : relation.revision + 1,
    }))
    .sort((left, right) =>
      compareWorldSimulationKeys(
        worldRelationKey(left.npc, left.player),
        worldRelationKey(right.npc, right.player),
      ),
    );
  const ledger = [...working.changedLedger]
    .map((key) => working.ledger.get(key))
    .filter(
      (balance): balance is WorldSimulationLedgerBalanceV1 =>
        balance !== undefined,
    )
    .sort((left, right) =>
      compareWorldSimulationKeys(
        worldResourceLedgerAccountKey(left.endpoint),
        worldResourceLedgerAccountKey(right.endpoint),
      ),
    );
  return {
    version: 1,
    world,
    stocks,
    cohorts,
    caches,
    npcStates,
    relations,
    doctrines: working.newDoctrines,
    schedules: working.newSchedules,
    ledger,
  };
}

export function applyWorldSimulationTransition(
  input: WorldSimulationApplyInput,
): WorldSimulationResultV1 {
  const catalog = parseWorldSimulationCatalog(input.catalog);
  if (!catalog.ok) {
    return createWorldSimulationRejection(
      'apply',
      'invalid_catalog',
      catalog.message,
    );
  }
  const program = WorldMutationProgramV1Schema.safeParse(input.program);
  if (!program.success) {
    return createWorldSimulationRejection(
      'apply',
      'invalid_program',
      firstZodIssueMessage(program.error),
    );
  }
  const state = WorldSimulationStateV1Schema.safeParse(input.state);
  if (!state.success) {
    return createWorldSimulationRejection(
      'apply',
      'invalid_state',
      firstZodIssueMessage(state.error),
    );
  }
  if (
    input.worldId !== catalog.catalog.worldId ||
    input.worldId !== state.data.world.worldId
  ) {
    return createWorldSimulationRejection(
      'apply',
      'world_mismatch',
      'The input world id does not match the catalog and state',
    );
  }
  if (
    !WorldRevisionSchema.safeParse(input.expectedWorldRevision).success ||
    !WorldTickSchema.safeParse(input.tick).success
  ) {
    return createWorldSimulationRejection(
      'apply',
      'invalid_validation_input',
      'Expected a valid base revision and tick',
    );
  }
  if (state.data.world.revision !== input.expectedWorldRevision) {
    return createWorldSimulationRejection(
      'apply',
      'stale_world_revision',
      `World is at revision ${state.data.world.revision}, expected ${input.expectedWorldRevision}`,
    );
  }
  if (input.tick < state.data.world.tick) {
    return createWorldSimulationRejection(
      'apply',
      'tick_regression',
      'The transition tick is behind the world clock',
    );
  }
  if (state.data.world.revision >= Number.MAX_SAFE_INTEGER) {
    return createWorldSimulationRejection(
      'apply',
      'world_revision_overflow',
      'The world revision cannot advance further',
    );
  }
  if (!input.randomness || typeof input.randomness.nextUint32 !== 'function') {
    return createWorldSimulationRejection(
      'apply',
      'invalid_validation_input',
      'A deterministic random source is required',
    );
  }
  const budgets = input.budgets ?? WORLD_SIMULATION_BUDGETS_V1;
  const stateCheck = validateWorldSimulationState(state.data, catalog.index);
  if (stateCheck) return stateCheck;
  const validation = validateParsedWorldSimulationProgram({
    worldId: input.worldId,
    actor: input.actor,
    program: program.data,
    catalog: catalog.catalog,
    catalogIndex: catalog.index,
    programHash: input.programHash,
    hasher: input.hasher,
    budgets,
  });
  if (!validation.ok) return validation.rejection;

  const stateIndex = buildWorldSimulationStateIndex(state.data);
  const working: WorkingState = {
    stocks: new Map(stateIndex.stocks),
    cohorts: new Map(stateIndex.cohorts),
    caches: new Map(stateIndex.caches),
    npcStates: new Map(stateIndex.npcStates),
    relations: new Map(stateIndex.relations),
    doctrines: [...stateIndex.doctrines],
    doctrineIds: new Set(stateIndex.doctrineIds),
    schedules: new Map(stateIndex.schedules),
    ledger: new Map(stateIndex.ledger),
    changedStocks: new Set(),
    changedCohorts: new Set(),
    changedCaches: new Set(),
    createdCaches: new Set(),
    changedNpcStates: new Set(),
    changedRelations: new Set(),
    createdRelations: new Set(),
    changedLedger: new Set(),
    newDoctrines: [],
    newSchedules: [],
    facts: [],
    movements: [],
    cacheClaims: [],
  };
  const toRevision = input.expectedWorldRevision + 1;
  const context: ApplyContext = {
    state: state.data,
    worldId: input.worldId,
    tick: input.tick,
    toRevision,
    catalogIndex: catalog.index,
  };

  for (const [index, op] of program.data.ops.entries()) {
    const failure = applyOperation(op, index, context, working);
    if (failure) return failure;
  }

  const world = {
    ...state.data.world,
    revision: toRevision,
    tick: input.tick,
  };
  return {
    version: 1,
    ok: true,
    worldId: input.worldId,
    fromWorldRevision: input.expectedWorldRevision,
    toWorldRevision: toRevision,
    tick: input.tick,
    programHash: input.programHash,
    facts: working.facts,
    ledger: working.movements,
    stateDeltas: buildDeltas(world, working),
    cacheClaims: working.cacheClaims,
    randomDraws: 0,
  };
}
