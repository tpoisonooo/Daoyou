import { describe, expect, it } from 'vitest';

import {
  WorldSimulationLedgerMovementV1Schema,
  applyWorldSimulationTransition,
  type WorldSimulationPlanV1,
  type WorldSimulationResultV1,
} from './apply.js';
import { WorldGrowthRuleV1Schema } from './catalog.js';
import { settleWorldStockGrowth } from './growth.js';
import { verifyWorldTransitionVerdict } from './hash.js';
import type { WorldSimulationRejectionCode } from './rejections.js';
import { applyWorldSimulationDeltas, worldResourceTotal } from './state.js';
import {
  HERB,
  SAND,
  TEST_WORLD_ID,
  actors,
  cacheId,
  deepFreeze,
  evidence,
  ferry,
  foothill,
  herbItem,
  herbResource,
  knifeItem,
  makeCatalog,
  makeProgram,
  makeState,
  makeStoryProtection,
  parseState,
  programHash,
  runTransition,
  tallyItem,
  testHasher,
  town,
} from './test-helpers.js';

const changqiHerb = {
  resourceId: HERB,
  account: { kind: 'actor', actor: actors.changqi },
} as const;
const foothillHerbAccount = {
  resourceId: HERB,
  account: { kind: 'location', location: foothill },
} as const;
const ferryHerbAccount = {
  resourceId: HERB,
  account: { kind: 'location', location: ferry },
} as const;
const townHerbAccount = {
  resourceId: HERB,
  account: { kind: 'location', location: town },
} as const;
const wanqiaoHerb = {
  resourceId: HERB,
  account: { kind: 'actor', actor: actors.wanqiao },
} as const;

const changqiItems = [
  { itemId: herbItem, quantity: '3' },
  { itemId: tallyItem, quantity: '1' },
  { itemId: knifeItem, quantity: '1' },
];

function growthOp(amount: string) {
  return {
    op: 'stock.grow',
    stock: { location: foothill, resourceId: HERB },
    growthRuleId: 'growth.baijie-root.spring.foothill',
    amount,
  };
}

function transferOp(
  from: unknown,
  to: unknown,
  amount = '1',
  reason = 'harvest',
) {
  return { op: 'stock.transfer', from, to, amount, reason };
}

function cacheCreateOp(overrides: Record<string, unknown> = {}) {
  return {
    op: 'cache.create',
    cacheId,
    location: foothill,
    sourceActor: actors.changqi,
    items: changqiItems,
    ...overrides,
  };
}

function cacheClaimOp(overrides: Record<string, unknown> = {}) {
  return {
    op: 'cache.claim',
    cacheId,
    expectedRevision: 0,
    claimant: actors.player,
    ...overrides,
  };
}

function cacheDecayOp(overrides: Record<string, unknown> = {}) {
  return {
    op: 'cache.decay',
    cacheId,
    expectedRevision: 0,
    reason: 'unclaimed-timeout',
    ...overrides,
  };
}

function npcMoveOp(overrides: Record<string, unknown> = {}) {
  return {
    op: 'npc.move',
    npc: actors.changqi,
    expectedRevision: 1,
    fromLocation: foothill,
    toLocation: ferry,
    reason: 'patrol-route',
    evidenceRefs: [evidence.changqiDebt],
    ...overrides,
  };
}

function npcTerminalOp(overrides: Record<string, unknown> = {}) {
  return {
    op: 'npc.terminal',
    npc: actors.changqi,
    expectedRevision: 1,
    fromStatus: 'active',
    toStatus: 'dead',
    location: foothill,
    cause: 'patrol-disturbance-slope-fall',
    evidenceRefs: [evidence.changqiDebt],
    ...overrides,
  };
}

function populationOp(overrides: Record<string, unknown> = {}) {
  return {
    op: 'population.transition',
    cohort: {
      cohortId: 'baishui-town.residents',
      actor: actors.populace,
      location: town,
    },
    expectedRevision: 4,
    births: '0',
    deaths: '0',
    arrivals: '0',
    departures: '0',
    ...overrides,
  };
}

function settleOp(overrides: Record<string, unknown> = {}) {
  return {
    op: 'stock.settle',
    stock: { location: ferry, resourceId: HERB },
    expectedRevision: 3,
    ...overrides,
  };
}

function activityObserveOp(overrides: Record<string, unknown> = {}) {
  return {
    op: 'activity.observe',
    activityId: 'activity.huangfeng.patrol-foothill-slope',
    location: foothill,
    category: 'patrol',
    summary: '巡山沿柳坡与石阶走动，看见采药人先驱离再查货。',
    evidenceRefs: [evidence.wanqiaoPatrol],
    ...overrides,
  };
}

type FixtureStock = {
  stock: {
    resourceId: string;
    location: { kind: string; placeId?: string };
  };
  amount: string;
  [key: string]: unknown;
};

/** makeState with the ferry herb stock filled to its 150 capacity. */
function fullFerryState(): Record<string, unknown> {
  const state = makeState();
  const stocks = state.stocks as FixtureStock[];
  return {
    ...state,
    stocks: stocks.map((stock) =>
      stock.stock.location.placeId === ferry.placeId
        ? { ...stock, amount: '150' }
        : stock,
    ),
  };
}

const ferrySpringRule = WorldGrowthRuleV1Schema.parse({
  version: 1,
  growthRuleId: 'growth.baijie-root.spring.ferry',
  resourceId: HERB,
  location: ferry,
  amountPerWorldDay: '10',
  maxAmountPerApplication: '60',
});

function findFerryStock(
  stocks: ReadonlyArray<{
    stock: { location: { kind: string; placeId?: string } };
  }>,
) {
  return stocks.find(
    (stock) =>
      stock.stock.location.kind === 'area' &&
      stock.stock.location.placeId === ferry.placeId,
  );
}

const fullProgram = makeProgram([
  { op: 'assert.worldRevision', expectedRevision: 7 },
  {
    op: 'assert.stockRevision',
    stock: { location: foothill, resourceId: HERB },
    expectedRevision: 2,
  },
  growthOp('2'),
  transferOp(foothillHerbAccount, changqiHerb, '3'),
  cacheCreateOp(),
  populationOp({ births: '1', deaths: '1', arrivals: '2' }),
  cacheClaimOp(),
  {
    op: 'relation.upsert',
    npc: actors.ahe,
    player: actors.player,
    expectedRevision: 0,
    scores: { familiarity: 10, trust: 5, debt: 0, fear: 0 },
    evidenceRefs: [evidence.storyBeatMineBaishui],
  },
  {
    op: 'doctrine.revise',
    npc: actors.ahe,
    revision: {
      revisionId: 'doctrine.ahe.v2',
      basedOnRevisionId: 'doctrine.ahe.v1',
      doctrineRef: 'doctrine.ahe',
      evidenceRefs: [evidence.aheDeath],
      summary: '柳坡出了事，夜渡先不接。',
    },
  },
  {
    op: 'schedule.create',
    scheduleId: 'schedule.find-changqi',
    dueTick: 120,
    actor: actors.wanqiao,
    intent: {
      summary: '派人沿柳坡找人。',
      rationale: '常七没有按时送药。',
      knowledgeRefs: [evidence.wanqiaoPatrol],
    },
  },
  activityObserveOp(),
]);

function expectOk(result: WorldSimulationResultV1): WorldSimulationPlanV1 {
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result;
}

function expectFailure(
  result: WorldSimulationResultV1,
  code: WorldSimulationRejectionCode,
): void {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('Expected the reducer to reject');
  expect(result.code).toBe(code);
}

describe('pure world transition reducer', () => {
  it('applies a complete first-slice program without mutating its inputs', () => {
    const state = makeState();
    const catalog = makeCatalog();
    const snapshot = structuredClone(state);
    const catalogSnapshot = structuredClone(catalog);
    const before = parseState(state);
    const result = expectOk(
      runTransition({
        actor: actors.world,
        program: fullProgram,
        state,
        catalog,
      }),
    );

    expect(result.fromWorldRevision).toBe(7);
    expect(result.toWorldRevision).toBe(8);
    expect(result.tick).toBe(101);
    expect(result.randomDraws).toBe(0);
    expect(result.facts.map((fact) => fact.kind)).toEqual([
      'stock.grown',
      'stock.transferred',
      'cache.created',
      'population.transitioned',
      'cache.claimed',
      'relation.updated',
      'doctrine.revised',
      'schedule.created',
      'activity.observed',
    ]);
    expect(result.ledger.map((movement) => movement.kind)).toEqual([
      'growth',
      'transfer',
    ]);

    const foothillStock = result.stateDeltas.stocks.find(
      (stock) =>
        stock.stock.resourceId === HERB &&
        stock.stock.location.kind === 'area' &&
        stock.stock.location.placeId === 'foothill-pavilion',
    );
    expect(foothillStock?.amount).toBe('17');
    expect(foothillStock?.revision).toBe(3);
    expect(foothillStock?.lastSettledTick).toBe(101);
    expect(result.ledger[0]).toMatchObject({
      kind: 'growth',
      reason: 'growth',
    });
    expect(result.ledger[1]).toMatchObject({
      kind: 'transfer',
      reason: 'harvest',
    });

    expect(result.stateDeltas.ledger).toHaveLength(1);
    expect(result.stateDeltas.ledger[0]?.endpoint.account).toEqual({
      kind: 'actor',
      actor: actors.changqi,
    });
    expect(result.stateDeltas.ledger[0]?.amount).toBe('3');

    expect(result.stateDeltas.cohorts[0]?.size).toBe('222');
    expect(result.stateDeltas.cohorts[0]?.revision).toBe(5);

    expect(result.stateDeltas.caches).toHaveLength(1);
    expect(result.stateDeltas.caches[0]?.status).toBe('claimed');
    expect(result.stateDeltas.caches[0]?.claimedBy).toEqual(actors.player);
    expect(result.stateDeltas.caches[0]?.revision).toBe(1);

    expect(result.stateDeltas.relations[0]?.revision).toBe(1);
    expect(result.stateDeltas.doctrines[0]?.revisionId).toBe('doctrine.ahe.v2');
    expect(result.stateDeltas.doctrines[0]?.worldRevision).toBe(8);
    expect(result.stateDeltas.schedules[0]?.dueTick).toBe(120);
    expect(result.stateDeltas.schedules[0]?.createdRevision).toBe(8);

    expect(result.cacheClaims).toEqual([
      {
        version: 1,
        cacheId,
        location: foothill,
        claimant: actors.player,
        items: changqiItems,
      },
    ]);

    expect(state).toEqual(snapshot);
    expect(catalog).toEqual(catalogSnapshot);

    const after = applyWorldSimulationDeltas(before, result.stateDeltas);
    expect(after.world.revision).toBe(8);
    expect(after.world.tick).toBe(101);
    expect(worldResourceTotal(before, HERB)).toBe(123n);
    expect(worldResourceTotal(after, HERB)).toBe(125n);
  });

  it('records visible activities without touching stocks, ledger or NPC state', () => {
    const state = makeState();
    const before = parseState(state);
    const silentCatalog = makeCatalog({
      storyProtection: makeStoryProtection({ silentLocations: [ferry] }),
    });
    const program = makeProgram([
      activityObserveOp(),
      activityObserveOp({
        activityId: 'activity.baishui-town.dawn-ferry',
        location: ferry,
        category: 'ferry',
        summary: '镇渡天亮横渡到白水渡石阶靠岸。',
        evidenceRefs: [evidence.storyBeatMineBaishui],
      }),
    ]);
    const result = expectOk(
      runTransition({
        actor: actors.world,
        program,
        state,
        catalog: silentCatalog,
      }),
    );

    expect(result.facts.map((fact) => fact.kind)).toEqual([
      'activity.observed',
      'activity.observed',
    ]);
    expect(result.facts[0]).toEqual({
      kind: 'activity.observed',
      activityId: 'activity.huangfeng.patrol-foothill-slope',
      location: foothill,
      category: 'patrol',
      summary: '巡山沿柳坡与石阶走动，看见采药人先驱离再查货。',
      evidenceRefs: [evidence.wanqiaoPatrol],
    });
    expect(result.facts[1]).toMatchObject({
      activityId: 'activity.baishui-town.dawn-ferry',
      location: ferry,
      category: 'ferry',
    });
    expect(result.ledger).toEqual([]);
    expect(result.cacheClaims).toEqual([]);
    expect(result.stateDeltas).toEqual({
      version: 1,
      world: { ...before.world, revision: 8, tick: 101 },
      stocks: [],
      cohorts: [],
      caches: [],
      npcStates: [],
      relations: [],
      doctrines: [],
      schedules: [],
      ledger: [],
    });
    expect(before.world.revision).toBe(7);
    expect(
      runTransition({
        actor: actors.world,
        program,
        state,
        catalog: silentCatalog,
      }),
    ).toEqual(result);
  });

  it('rejects non-world, silent-custom and duplicate activity observations', () => {
    const silentCatalog = makeCatalog({
      storyProtection: makeStoryProtection({ silentLocations: [ferry] }),
    });
    expectFailure(
      runTransition({
        actor: actors.huangfeng,
        program: makeProgram([activityObserveOp()]),
      }),
      'unauthorized_actor',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          activityObserveOp({ location: ferry, category: 'custom' }),
        ]),
        catalog: silentCatalog,
      }),
      'silent_location',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([activityObserveOp(), activityObserveOp()]),
      }),
      'duplicate_identifier',
    );
  });

  it('advances each touched entity revision once per applied program', () => {
    const state = makeState();
    const result = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          growthOp('2'),
          growthOp('2'),
          transferOp(foothillHerbAccount, changqiHerb, '1'),
          populationOp({ births: '2', deaths: '0', arrivals: '0' }),
          populationOp({ births: '0', deaths: '1', arrivals: '1' }),
        ]),
        state,
      }),
    );

    const foothillStock = result.stateDeltas.stocks.find(
      (stock) =>
        stock.stock.resourceId === HERB &&
        stock.stock.location.kind === 'area' &&
        stock.stock.location.placeId === 'foothill-pavilion',
    );
    expect(foothillStock?.amount).toBe('21');
    expect(foothillStock?.revision).toBe(3);
    expect(foothillStock?.lastSettledTick).toBe(101);
    expect(result.stateDeltas.cohorts[0]).toMatchObject({
      size: '222',
      revision: 5,
    });
    expect(result.facts.map((fact) => fact.kind)).toEqual([
      'stock.grown',
      'stock.grown',
      'stock.transferred',
      'population.transitioned',
      'population.transitioned',
    ]);

    const after = applyWorldSimulationDeltas(
      parseState(state),
      result.stateDeltas,
    );
    expect(
      after.stocks.find(
        (stock) => stock.stock.location.placeId === 'foothill-pavilion',
      ),
    ).toMatchObject({ amount: '21', revision: 3, lastSettledTick: 101 });
    expect(after.cohorts[0]).toMatchObject({ size: '222', revision: 5 });
  });

  it('advances the growth settlement clock and refuses replay at the same base', () => {
    const state = makeState();
    const first = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([growthOp('2')]),
        state,
        tick: 101,
      }),
    );
    const grownStock = first.stateDeltas.stocks.find(
      (stock) => stock.stock.location.placeId === 'foothill-pavilion',
    );
    expect(grownStock).toMatchObject({
      amount: '20',
      revision: 3,
      lastSettledTick: 101,
    });

    const after = applyWorldSimulationDeltas(
      parseState(state),
      first.stateDeltas,
    );
    expect(after.world.tick).toBe(101);
    expect(
      after.stocks.find(
        (stock) => stock.stock.location.placeId === 'foothill-pavilion',
      )?.lastSettledTick,
    ).toBe(101);
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([growthOp('2')]),
        state: after,
        tick: 101,
        expectedWorldRevision: 7,
      }),
      'stale_world_revision',
    );

    const nextDay = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([growthOp('2')]),
        state: after,
        tick: 102,
      }),
    );
    expect(
      nextDay.stateDeltas.stocks.find(
        (stock) => stock.stock.location.placeId === 'foothill-pavilion',
      )?.lastSettledTick,
    ).toBe(102);
  });

  it('requires explicit growth and transfer ledger reasons', () => {
    const growth = {
      version: 1,
      kind: 'growth',
      from: { resourceId: HERB, account: { kind: 'mint' } },
      to: foothillHerbAccount,
      amount: '2',
    };
    expect(
      WorldSimulationLedgerMovementV1Schema.safeParse({
        ...growth,
        reason: 'growth',
      }).success,
    ).toBe(true);
    expect(
      WorldSimulationLedgerMovementV1Schema.safeParse(growth).success,
    ).toBe(false);
    expect(
      WorldSimulationLedgerMovementV1Schema.safeParse({
        ...growth,
        reason: 'harvest',
      }).success,
    ).toBe(false);
    expect(
      WorldSimulationLedgerMovementV1Schema.safeParse({
        version: 1,
        kind: 'transfer',
        from: foothillHerbAccount,
        to: changqiHerb,
        amount: '1',
        reason: 'growth',
      }).success,
    ).toBe(false);
  });

  it('replays identically for identical inputs and never consumes randomness', () => {
    const state = makeState();
    const first = expectOk(
      runTransition({ actor: actors.world, program: fullProgram, state }),
    );
    const second = expectOk(
      runTransition({ actor: actors.world, program: fullProgram, state }),
    );
    expect(second).toEqual(first);

    const parsedState = parseState(state);
    const direct = applyWorldSimulationTransition({
      worldId: TEST_WORLD_ID,
      actor: actors.world,
      program: fullProgram,
      programHash: programHash(fullProgram),
      hasher: testHasher,
      expectedWorldRevision: 7,
      tick: 101,
      state,
      catalog: makeCatalog(),
      randomness: { nextUint32: () => 42 },
    });
    expect(direct).toEqual(first);
  });

  it('enforces stock capacity and source sufficiency', () => {
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([growthOp('30')]),
      }),
      'capacity_exceeded',
    );

    const canFit = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          transferOp(ferryHerbAccount, townHerbAccount, '42', 'transport'),
        ]),
      }),
    );
    const townStock = canFit.stateDeltas.stocks.find(
      (stock) =>
        stock.stock.resourceId === HERB &&
        stock.stock.location.kind === 'area' &&
        stock.stock.location.placeId === 'baishui-town',
    );
    expect(townStock?.amount).toBe('60');

    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          transferOp(ferryHerbAccount, townHerbAccount, '43', 'transport'),
        ]),
      }),
      'capacity_exceeded',
    );

    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          transferOp(ferryHerbAccount, wanqiaoHerb, '100', 'transport'),
        ]),
      }),
      'insufficient_stock',
    );
  });

  it('enforces population bounds and revision CAS', () => {
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([populationOp({ deaths: '221' })]),
      }),
      'population_insufficient',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([populationOp({ arrivals: '100' })]),
      }),
      'population_capacity_exceeded',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          populationOp({ expectedRevision: 3, arrivals: '1' }),
        ]),
      }),
      'stale_population_revision',
    );

    const emptied = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([populationOp({ deaths: '220' })]),
      }),
    );
    expect(emptied.stateDeltas.cohorts[0]?.size).toBe('0');
  });

  it('allows exactly one cache claim through status and revision CAS', () => {
    const created = expectOk(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([cacheCreateOp()]),
      }),
    );
    const afterCreate = applyWorldSimulationDeltas(
      parseState(makeState()),
      created.stateDeltas,
    );
    const claim = makeProgram([cacheClaimOp()]);
    const first = expectOk(
      runTransition({
        actor: actors.player,
        program: claim,
        state: afterCreate,
      }),
    );
    expect(first.stateDeltas.caches[0]?.revision).toBe(1);

    const raceLeft = expectOk(
      runTransition({
        actor: actors.player,
        program: claim,
        state: afterCreate,
      }),
    );
    const raceRight = expectOk(
      runTransition({
        actor: actors.player,
        program: claim,
        state: afterCreate,
      }),
    );
    expect(raceLeft).toEqual(raceRight);

    const afterClaim = applyWorldSimulationDeltas(
      afterCreate,
      first.stateDeltas,
    );
    expectFailure(
      runTransition({
        actor: actors.player,
        program: claim,
        state: afterClaim,
      }),
      'cache_unavailable',
    );
    expectFailure(
      runTransition({
        actor: actors.player,
        program: makeProgram([cacheClaimOp({ expectedRevision: 1 })]),
        state: afterClaim,
      }),
      'cache_unavailable',
    );
  });

  it('folds a same-program cache create and decay into one revision', () => {
    const created = expectOk(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([cacheCreateOp()]),
      }),
    );
    expect(created.stateDeltas.caches[0]?.revision).toBe(0);

    const createdAndDecayed = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          cacheCreateOp(),
          cacheDecayOp({ expectedRevision: 0 }),
        ]),
      }),
    );
    expect(createdAndDecayed.facts.map((fact) => fact.kind)).toEqual([
      'cache.created',
      'cache.decayed',
    ]);
    expect(createdAndDecayed.stateDeltas.caches[0]).toMatchObject({
      cacheId,
      status: 'decayed',
      revision: 1,
    });
  });

  it('rejects duplicate cache creation and NPC claimants who are elsewhere', () => {
    const created = expectOk(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([cacheCreateOp()]),
      }),
    );
    const afterCreate = applyWorldSimulationDeltas(
      parseState(makeState()),
      created.stateDeltas,
    );
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([cacheCreateOp()]),
        state: afterCreate,
      }),
      'cache_already_exists',
    );

    const townCache = 'cache.changqi.town-berth';
    const createdAtTown = expectOk(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([
          cacheCreateOp({ cacheId: townCache, location: town }),
        ]),
      }),
    );
    const townState = applyWorldSimulationDeltas(
      parseState(makeState()),
      createdAtTown.stateDeltas,
    );
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([
          cacheClaimOp({ cacheId: townCache, claimant: actors.changqi }),
        ]),
        state: townState,
      }),
      'claimant_not_present',
    );
  });

  it('applies the silent-location guard when the cache location is known', () => {
    const created = expectOk(
      runTransition({
        actor: actors.huangfeng,
        program: makeProgram([
          cacheCreateOp({ location: ferry, sourceActor: actors.huangfeng }),
        ]),
      }),
    );
    const afterCreate = applyWorldSimulationDeltas(
      parseState(makeState()),
      created.stateDeltas,
    );
    expectFailure(
      runTransition({
        actor: actors.player,
        program: makeProgram([cacheClaimOp()]),
        state: afterCreate,
        catalog: makeCatalog({
          storyProtection: makeStoryProtection({
            silentLocations: [ferry],
          }),
        }),
      }),
      'silent_location',
    );
  });

  it('terminates an active NPC with CAS, an auditable fact and no ledger movement', () => {
    const state = makeState();
    const before = parseState(state);
    const result = expectOk(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcTerminalOp()]),
        state,
      }),
    );

    expect(result.facts).toEqual([
      {
        kind: 'npc.terminated',
        npc: actors.changqi,
        fromStatus: 'active',
        toStatus: 'dead',
        location: foothill,
        cause: 'patrol-disturbance-slope-fall',
        evidenceRefs: [evidence.changqiDebt],
      },
    ]);
    expect(result.ledger).toEqual([]);
    expect(result.cacheClaims).toEqual([]);
    expect(result.stateDeltas.stocks).toEqual([]);
    expect(result.stateDeltas.cohorts).toEqual([]);
    expect(result.stateDeltas.caches).toEqual([]);
    expect(result.stateDeltas.ledger).toEqual([]);
    expect(result.stateDeltas.npcStates).toEqual([
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        npc: actors.changqi,
        status: 'dead',
        location: foothill,
        revision: 2,
      },
    ]);

    const after = applyWorldSimulationDeltas(before, result.stateDeltas);
    expect(after.npcStates).toHaveLength(2);
    expect(
      after.npcStates.find((npcState) => npcState.npc.id === actors.changqi.id),
    ).toMatchObject({ status: 'dead', revision: 2 });
    expect(
      after.npcStates.find((npcState) => npcState.npc.id === actors.ahe.id),
    ).toMatchObject({ status: 'active', revision: 1 });
    expect(worldResourceTotal(after, HERB)).toBe(
      worldResourceTotal(before, HERB),
    );
  });

  it('rejects invalid terminal status, revision, location and protection', () => {
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcTerminalOp({ expectedRevision: 0 })]),
      }),
      'stale_npc_revision',
    );
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcTerminalOp({ location: town })]),
      }),
      'npc_location_mismatch',
    );

    const deadState = makeState({
      npcStates: [
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          npc: actors.ahe,
          status: 'active',
          location: foothill,
          revision: 1,
        },
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          npc: actors.changqi,
          status: 'dead',
          location: foothill,
          revision: 2,
        },
      ],
    });
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcTerminalOp({ expectedRevision: 2 })]),
        state: deadState,
      }),
      'npc_not_active',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          npcTerminalOp({
            npc: actors.ahe,
            evidenceRefs: [evidence.storyBeatMineBaishui],
          }),
        ]),
      }),
      'story_protected_actor',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          npcTerminalOp({
            npc: { kind: 'npc', id: 'newcomer' },
            expectedRevision: 0,
          }),
        ]),
        catalog: makeCatalog({
          actors: [
            actors.wanqiao,
            actors.huangfeng,
            actors.ahe,
            actors.changqi,
            actors.populace,
            { kind: 'npc', id: 'newcomer' },
          ],
        }),
      }),
      'unknown_npc_state',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([npcTerminalOp()]),
        catalog: makeCatalog({
          storyProtection: makeStoryProtection({
            silentLocations: [foothill],
          }),
        }),
      }),
      'silent_location',
    );

    const applied = expectOk(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcTerminalOp()]),
      }),
    );
    const after = applyWorldSimulationDeltas(
      parseState(makeState()),
      applied.stateDeltas,
    );
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcTerminalOp()]),
        state: after,
        expectedWorldRevision: 7,
      }),
      'stale_world_revision',
    );
  });

  it('moves an active NPC with CAS, locational provenance and an auditable fact', () => {
    const state = makeState();
    const before = parseState(state);
    const result = expectOk(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcMoveOp()]),
        state,
      }),
    );

    expect(result.facts).toEqual([
      {
        kind: 'npc.moved',
        npc: actors.changqi,
        fromLocation: foothill,
        toLocation: ferry,
        reason: 'patrol-route',
        evidenceRefs: [evidence.changqiDebt],
      },
    ]);
    expect(result.ledger).toEqual([]);
    expect(result.cacheClaims).toEqual([]);
    expect(result.stateDeltas.stocks).toEqual([]);
    expect(result.stateDeltas.cohorts).toEqual([]);
    expect(result.stateDeltas.caches).toEqual([]);
    expect(result.stateDeltas.ledger).toEqual([]);
    expect(result.stateDeltas.npcStates).toEqual([
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        npc: actors.changqi,
        status: 'active',
        location: ferry,
        revision: 2,
      },
    ]);

    const after = applyWorldSimulationDeltas(before, result.stateDeltas);
    expect(
      after.npcStates.find((npcState) => npcState.npc.id === 'changqi'),
    ).toMatchObject({ status: 'active', location: ferry, revision: 2 });
    expect(
      after.npcStates.find((npcState) => npcState.npc.id === 'ahe'),
    ).toMatchObject({ status: 'active', location: foothill, revision: 1 });
    expect(worldResourceTotal(after, HERB)).toBe(
      worldResourceTotal(before, HERB),
    );
  });

  it('rejects stale, misplaced, inactive and protected NPC movement', () => {
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcMoveOp({ expectedRevision: 2 })]),
      }),
      'stale_npc_revision',
    );
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([
          npcMoveOp({ fromLocation: ferry, toLocation: town }),
        ]),
      }),
      'npc_location_mismatch',
    );
    expectFailure(
      runTransition({
        actor: actors.wanqiao,
        program: makeProgram([npcMoveOp()]),
      }),
      'unauthorized_actor',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          npcMoveOp({
            toLocation: {
              kind: 'area',
              areaId: 'TN_YUE_01',
              placeId: 'reed-berth',
            },
          }),
        ]),
      }),
      'unknown_location',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([npcMoveOp()]),
        catalog: makeCatalog({
          storyProtection: makeStoryProtection({ silentLocations: [ferry] }),
        }),
      }),
      'silent_location',
    );

    const deadState = makeState({
      npcStates: [
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          npc: actors.ahe,
          status: 'active',
          location: foothill,
          revision: 1,
        },
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          npc: actors.changqi,
          status: 'dead',
          location: foothill,
          revision: 2,
        },
      ],
    });
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([npcMoveOp({ expectedRevision: 2 })]),
        state: deadState,
      }),
      'npc_not_active',
    );

    const aheApprovedCatalog = makeCatalog({
      stewardedLocationsByActor: { 'npc:ahe': [foothill, ferry] },
    });
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          npcMoveOp({
            npc: actors.ahe,
            evidenceRefs: [evidence.storyBeatMineBaishui],
          }),
        ]),
        catalog: makeCatalog({
          stewardedLocationsByActor: { 'npc:ahe': [foothill] },
        }),
      }),
      'story_protected_actor',
    );

    const approved = expectOk(
      runTransition({
        actor: actors.ahe,
        program: makeProgram([
          npcMoveOp({
            npc: actors.ahe,
            evidenceRefs: [evidence.storyBeatMineBaishui],
          }),
        ]),
        catalog: aheApprovedCatalog,
      }),
    );
    expect(approved.facts[0]).toMatchObject({
      kind: 'npc.moved',
      npc: actors.ahe,
      toLocation: ferry,
    });
    expect(approved.stateDeltas.npcStates[0]).toMatchObject({
      location: ferry,
      revision: 2,
    });
  });

  it('keeps terminal location checks tied to the moved-to location', () => {
    const moved = expectOk(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcMoveOp()]),
      }),
    );
    const afterMove = applyWorldSimulationDeltas(
      parseState(makeState()),
      moved.stateDeltas,
    );

    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([npcTerminalOp({ expectedRevision: 2 })]),
        state: afterMove,
      }),
      'npc_location_mismatch',
    );

    const terminal = expectOk(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([
          npcTerminalOp({ expectedRevision: 2, location: ferry }),
        ]),
        state: afterMove,
      }),
    );
    expect(terminal.facts).toEqual([
      {
        kind: 'npc.terminated',
        npc: actors.changqi,
        fromStatus: 'active',
        toStatus: 'dead',
        location: ferry,
        cause: 'patrol-disturbance-slope-fall',
        evidenceRefs: [evidence.changqiDebt],
      },
    ]);
  });

  it('decays an available cache explicitly without minting or burning stock', () => {
    const state = makeState({
      caches: [
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          cacheId,
          location: foothill,
          sourceActor: actors.changqi,
          items: changqiItems,
          status: 'available',
          revision: 0,
        },
      ],
    });
    const before = parseState(state);
    const result = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([cacheDecayOp()]),
        state,
      }),
    );

    expect(result.facts).toEqual([
      {
        kind: 'cache.decayed',
        cacheId,
        location: foothill,
        items: changqiItems,
        reason: 'unclaimed-timeout',
      },
    ]);
    expect(result.ledger).toEqual([]);
    expect(result.cacheClaims).toEqual([]);
    expect(result.stateDeltas.caches).toEqual([
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        cacheId,
        location: foothill,
        sourceActor: actors.changqi,
        items: changqiItems,
        status: 'decayed',
        revision: 1,
      },
    ]);
    expect(result.stateDeltas.npcStates).toEqual([]);

    const after = applyWorldSimulationDeltas(before, result.stateDeltas);
    expect(after.caches[0]).toMatchObject({
      cacheId,
      status: 'decayed',
      revision: 1,
    });
    expect(after.caches[0]?.claimedBy).toBeUndefined();
    expect(worldResourceTotal(after, HERB)).toBe(
      worldResourceTotal(before, HERB),
    );
  });

  it('rejects invalid cache decay status, revision, location and permission', () => {
    const claimedState = makeState({
      caches: [
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          cacheId,
          location: foothill,
          sourceActor: actors.changqi,
          items: changqiItems,
          status: 'claimed',
          claimedBy: actors.player,
          revision: 1,
        },
      ],
    });
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([cacheDecayOp({ expectedRevision: 1 })]),
        state: claimedState,
      }),
      'cache_unavailable',
    );

    const availableState = makeState({
      caches: [
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          cacheId,
          location: foothill,
          sourceActor: actors.changqi,
          items: changqiItems,
          status: 'available',
          revision: 0,
        },
      ],
    });
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([cacheDecayOp({ expectedRevision: 1 })]),
        state: availableState,
      }),
      'stale_cache_revision',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([cacheDecayOp({ cacheId: 'cache.missing' })]),
        state: availableState,
      }),
      'cache_unavailable',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([cacheDecayOp()]),
        state: availableState,
        catalog: makeCatalog({
          storyProtection: makeStoryProtection({
            silentLocations: [foothill],
          }),
        }),
      }),
      'silent_location',
    );
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([cacheDecayOp()]),
        state: availableState,
      }),
      'unauthorized_actor',
    );

    const applied = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([cacheDecayOp()]),
        state: availableState,
      }),
    );
    const after = applyWorldSimulationDeltas(
      parseState(availableState),
      applied.stateDeltas,
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([cacheDecayOp()]),
        state: after,
      }),
      'cache_unavailable',
    );
  });

  it('returns typed stale and assertion failures', () => {
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          { op: 'assert.worldRevision', expectedRevision: 7 },
        ]),
        expectedWorldRevision: 6,
      }),
      'stale_world_revision',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          { op: 'assert.worldRevision', expectedRevision: 7 },
        ]),
        tick: 99,
      }),
      'tick_regression',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          { op: 'assert.worldRevision', expectedRevision: 6 },
        ]),
      }),
      'stale_world_revision',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          {
            op: 'assert.stockRevision',
            stock: { location: foothill, resourceId: HERB },
            expectedRevision: 3,
          },
        ]),
      }),
      'stale_stock_revision',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          {
            op: 'assert.stockAtLeast',
            stock: { location: foothill, resourceId: HERB },
            amount: '100',
          },
        ]),
      }),
      'stock_assertion_failed',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          { op: 'assert.cacheAvailable', cacheId, expectedRevision: 0 },
        ]),
      }),
      'cache_unavailable',
    );

    const assertOnly = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          { op: 'assert.worldRevision', expectedRevision: 7 },
        ]),
      }),
    );
    expect(assertOnly.facts).toEqual([]);
    expect(assertOnly.toWorldRevision).toBe(8);
  });

  it('enforces relation and doctrine revision CAS in the reducer', () => {
    const relation = {
      op: 'relation.upsert',
      npc: actors.ahe,
      player: actors.player,
      expectedRevision: 0,
      scores: { familiarity: 10, trust: 5, debt: 0, fear: 0 },
      evidenceRefs: [evidence.storyBeatMineBaishui],
    };
    const created = expectOk(
      runTransition({
        actor: actors.ahe,
        program: makeProgram([relation]),
      }),
    );
    const afterCreate = applyWorldSimulationDeltas(
      parseState(makeState()),
      created.stateDeltas,
    );
    const updated = expectOk(
      runTransition({
        actor: actors.ahe,
        program: makeProgram([{ ...relation, expectedRevision: 1 }]),
        state: afterCreate,
      }),
    );
    expect(updated.stateDeltas.relations[0]?.revision).toBe(2);
    expectFailure(
      runTransition({
        actor: actors.ahe,
        program: makeProgram([relation]),
        state: afterCreate,
      }),
      'stale_relation_revision',
    );
    expectFailure(
      runTransition({
        actor: actors.ahe,
        program: makeProgram([{ ...relation, expectedRevision: 1 }]),
      }),
      'relation_revision_invalid',
    );

    const doctrine = {
      op: 'doctrine.revise',
      npc: actors.ahe,
      revision: {
        revisionId: 'doctrine.ahe.v2',
        basedOnRevisionId: 'doctrine.ahe.v1',
        doctrineRef: 'doctrine.ahe',
        evidenceRefs: [evidence.aheDeath],
        summary: '夜渡先停。',
      },
    };
    expectFailure(
      runTransition({
        actor: actors.ahe,
        program: makeProgram([
          {
            ...doctrine,
            revision: {
              revisionId: 'doctrine.ahe.v1',
              doctrineRef: doctrine.revision.doctrineRef,
              evidenceRefs: doctrine.revision.evidenceRefs,
              summary: doctrine.revision.summary,
            },
          },
        ]),
      }),
      'doctrine_duplicate',
    );
    expectFailure(
      runTransition({
        actor: actors.ahe,
        program: makeProgram([
          {
            ...doctrine,
            revision: {
              ...doctrine.revision,
              basedOnRevisionId: 'doctrine.ahe.v0',
            },
          },
        ]),
      }),
      'doctrine_basis_invalid',
    );
    expectFailure(
      runTransition({
        actor: actors.ahe,
        program: makeProgram([
          {
            ...doctrine,
            revision: {
              ...doctrine.revision,
              revisionId: 'doctrine.ahe.other.v1',
              doctrineRef: 'doctrine.ahe.other',
            },
          },
        ]),
      }),
      'doctrine_basis_invalid',
    );

    const firstOther = expectOk(
      runTransition({
        actor: actors.ahe,
        program: makeProgram([
          {
            ...doctrine,
            revision: {
              revisionId: 'doctrine.ahe.other.v1',
              doctrineRef: 'doctrine.ahe.other',
              evidenceRefs: doctrine.revision.evidenceRefs,
              summary: doctrine.revision.summary,
            },
          },
        ]),
      }),
    );
    expect(firstOther.stateDeltas.doctrines[0]?.revisionId).toBe(
      'doctrine.ahe.other.v1',
    );
  });

  it('rejects NPC relation, doctrine and cache actions while inactive', () => {
    const inactive = makeState({
      npcStates: [
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          npc: actors.ahe,
          status: 'active',
          location: foothill,
          revision: 1,
        },
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          npc: actors.changqi,
          status: 'dead',
          location: foothill,
          revision: 2,
        },
      ],
    });
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([
          {
            op: 'relation.upsert',
            npc: actors.changqi,
            player: actors.player,
            expectedRevision: 0,
            scores: { familiarity: 1, trust: 0, debt: 0, fear: 0 },
            evidenceRefs: [evidence.changqiDebt],
          },
        ]),
        state: inactive,
      }),
      'npc_not_active',
    );
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([
          {
            op: 'doctrine.revise',
            npc: actors.changqi,
            revision: {
              revisionId: 'doctrine.changqi.v1',
              doctrineRef: 'doctrine.changqi.debt',
              evidenceRefs: [evidence.changqiDebt],
              summary: '欠账未清。',
            },
          },
        ]),
        state: inactive,
      }),
      'npc_not_active',
    );
  });

  it('enforces schedule timing and uniqueness', () => {
    expectFailure(
      runTransition({
        actor: actors.wanqiao,
        program: makeProgram([
          {
            op: 'schedule.create',
            scheduleId: 'schedule.too-early',
            dueTick: 100,
            actor: actors.wanqiao,
            intent: {
              summary: '过去的日程。',
              rationale: '测试。',
              knowledgeRefs: [],
            },
          },
        ]),
      }),
      'schedule_tick_invalid',
    );

    const withSchedule = makeState({
      schedules: [
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          scheduleId: 'schedule.find-changqi',
          dueTick: 110,
          actor: actors.wanqiao,
          intent: {
            summary: '已有的日程。',
            rationale: '测试。',
            knowledgeRefs: [],
          },
          createdRevision: 6,
        },
      ],
    });
    expectFailure(
      runTransition({
        actor: actors.wanqiao,
        program: makeProgram([
          {
            op: 'schedule.create',
            scheduleId: 'schedule.find-changqi',
            dueTick: 120,
            actor: actors.wanqiao,
            intent: {
              summary: '重复的日程。',
              rationale: '测试。',
              knowledgeRefs: [],
            },
          },
        ]),
        state: withSchedule,
      }),
      'schedule_exists',
    );
  });

  it('rejects malformed state, wrong worlds, missing randomness and bad hashes', () => {
    const program = makeProgram([
      { op: 'assert.worldRevision', expectedRevision: 7 },
    ]);
    const hash = programHash(program);
    const baseInput = {
      worldId: TEST_WORLD_ID,
      actor: actors.world,
      program,
      programHash: hash,
      hasher: testHasher,
      expectedWorldRevision: 7,
      tick: 101,
      state: makeState(),
      catalog: makeCatalog(),
      randomness: { nextUint32: () => 1 },
    };

    expectFailure(
      applyWorldSimulationTransition({
        ...baseInput,
        worldId: 'world.other',
      }),
      'world_mismatch',
    );
    expectFailure(
      applyWorldSimulationTransition({
        ...baseInput,
        state: makeState({
          stocks: [
            {
              version: 1,
              worldId: 'world.other',
              stock: { location: foothill, resourceId: HERB },
              amount: '18',
              capacity: '40',
              revision: 2,
              lastSettledTick: 90,
            },
          ],
        }),
      }),
      'invalid_state',
    );
    expectFailure(
      applyWorldSimulationTransition({
        ...baseInput,
        state: makeState({
          stocks: [
            {
              version: 1,
              worldId: TEST_WORLD_ID,
              stock: { location: foothill, resourceId: HERB },
              amount: '41',
              capacity: '40',
              revision: 2,
              lastSettledTick: 90,
            },
          ],
        }),
      }),
      'invalid_state',
    );
    expectFailure(
      applyWorldSimulationTransition({
        ...baseInput,
        randomness: undefined as never,
      }),
      'invalid_validation_input',
    );
    expectFailure(
      applyWorldSimulationTransition({
        ...baseInput,
        programHash: `sha256:${'f'.repeat(64)}`,
      }),
      'hash_mismatch',
    );
    expectFailure(
      applyWorldSimulationTransition({
        ...baseInput,
        expectedWorldRevision: -1,
      }),
      'invalid_validation_input',
    );
  });

  it('runs only the adjudicated program after host verification', () => {
    const original = makeProgram([
      { op: 'assert.worldRevision', expectedRevision: 7 },
      growthOp('100'),
    ]);
    const adjudicated = makeProgram([
      { op: 'assert.worldRevision', expectedRevision: 7 },
      growthOp('2'),
    ]);
    const proposalId = '11111111-1111-4111-8111-111111111111';
    const verdictId = '22222222-2222-4222-8222-222222222222';
    const proposal = {
      version: 1,
      kind: 'world.transition.proposed',
      proposalId,
      worldId: TEST_WORLD_ID,
      tick: 100,
      baseWorldRevision: 7,
      actor: actors.wanqiao,
      intent: {
        summary: '催生药草',
        rationale: '药路紧张。',
        knowledgeRefs: [],
      },
      originalProgram: original,
      originalProgramHash: programHash(original),
      idempotencyKey: 'wanqiao:proposal:adjudicated',
      createdAt: '2026-12-06T08:00:00.000+08:00',
    };
    const verdict = {
      version: 1,
      kind: 'world.transition.verdict',
      verdictId,
      proposalId,
      worldId: TEST_WORLD_ID,
      originalProgramHash: programHash(original),
      decision: 'revised',
      rationale: '单次生长量过大。',
      changes: [
        {
          kind: 'replaced',
          summary: '把生长量改为 2。',
          originalOpIndices: [1],
          adjudicatedOpIndices: [1],
        },
      ],
      adjudicatedProgram: adjudicated,
      adjudicatedProgramHash: programHash(adjudicated),
    };
    const verified = verifyWorldTransitionVerdict({
      proposal,
      verdict,
      hasher: testHasher,
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok || !verified.executable) {
      throw new Error('Expected an executable verdict');
    }
    expect(verified.program).toEqual(adjudicated);

    const applied = expectOk(
      applyWorldSimulationTransition({
        worldId: TEST_WORLD_ID,
        actor: actors.world,
        program: verified.program,
        programHash: verified.programHash,
        hasher: testHasher,
        expectedWorldRevision: 7,
        tick: 101,
        state: makeState(),
        catalog: makeCatalog(),
        randomness: { nextUint32: () => 1 },
      }),
    );
    const foothillStock = applied.stateDeltas.stocks.find(
      (stock) =>
        stock.stock.resourceId === HERB &&
        stock.stock.location.kind === 'area' &&
        stock.stock.location.placeId === 'foothill-pavilion',
    );
    expect(foothillStock?.amount).toBe('20');
  });
  it('does not mutate deeply frozen inputs', () => {
    const state = deepFreeze(makeState());
    const catalog = deepFreeze(makeCatalog());
    const program = deepFreeze(fullProgram);
    const snapshot = structuredClone({ state, catalog, program });
    const result = expectOk(
      runTransition({ actor: actors.world, program, state, catalog }),
    );
    expect(result.facts).toHaveLength(9);
    expect({ state, catalog, program }).toEqual(snapshot);
  });

  it('burns upkeep out of a controlled account and records the loss', () => {
    const before = parseState(makeState());
    const result = expectOk(
      runTransition({
        actor: actors.wanqiao,
        program: makeProgram([
          transferOp(
            wanqiaoHerb,
            { resourceId: HERB, account: { kind: 'burn' } },
            '2',
            'upkeep',
          ),
        ]),
      }),
    );
    const after = applyWorldSimulationDeltas(before, result.stateDeltas);
    expect(result.facts).toEqual([
      {
        kind: 'stock.transferred',
        from: wanqiaoHerb,
        to: { resourceId: HERB, account: { kind: 'burn' } },
        amount: '2',
        reason: 'upkeep',
      },
    ]);
    expect(worldResourceTotal(before, HERB)).toBe(123n);
    expect(worldResourceTotal(after, HERB)).toBe(121n);
    expect(
      after.ledger.find(
        (balance) =>
          balance.endpoint.account.kind === 'actor' &&
          balance.endpoint.account.actor.kind === 'faction' &&
          balance.endpoint.account.actor.id === 'wanqiao',
      )?.amount,
    ).toBe('8');
  });

  it('rejects unknown cohorts, stocks and inactive cache claimants', () => {
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          {
            op: 'population.transition',
            cohort: {
              cohortId: 'cohort.missing',
              actor: actors.populace,
              location: town,
            },
            expectedRevision: 0,
            births: '1',
            deaths: '0',
            arrivals: '0',
            departures: '0',
          },
        ]),
      }),
      'unknown_cohort',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          {
            op: 'assert.stockRevision',
            stock: { location: town, resourceId: SAND },
            expectedRevision: 0,
          },
        ]),
      }),
      'unknown_stock',
    );

    const inactiveWithCache = makeState({
      caches: [
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          cacheId,
          location: foothill,
          sourceActor: actors.changqi,
          items: changqiItems,
          status: 'available',
          revision: 0,
        },
      ],
      npcStates: [
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          npc: actors.ahe,
          status: 'active',
          location: foothill,
          revision: 1,
        },
        {
          version: 1,
          worldId: TEST_WORLD_ID,
          npc: actors.changqi,
          status: 'dead',
          location: foothill,
          revision: 2,
        },
      ],
    });
    expectFailure(
      runTransition({
        actor: actors.changqi,
        program: makeProgram([cacheClaimOp({ claimant: actors.changqi })]),
        state: inactiveWithCache,
      }),
      'npc_not_active',
    );
  });

  it('rejects unsettled futures and unknown cache claimants in state', () => {
    const program = makeProgram([
      { op: 'assert.worldRevision', expectedRevision: 7 },
    ]);
    const baseInput = {
      worldId: TEST_WORLD_ID,
      actor: actors.world,
      program,
      programHash: programHash(program),
      hasher: testHasher,
      expectedWorldRevision: 7,
      tick: 101,
      catalog: makeCatalog(),
      randomness: { nextUint32: () => 1 },
    };
    expectFailure(
      applyWorldSimulationTransition({
        ...baseInput,
        state: makeState({
          stocks: [
            {
              version: 1,
              worldId: TEST_WORLD_ID,
              stock: { location: foothill, resourceId: HERB },
              amount: '18',
              capacity: '40',
              revision: 2,
              lastSettledTick: 101,
            },
          ],
        }),
      }),
      'invalid_state',
    );
    expectFailure(
      applyWorldSimulationTransition({
        ...baseInput,
        state: makeState({
          caches: [
            {
              version: 1,
              worldId: TEST_WORLD_ID,
              cacheId,
              location: foothill,
              sourceActor: actors.changqi,
              items: changqiItems,
              status: 'claimed',
              claimedBy: { kind: 'npc', id: 'ghost' },
              revision: 1,
            },
          ],
        }),
      }),
      'invalid_state',
    );
  });

  it('rejects a ledger entry outside the closed account set', () => {
    const invalid = makeState({
      ledger: [
        {
          version: 1,
          endpoint: {
            resourceId: HERB,
            account: { kind: 'escrow', escrowId: 'escrow.unknown' },
          },
          amount: '1',
        },
      ],
    });
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          { op: 'assert.worldRevision', expectedRevision: 7 },
        ]),
        state: invalid,
      }),
      'invalid_state',
    );
  });
});

describe('full-stock settlement', () => {
  it('advances the cursor of a full stock without amount or ledger movement', () => {
    const state = fullFerryState();
    const result = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([settleOp()]),
        state,
        tick: 101,
      }),
    );

    expect(result.facts).toEqual([
      {
        kind: 'stock.settled',
        stock: { location: ferry, resourceId: HERB },
        fromTick: 90,
        toTick: 101,
      },
    ]);
    expect(result.ledger).toEqual([]);
    expect(result.stateDeltas.ledger).toEqual([]);

    const ferryStock = findFerryStock(result.stateDeltas.stocks);
    expect(ferryStock).toMatchObject({
      amount: '150',
      revision: 4,
      lastSettledTick: 101,
    });

    const before = parseState(state);
    const after = applyWorldSimulationDeltas(before, result.stateDeltas);
    expect(worldResourceTotal(after, HERB)).toBe(
      worldResourceTotal(before, HERB),
    );
    expect(findFerryStock(after.stocks)).toMatchObject({
      amount: '150',
      revision: 4,
      lastSettledTick: 101,
    });
  });

  it('rejects non-world proposers, non-full stocks, stale revisions and repeated settlement', () => {
    expectFailure(
      runTransition({
        actor: actors.wanqiao,
        program: makeProgram([settleOp()]),
        state: fullFerryState(),
        tick: 101,
      }),
      'unauthorized_actor',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([settleOp()]),
        state: makeState(),
        tick: 101,
      }),
      'capacity_not_full',
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([settleOp({ expectedRevision: 2 })]),
        state: fullFerryState(),
        tick: 101,
      }),
      'stale_stock_revision',
    );

    const growThenSettle = makeProgram([
      growthOp('22'),
      settleOp({
        stock: { location: foothill, resourceId: HERB },
        expectedRevision: 2,
      }),
    ]);
    expectFailure(
      runTransition({
        actor: actors.world,
        program: growThenSettle,
        state: makeState(),
        tick: 101,
      }),
      'duplicate_identifier',
    );

    const settleThenGrow = makeProgram([
      settleOp(),
      transferOp(ferryHerbAccount, wanqiaoHerb, '100'),
      {
        op: 'stock.grow',
        stock: { location: ferry, resourceId: HERB },
        growthRuleId: 'growth.baijie-root.spring.ferry',
        amount: '10',
      },
    ]);
    expectFailure(
      runTransition({
        actor: actors.world,
        program: settleThenGrow,
        state: fullFerryState(),
        tick: 101,
      }),
      'duplicate_identifier',
    );

    const settledState = applyWorldSimulationDeltas(
      parseState(fullFerryState()),
      expectOk(
        runTransition({
          actor: actors.world,
          program: makeProgram([settleOp()]),
          state: fullFerryState(),
          tick: 101,
        }),
      ).stateDeltas,
    );
    expectFailure(
      runTransition({
        actor: actors.world,
        program: makeProgram([settleOp({ expectedRevision: 4 })]),
        state: settledState,
        tick: 101,
      }),
      'duplicate_identifier',
    );
  });

  it('turns a post-harvest window into one world day instead of a multi-day burst', () => {
    const settled = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([settleOp()]),
        state: fullFerryState(),
        tick: 101,
      }),
    );
    const afterSettle = applyWorldSimulationDeltas(
      parseState(fullFerryState()),
      settled.stateDeltas,
    );
    expect(findFerryStock(afterSettle.stocks)).toMatchObject({
      amount: '150',
      lastSettledTick: 101,
    });

    const harvested = expectOk(
      runTransition({
        actor: actors.world,
        program: makeProgram([
          transferOp(ferryHerbAccount, wanqiaoHerb, '100'),
        ]),
        state: afterSettle,
        tick: 101,
      }),
    );
    const afterHarvest = applyWorldSimulationDeltas(
      afterSettle,
      harvested.stateDeltas,
    );
    const harvestedFerry = findFerryStock(afterHarvest.stocks);
    expect(harvestedFerry).toMatchObject({
      amount: '50',
      revision: 5,
      lastSettledTick: 101,
    });
    if (!harvestedFerry) throw new Error('Ferry stock missing');

    const daily = settleWorldStockGrowth({
      stock: harvestedFerry,
      resource: herbResource,
      growthRule: ferrySpringRule,
      currentTick: 102,
    });
    if (!daily.ok) throw new Error(daily.rejection.message);
    expect(daily.settlement.daysElapsed).toBe(1);
    expect(daily.settlement.grown).toBe('10');

    const staleCursor = settleWorldStockGrowth({
      stock: { ...harvestedFerry, lastSettledTick: 90 },
      resource: herbResource,
      growthRule: ferrySpringRule,
      currentTick: 102,
    });
    if (!staleCursor.ok) throw new Error(staleCursor.rejection.message);
    expect(staleCursor.settlement.daysElapsed).toBe(12);
    expect(staleCursor.settlement.grown).toBe('100');
  });
});
