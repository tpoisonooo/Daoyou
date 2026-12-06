import { describe, expect, it } from 'vitest';

import {
  applyWorldSimulationTransition,
  type WorldSimulationPlanV1,
  type WorldSimulationResultV1,
} from './apply.js';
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
    expect(foothillStock?.revision).toBe(4);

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
    expect(result.facts).toHaveLength(8);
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
