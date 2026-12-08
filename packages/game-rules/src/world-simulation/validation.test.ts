import { describe, expect, it } from 'vitest';

import type {
  WorldActorRef,
  WorldMutationProgramV1,
  WorldProgramHash,
} from '@daoyou/game-domain/world-simulation';

import type { WorldSimulationRejectionCode } from './rejections.js';
import {
  HERB,
  POPULATION,
  SAND,
  TEST_WORLD_ID,
  actors,
  cacheId,
  evidence,
  ferry,
  foothill,
  herbItem,
  knifeItem,
  makeCatalog,
  makeProgram,
  makeStoryProtection,
  programHash,
  tallyItem,
  testHasher,
  town,
} from './test-helpers.js';
import {
  WORLD_SIMULATION_BUDGETS_V1,
  validateWorldSimulationProgram,
  type WorldSimulationBudgetsV1,
  type WorldSimulationProgramValidation,
} from './validate.js';

function validate(input: {
  actor: WorldActorRef;
  program: unknown;
  catalog?: unknown;
  programHash?: WorldProgramHash;
  hasher?: typeof testHasher;
  budgets?: WorldSimulationBudgetsV1;
}): WorldSimulationProgramValidation {
  return validateWorldSimulationProgram({
    worldId: TEST_WORLD_ID,
    actor: input.actor,
    program: input.program,
    catalog: input.catalog ?? makeCatalog(),
    ...(input.programHash === undefined
      ? {}
      : { programHash: input.programHash }),
    ...(input.hasher === undefined ? {} : { hasher: input.hasher }),
    ...(input.budgets === undefined ? {} : { budgets: input.budgets }),
  });
}

function expectRejection(
  result: WorldSimulationProgramValidation,
  code: WorldSimulationRejectionCode,
): void {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('Expected validation to fail');
  expect(result.rejection.code).toBe(code);
}

const herbAtFoothill = { location: foothill, resourceId: HERB } as const;
const herbAtFerry = { location: ferry, resourceId: HERB } as const;
const wanqiaoHerb = {
  resourceId: HERB,
  account: { kind: 'actor', actor: actors.wanqiao },
} as const;
const huangfengHerb = {
  resourceId: HERB,
  account: { kind: 'actor', actor: actors.huangfeng },
} as const;
const playerHerb = {
  resourceId: HERB,
  account: { kind: 'actor', actor: actors.player },
} as const;
const aheHerb = {
  resourceId: HERB,
  account: { kind: 'actor', actor: actors.ahe },
} as const;
const foothillHerb = {
  resourceId: HERB,
  account: { kind: 'location', location: foothill },
} as const;
const ferryHerb = {
  resourceId: HERB,
  account: { kind: 'location', location: ferry },
} as const;
const townHerb = {
  resourceId: HERB,
  account: { kind: 'location', location: town },
} as const;
const sandAccount = {
  resourceId: SAND,
  account: { kind: 'actor', actor: actors.wanqiao },
} as const;
const herbBurn = { resourceId: HERB, account: { kind: 'burn' } } as const;
const sandBurn = { resourceId: SAND, account: { kind: 'burn' } } as const;
const herbMint = { resourceId: HERB, account: { kind: 'mint' } } as const;
const populationAccount = {
  resourceId: POPULATION,
  account: { kind: 'actor', actor: actors.wanqiao },
} as const;

const changqiItems = [
  { itemId: herbItem, quantity: '3' },
  { itemId: tallyItem, quantity: '1' },
  { itemId: knifeItem, quantity: '1' },
];

function rawProgram(ops: unknown[]) {
  return { version: 1, kind: 'world.mutation.program', ops };
}

function transfer(
  from: unknown,
  to: unknown,
  overrides: Record<string, unknown> = {},
) {
  return {
    op: 'stock.transfer',
    from,
    to,
    amount: '1',
    reason: 'harvest',
    ...overrides,
  };
}

function cacheCreate(overrides: Record<string, unknown> = {}) {
  return {
    op: 'cache.create',
    cacheId,
    location: foothill,
    sourceActor: actors.changqi,
    items: changqiItems,
    ...overrides,
  };
}

function cacheClaim(overrides: Record<string, unknown> = {}) {
  return {
    op: 'cache.claim',
    cacheId,
    expectedRevision: 0,
    claimant: actors.player,
    ...overrides,
  };
}

function cacheDecay(overrides: Record<string, unknown> = {}) {
  return {
    op: 'cache.decay',
    cacheId,
    expectedRevision: 0,
    reason: 'unclaimed-timeout',
    ...overrides,
  };
}

function npcMove(overrides: Record<string, unknown> = {}) {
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

function npcTerminal(overrides: Record<string, unknown> = {}) {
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

function stockSettle(overrides: Record<string, unknown> = {}) {
  return {
    op: 'stock.settle',
    stock: herbAtFoothill,
    expectedRevision: 2,
    ...overrides,
  };
}

function relationUpsert(overrides: Record<string, unknown> = {}) {
  return {
    op: 'relation.upsert',
    npc: actors.ahe,
    player: actors.player,
    expectedRevision: 0,
    scores: { familiarity: 10, trust: 5, debt: 0, fear: 0 },
    evidenceRefs: [evidence.storyBeatMineBaishui],
    ...overrides,
  };
}

function doctrineRevise(overrides: Record<string, unknown> = {}) {
  return {
    op: 'doctrine.revise',
    npc: actors.ahe,
    revision: {
      revisionId: 'doctrine.ahe.v2',
      basedOnRevisionId: 'doctrine.ahe.v1',
      doctrineRef: 'doctrine.ahe',
      evidenceRefs: [evidence.aheDeath],
      summary: '夜渡不再接。',
    },
    ...overrides,
  };
}

function scheduleCreate(overrides: Record<string, unknown> = {}) {
  return {
    op: 'schedule.create',
    scheduleId: 'schedule.find-changqi',
    dueTick: 120,
    actor: actors.wanqiao,
    intent: {
      summary: '派人沿柳坡找人。',
      rationale: '常七没有按时送药。',
      knowledgeRefs: [evidence.wanqiaoPatrol],
    },
    ...overrides,
  };
}

function activityObserve(overrides: Record<string, unknown> = {}) {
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

function populationTransition(overrides: Record<string, unknown> = {}) {
  return {
    op: 'population.transition',
    cohort: {
      cohortId: 'baishui-town.residents',
      actor: actors.populace,
      location: town,
    },
    expectedRevision: 4,
    births: '1',
    deaths: '0',
    arrivals: '0',
    departures: '0',
    ...overrides,
  };
}

describe('static world mutation validation', () => {
  it('accepts a valid first-slice operation mix', () => {
    const cases: Array<[WorldActorRef, WorldMutationProgramV1]> = [
      [actors.wanqiao, makeProgram([transfer(foothillHerb, wanqiaoHerb)])],
      [actors.player, makeProgram([cacheClaim()])],
      [actors.populace, makeProgram([populationTransition()])],
      [actors.ahe, makeProgram([relationUpsert()])],
      [actors.ahe, makeProgram([doctrineRevise()])],
      [actors.changqi, makeProgram([npcTerminal()])],
      [actors.changqi, makeProgram([npcMove()])],
      [
        actors.world,
        makeProgram([
          npcTerminal({
            evidenceRefs: [{ source: 'content', refId: 'TN_YUE_01' }],
          }),
        ]),
      ],
      [actors.wanqiao, makeProgram([scheduleCreate()])],
      [actors.world, makeProgram([activityObserve()])],
      [
        actors.world,
        makeProgram([
          { op: 'assert.worldRevision', expectedRevision: 7 },
          {
            op: 'stock.grow',
            stock: herbAtFoothill,
            growthRuleId: 'growth.baijie-root.spring.foothill',
            amount: '2',
          },
          transfer(foothillHerb, wanqiaoHerb, { reason: 'harvest' }),
          populationTransition(),
          cacheCreate(),
          cacheClaim(),
          cacheDecay(),
          npcMove(),
          npcTerminal(),
          relationUpsert(),
          doctrineRevise(),
          scheduleCreate(),
          activityObserve(),
        ]),
      ],
    ];
    for (const [actor, program] of cases) {
      const result = validate({ actor, program });
      if (!result.ok) {
        throw new Error(
          `${actor.kind}:${actor.id}: ${result.rejection.message}`,
        );
      }
      expect(result.program.ops.length).toBe(program.ops.length);
    }
  });

  it('rejects malformed or unknown programs', () => {
    const invalidPrograms: unknown[] = [
      { version: 1, kind: 'world.mutation.program', ops: [] },
      {
        version: 1,
        kind: 'world.mutation.program',
        ops: [{ op: 'stock.set', amount: '1' }],
      },
      {
        version: 1,
        kind: 'world.mutation.program',
        ops: [{ op: 'assert.worldRevision', expectedRevision: 7, extra: true }],
      },
      rawProgram([transfer(foothillHerb, wanqiaoHerb, { amount: '0' })]),
      rawProgram(
        Array.from({ length: 65 }, () => ({
          op: 'assert.worldRevision',
          expectedRevision: 7,
        })),
      ),
    ];
    for (const program of invalidPrograms) {
      expectRejection(
        validate({ actor: actors.world, program }),
        'invalid_program',
      );
    }
  });

  it('rejects same-account, mismatched-resource and mint-to-burn endpoints in the IR', () => {
    const invalid = [
      transfer(foothillHerb, foothillHerb),
      transfer(foothillHerb, sandAccount),
      transfer(herbMint, herbBurn),
      transfer(herbBurn, foothillHerb),
      transfer(foothillHerb, herbMint),
    ];
    for (const op of invalid) {
      expectRejection(
        validate({ actor: actors.world, program: rawProgram([op]) }),
        'invalid_program',
      );
    }
  });

  it('rejects actor authority violations', () => {
    const cases: Array<[WorldActorRef, unknown, WorldSimulationRejectionCode]> =
      [
        [
          actors.player,
          makeProgram([transfer(ferryHerb, playerHerb)]),
          'unauthorized_actor',
        ],
        [
          actors.wanqiao,
          makeProgram([
            {
              op: 'stock.grow',
              stock: herbAtFoothill,
              growthRuleId: 'growth.baijie-root.spring.foothill',
              amount: '2',
            },
          ]),
          'unauthorized_actor',
        ],
        [
          actors.player,
          makeProgram([populationTransition()]),
          'unauthorized_actor',
        ],
        [actors.player, makeProgram([relationUpsert()]), 'unauthorized_actor'],
        [actors.player, makeProgram([scheduleCreate()]), 'unauthorized_actor'],
        [actors.wanqiao, makeProgram([cacheCreate()]), 'unauthorized_actor'],
        [
          actors.player,
          makeProgram([cacheClaim({ claimant: actors.wanqiao })]),
          'unauthorized_actor',
        ],
        [
          actors.ahe,
          makeProgram([doctrineRevise({ npc: actors.changqi })]),
          'unauthorized_actor',
        ],
        [
          { kind: 'npc', id: 'ghost' } as const,
          makeProgram([relationUpsert()]),
          'unknown_actor',
        ],
        [actors.wanqiao, makeProgram([npcTerminal()]), 'unauthorized_actor'],
        [actors.ahe, makeProgram([npcTerminal()]), 'unauthorized_actor'],
        [actors.changqi, makeProgram([cacheDecay()]), 'unauthorized_actor'],
        [actors.player, makeProgram([cacheDecay()]), 'unauthorized_actor'],
      ];
    for (const [actor, program, code] of cases) {
      expectRejection(validate({ actor, program }), code);
    }
  });

  it('rejects unknown resources, locations, items and closed ledger accounts', () => {
    const cases: Array<[WorldActorRef, unknown, WorldSimulationRejectionCode]> =
      [
        [
          actors.wanqiao,
          rawProgram([
            transfer(
              {
                resourceId: 'stone.spirit',
                account: { kind: 'location', location: foothill },
              },
              {
                resourceId: 'stone.spirit',
                account: { kind: 'actor', actor: actors.wanqiao },
              },
            ),
          ]),
          'unknown_resource',
        ],
        [
          actors.world,
          rawProgram([
            transfer(
              {
                resourceId: HERB,
                account: {
                  kind: 'location',
                  location: {
                    kind: 'area',
                    areaId: 'TN_YUE_01',
                    placeId: 'reed-berth',
                  },
                },
              },
              wanqiaoHerb,
            ),
          ]),
          'unknown_location',
        ],
        [
          actors.wanqiao,
          makeProgram([
            transfer(foothillHerb, {
              resourceId: HERB,
              account: { kind: 'external', externalId: 'external.unknown' },
            }),
          ]),
          'unknown_ledger_account',
        ],
        [
          actors.wanqiao,
          makeProgram([
            transfer(foothillHerb, {
              resourceId: HERB,
              account: { kind: 'escrow', escrowId: 'escrow.unknown' },
            }),
          ]),
          'unknown_ledger_account',
        ],
        [
          actors.wanqiao,
          makeProgram([
            transfer(foothillHerb, {
              resourceId: HERB,
              account: {
                kind: 'actor',
                actor: { kind: 'faction', id: 'ghost' },
              },
            }),
          ]),
          'unknown_ledger_account',
        ],
        [
          actors.changqi,
          makeProgram([
            cacheCreate({ items: [{ itemId: 'item.unknown', quantity: '1' }] }),
          ]),
          'unknown_item',
        ],
      ];
    for (const [actor, program, code] of cases) {
      expectRejection(validate({ actor, program }), code);
    }
  });

  it('rejects unknown terminal targets, locations and duplicate transitions', () => {
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([
          npcTerminal({ npc: { kind: 'npc', id: 'ghost' } }),
        ]),
      }),
      'unknown_actor',
    );
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([
          npcTerminal({
            location: {
              kind: 'area',
              areaId: 'TN_YUE_01',
              placeId: 'reed-berth',
            },
          }),
        ]),
      }),
      'unknown_location',
    );
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([npcTerminal(), npcTerminal()]),
      }),
      'duplicate_identifier',
    );
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([cacheDecay(), cacheDecay()]),
      }),
      'duplicate_identifier',
    );
  });

  it('validates NPC movement authority, locations, evidence and story limits', () => {
    const reedBerth = {
      kind: 'area',
      areaId: 'TN_YUE_01',
      placeId: 'reed-berth',
    } as const;
    const aheApprovedCatalog = makeCatalog({
      stewardedLocationsByActor: {
        'npc:ahe': [foothill, ferry],
      },
    });

    const protectedMove = validate({
      actor: actors.ahe,
      program: makeProgram([
        npcMove({
          npc: actors.ahe,
          evidenceRefs: [evidence.storyBeatMineBaishui],
        }),
      ]),
      catalog: aheApprovedCatalog,
    });
    expect(protectedMove.ok).toBe(true);
    expect(
      validate({
        actor: actors.world,
        program: makeProgram([npcMove()]),
      }).ok,
    ).toBe(true);

    const cases: Array<
      [WorldActorRef, unknown, WorldSimulationRejectionCode, unknown?]
    > = [
      [
        actors.world,
        makeProgram([npcMove({ npc: { kind: 'npc', id: 'ghost' } })]),
        'unknown_actor',
      ],
      [
        actors.world,
        makeProgram([npcMove({ fromLocation: reedBerth })]),
        'unknown_location',
      ],
      [
        actors.world,
        makeProgram([npcMove({ toLocation: reedBerth })]),
        'unknown_location',
      ],
      [actors.wanqiao, makeProgram([npcMove()]), 'unauthorized_actor'],
      [actors.ahe, makeProgram([npcMove()]), 'unauthorized_actor'],
      [
        actors.changqi,
        makeProgram([npcMove({ evidenceRefs: [evidence.aheDeath] })]),
        'evidence_unknown',
      ],
      [
        actors.world,
        makeProgram([npcMove(), npcMove()]),
        'duplicate_identifier',
      ],
      [
        actors.world,
        makeProgram([
          npcMove({
            npc: actors.ahe,
            evidenceRefs: [evidence.storyBeatMineBaishui],
          }),
        ]),
        'story_protected_actor',
        makeCatalog({ stewardedLocationsByActor: { 'npc:ahe': [foothill] } }),
      ],
      [
        actors.world,
        makeProgram([npcMove()]),
        'silent_location',
        makeCatalog({
          storyProtection: makeStoryProtection({ silentLocations: [ferry] }),
        }),
      ],
    ];
    for (const [actor, program, code, catalog] of cases) {
      expectRejection(validate({ actor, program, catalog }), code);
    }
  });

  it('rejects mint sources, non-destructible burn targets and disallowed reasons', () => {
    const cases: Array<[WorldActorRef, unknown, WorldSimulationRejectionCode]> =
      [
        [
          actors.world,
          makeProgram([transfer(herbMint, wanqiaoHerb)]),
          'mint_source_forbidden',
        ],
        [
          actors.wanqiao,
          makeProgram([transfer(sandAccount, sandBurn, { reason: 'upkeep' })]),
          'resource_not_destructible',
        ],
        [
          actors.wanqiao,
          makeProgram([
            transfer(foothillHerb, wanqiaoHerb, { reason: 'construction' }),
          ]),
          'transfer_reason_not_allowed',
        ],
        [
          actors.wanqiao,
          rawProgram([
            transfer(populationAccount, {
              resourceId: POPULATION,
              account: { kind: 'actor', actor: actors.huangfeng },
            }),
          ]),
          'resource_not_transferable',
        ],
      ];
    for (const [actor, program, code] of cases) {
      expectRejection(validate({ actor, program }), code);
    }
  });

  it('rejects invalid growth rules and caps', () => {
    const cases: Array<[unknown, WorldSimulationRejectionCode]> = [
      [
        {
          op: 'stock.grow',
          stock: herbAtFoothill,
          growthRuleId: 'growth.unknown',
          amount: '2',
        },
        'growth_rule_mismatch',
      ],
      [
        {
          op: 'stock.grow',
          stock: herbAtFerry,
          growthRuleId: 'growth.baijie-root.spring.foothill',
          amount: '2',
        },
        'growth_rule_mismatch',
      ],
      [
        {
          op: 'stock.grow',
          stock: herbAtFoothill,
          growthRuleId: 'growth.baijie-root.dormant.foothill',
          amount: '1',
        },
        'growth_rule_empty',
      ],
      [
        {
          op: 'stock.grow',
          stock: herbAtFoothill,
          growthRuleId: 'growth.baijie-root.spring.foothill',
          amount: '31',
        },
        'growth_rule_mismatch',
      ],
      [
        {
          op: 'stock.grow',
          stock: { location: foothill, resourceId: SAND },
          growthRuleId: 'growth.baijie-root.spring.foothill',
          amount: '1',
        },
        'resource_not_growth_capable',
      ],
    ];
    for (const [op, code] of cases) {
      expectRejection(
        validate({ actor: actors.world, program: makeProgram([op]) }),
        code,
      );
    }
  });

  it('accepts only world-proposed settlements of naturally growing stocks', () => {
    const settle = stockSettle();
    expect(
      validate({ actor: actors.world, program: makeProgram([settle]) }).ok,
    ).toBe(true);
    expect(
      validate({
        actor: actors.world,
        program: makeProgram([settle, stockSettle({ stock: herbAtFerry })]),
      }).ok,
    ).toBe(true);

    expectRejection(
      validate({ actor: actors.wanqiao, program: makeProgram([settle]) }),
      'unauthorized_actor',
    );

    const cases: Array<[unknown, WorldSimulationRejectionCode]> = [
      [
        stockSettle({
          stock: { location: foothill, resourceId: 'herb.unknown' },
        }),
        'unknown_resource',
      ],
      [
        stockSettle({
          stock: {
            location: { kind: 'area', areaId: 'TN_YUE_01', placeId: 'nowhere' },
            resourceId: HERB,
          },
        }),
        'unknown_location',
      ],
      [
        stockSettle({ stock: { location: foothill, resourceId: SAND } }),
        'resource_not_growth_capable',
      ],
    ];
    for (const [op, code] of cases) {
      expectRejection(
        validate({ actor: actors.world, program: makeProgram([op]) }),
        code,
      );
    }

    expectRejection(
      validate({
        actor: actors.world,
        program: rawProgram([stockSettle({ expectedRevision: -1 })]),
      }),
      'invalid_program',
    );

    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([settle, settle]),
      }),
      'duplicate_identifier',
    );
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([settle, stockSettle({ stock: herbAtFerry })]),
        budgets: {
          ...WORLD_SIMULATION_BUDGETS_V1,
          maxOpsPerKind: {
            ...WORLD_SIMULATION_BUDGETS_V1.maxOpsPerKind,
            'stock.settle': 1,
          },
        },
      }),
      'budget_exceeded',
    );
  });

  it('accepts only world-observed activities with registered places and evidence', () => {
    expect(
      validate({
        actor: actors.world,
        program: makeProgram([
          activityObserve(),
          activityObserve({
            activityId: 'activity.huangfeng.inspect-ferry-cargo-and-tax',
            location: ferry,
            summary: '巡山在白水渡石阶翻看药篓，只停在渡埠。',
          }),
        ]),
      }).ok,
    ).toBe(true);

    const silentCatalog = makeCatalog({
      storyProtection: makeStoryProtection({ silentLocations: [ferry] }),
    });
    const cases: Array<
      [WorldActorRef, unknown, WorldSimulationRejectionCode, unknown?]
    > = [
      [
        actors.huangfeng,
        makeProgram([activityObserve()]),
        'unauthorized_actor',
      ],
      [actors.ahe, makeProgram([activityObserve()]), 'unauthorized_actor'],
      [
        actors.world,
        makeProgram([
          activityObserve({
            location: {
              kind: 'area',
              areaId: 'TN_YUE_01',
              placeId: 'reed-berth',
            },
          }),
        ]),
        'unknown_location',
      ],
      [
        actors.world,
        makeProgram([
          activityObserve({
            evidenceRefs: [{ source: 'proposal', refId: 'proposal.001' }],
          }),
        ]),
        'evidence_invalid_source',
      ],
      [
        actors.world,
        makeProgram([
          activityObserve({
            evidenceRefs: [evidence.wanqiaoPatrol, evidence.wanqiaoPatrol],
          }),
        ]),
        'evidence_duplicate',
      ],
    ];
    for (const [actor, program, code, catalog] of cases) {
      expectRejection(validate({ actor, program, catalog }), code);
    }

    const publicSilent = validate({
      actor: actors.world,
      program: makeProgram([activityObserve({ location: ferry })]),
      catalog: silentCatalog,
    });
    expect(publicSilent.ok).toBe(true);
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([
          activityObserve({ location: ferry, category: 'custom' }),
        ]),
        catalog: silentCatalog,
      }),
      'silent_location',
    );
    expect(
      validate({
        actor: actors.world,
        program: makeProgram([activityObserve({ category: 'custom' })]),
      }).ok,
    ).toBe(true);

    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([activityObserve(), activityObserve()]),
      }),
      'duplicate_identifier',
    );
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([
          activityObserve(),
          activityObserve({ activityId: 'activity.huangfeng.horn-call' }),
        ]),
        budgets: {
          ...WORLD_SIMULATION_BUDGETS_V1,
          maxOpsPerKind: {
            ...WORLD_SIMULATION_BUDGETS_V1.maxOpsPerKind,
            'activity.observe': 1,
          },
        },
      }),
      'budget_exceeded',
    );
    for (const op of [
      activityObserve({ summary: '' }),
      activityObserve({ category: 'raid' }),
      activityObserve({ activityId: '' }),
      activityObserve({ evidenceRefs: [] }),
      activityObserve({ expectedRevision: 1 }),
    ]) {
      expectRejection(
        validate({ actor: actors.world, program: rawProgram([op]) }),
        'invalid_program',
      );
    }
  });

  it('enforces operation, per-resource and cache-item budgets', () => {
    const nineCaches = Array.from({ length: 9 }, (_, index) =>
      cacheCreate({
        cacheId: `cache.budget.${index}`,
        sourceActor: actors.wanqiao,
      }),
    );
    expectRejection(
      validate({
        actor: actors.wanqiao,
        program: makeProgram(nineCaches),
      }),
      'budget_exceeded',
    );

    const twoTransfers = makeProgram([
      transfer(foothillHerb, wanqiaoHerb, { amount: '4' }),
      transfer(foothillHerb, wanqiaoHerb, { amount: '4' }),
    ]);
    expectRejection(
      validate({
        actor: actors.wanqiao,
        program: twoTransfers,
        budgets: {
          ...WORLD_SIMULATION_BUDGETS_V1,
          maxResourceDeltaPerProgram: '5',
        },
      }),
      'budget_exceeded',
    );

    expectRejection(
      validate({
        actor: actors.wanqiao,
        program: twoTransfers,
        budgets: {
          ...WORLD_SIMULATION_BUDGETS_V1,
          maxOpsPerKind: {
            ...WORLD_SIMULATION_BUDGETS_V1.maxOpsPerKind,
            'stock.transfer': 1,
          },
        },
      }),
      'budget_exceeded',
    );

    expectRejection(
      validate({
        actor: actors.changqi,
        program: makeProgram([cacheCreate()]),
        budgets: {
          ...WORLD_SIMULATION_BUDGETS_V1,
          maxCacheItemsPerProgram: 2,
        },
      }),
      'budget_exceeded',
    );

    const nineTerminals = Array.from({ length: 9 }, (_, index) =>
      npcTerminal({ npc: { kind: 'npc', id: `npc.${index}` } }),
    );
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram(nineTerminals),
      }),
      'budget_exceeded',
    );

    const nineMoves = Array.from({ length: 9 }, (_, index) =>
      npcMove({ npc: { kind: 'npc', id: `npc.${index}` } }),
    );
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram(nineMoves),
      }),
      'budget_exceeded',
    );

    expectRejection(
      validate({
        actor: actors.wanqiao,
        program: makeProgram([transfer(foothillHerb, wanqiaoHerb)]),
        budgets: {
          ...WORLD_SIMULATION_BUDGETS_V1,
          maxResourceDeltaPerProgram: 'not-an-amount' as never,
        },
      }),
      'invalid_validation_input',
    );
  });

  it('enforces story protection for protected actors and silent locations', () => {
    const silentCatalog = makeCatalog({
      storyProtection: makeStoryProtection({ silentLocations: [ferry, town] }),
    });
    const cases: Array<
      [WorldActorRef, unknown, WorldSimulationRejectionCode, unknown?]
    > = [
      [
        actors.ahe,
        makeProgram([cacheCreate({ sourceActor: actors.ahe })]),
        'story_protected_actor',
      ],
      [
        actors.ahe,
        makeProgram([cacheClaim({ claimant: actors.ahe })]),
        'story_protected_actor',
      ],
      [
        actors.world,
        makeProgram([transfer(aheHerb, wanqiaoHerb, { reason: 'trade' })]),
        'story_protected_actor',
      ],
      [
        actors.huangfeng,
        makeProgram([transfer(ferryHerb, huangfengHerb)]),
        'silent_location',
        silentCatalog,
      ],
      [
        actors.huangfeng,
        makeProgram([
          cacheCreate({ location: ferry, sourceActor: actors.huangfeng }),
        ]),
        'silent_location',
        silentCatalog,
      ],
      [
        actors.populace,
        makeProgram([populationTransition()]),
        'silent_location',
        silentCatalog,
      ],
      [
        actors.world,
        makeProgram([npcTerminal({ npc: actors.ahe })]),
        'story_protected_actor',
      ],
      [
        actors.ahe,
        makeProgram([
          npcTerminal({
            npc: actors.ahe,
            evidenceRefs: [evidence.storyBeatMineBaishui],
          }),
        ]),
        'story_protected_actor',
      ],
      [
        actors.world,
        makeProgram([npcTerminal({ location: ferry })]),
        'silent_location',
        silentCatalog,
      ],
    ];
    for (const [actor, program, code, catalog] of cases) {
      expectRejection(validate({ actor, program, catalog }), code);
    }

    const voluntary = validate({
      actor: actors.ahe,
      program: makeProgram([
        transfer(aheHerb, wanqiaoHerb, { reason: 'trade' }),
      ]),
    });
    expect(voluntary.ok).toBe(true);
  });

  it('keeps the silent-zone exception narrow for approved moves and world harvests', () => {
    const silentCatalog = makeCatalog({
      storyProtection: makeStoryProtection({ silentLocations: [ferry] }),
      stewardedLocationsByActor: {
        'npc:ahe': [foothill, ferry],
        'faction:wanqiao': [foothill],
        'faction:huangfeng': [ferry],
        'aggregate:baishui-town-populace': [town],
      },
    });
    const approvedSilentMove = validate({
      actor: actors.ahe,
      program: makeProgram([
        npcMove({
          npc: actors.ahe,
          toLocation: ferry,
          evidenceRefs: [evidence.storyBeatMineBaishui],
        }),
      ]),
      catalog: silentCatalog,
    });
    expect(approvedSilentMove.ok).toBe(true);

    const cases: Array<
      [WorldActorRef, unknown, WorldSimulationRejectionCode, unknown?]
    > = [
      [
        actors.ahe,
        makeProgram([
          npcMove({
            npc: actors.ahe,
            toLocation: ferry,
            evidenceRefs: [evidence.storyBeatMineBaishui],
          }),
        ]),
        'story_protected_actor',
        makeCatalog({
          storyProtection: makeStoryProtection({ silentLocations: [ferry] }),
          stewardedLocationsByActor: { 'npc:ahe': [foothill] },
        }),
      ],
      [
        actors.world,
        makeProgram([npcMove({ npc: actors.changqi, toLocation: ferry })]),
        'silent_location',
        silentCatalog,
      ],
      [
        actors.world,
        makeProgram([transfer(ferryHerb, townHerb, { reason: 'transport' })]),
        'silent_location',
        silentCatalog,
      ],
      [
        actors.huangfeng,
        makeProgram([transfer(ferryHerb, townHerb, { reason: 'harvest' })]),
        'silent_location',
        silentCatalog,
      ],
      [
        actors.world,
        makeProgram([transfer(townHerb, ferryHerb, { reason: 'harvest' })]),
        'silent_location',
        silentCatalog,
      ],
      [
        actors.world,
        makeProgram([populationTransition()]),
        'silent_location',
        makeCatalog({
          storyProtection: makeStoryProtection({ silentLocations: [town] }),
        }),
      ],
    ];
    for (const [actor, program, code, catalog] of cases) {
      expectRejection(validate({ actor, program, catalog }), code);
    }

    const worldHarvestOut = validate({
      actor: actors.world,
      program: makeProgram([transfer(ferryHerb, townHerb)]),
      catalog: silentCatalog,
    });
    expect(worldHarvestOut.ok).toBe(true);
    const worldHarvestToActor = validate({
      actor: actors.world,
      program: makeProgram([transfer(ferryHerb, wanqiaoHerb)]),
      catalog: silentCatalog,
    });
    expect(worldHarvestToActor.ok).toBe(true);
  });

  it('rejects evidence the actor cannot know and decisions used as evidence', () => {
    const unknownEvidence = [
      { source: 'observation', refId: 'obs.never-seen' },
    ];
    const cases: Array<[WorldActorRef, unknown, WorldSimulationRejectionCode]> =
      [
        [
          actors.ahe,
          makeProgram([relationUpsert({ evidenceRefs: unknownEvidence })]),
          'evidence_unknown',
        ],
        [
          actors.ahe,
          makeProgram([
            relationUpsert({
              evidenceRefs: [{ source: 'proposal', refId: 'proposal.001' }],
            }),
          ]),
          'evidence_invalid_source',
        ],
        [
          actors.ahe,
          makeProgram([
            relationUpsert({
              evidenceRefs: [
                evidence.storyBeatMineBaishui,
                evidence.storyBeatMineBaishui,
              ],
            }),
          ]),
          'evidence_duplicate',
        ],
        [
          actors.ahe,
          makeProgram([
            doctrineRevise({
              revision: {
                revisionId: 'doctrine.ahe.v2',
                basedOnRevisionId: 'doctrine.ahe.v1',
                doctrineRef: 'doctrine.ahe',
                evidenceRefs: unknownEvidence,
                summary: '无根据的修订。',
              },
            }),
          ]),
          'evidence_unknown',
        ],
        [
          actors.wanqiao,
          makeProgram([
            scheduleCreate({
              intent: {
                summary: '无根据的日程。',
                rationale: '不知道。',
                knowledgeRefs: [
                  { source: 'observation', refId: 'obs.unknown' },
                ],
              },
            }),
          ]),
          'evidence_unknown',
        ],
        [
          actors.changqi,
          makeProgram([npcTerminal({ evidenceRefs: unknownEvidence })]),
          'evidence_unknown',
        ],
        [
          actors.changqi,
          makeProgram([
            npcTerminal({
              evidenceRefs: [{ source: 'proposal', refId: 'proposal.001' }],
            }),
          ]),
          'evidence_invalid_source',
        ],
        [
          actors.changqi,
          makeProgram([
            npcTerminal({
              evidenceRefs: [evidence.changqiDebt, evidence.changqiDebt],
            }),
          ]),
          'evidence_duplicate',
        ],
      ];
    for (const [actor, program, code] of cases) {
      expectRejection(validate({ actor, program }), code);
    }
  });

  it('verifies a supplied program hash with the host hasher', () => {
    const program = makeProgram([transfer(foothillHerb, wanqiaoHerb)]);
    const hash = programHash(program);
    expect(
      validate({
        actor: actors.wanqiao,
        program,
        programHash: hash,
        hasher: testHasher,
      }).ok,
    ).toBe(true);
    expectRejection(
      validate({
        actor: actors.wanqiao,
        program,
        programHash: `sha256:${'f'.repeat(64)}`,
        hasher: testHasher,
      }),
      'hash_mismatch',
    );
    expectRejection(
      validate({ actor: actors.wanqiao, program, programHash: hash }),
      'invalid_validation_input',
    );
  });

  it('rejects inconsistent catalogs', () => {
    const badCatalog = makeCatalog({
      growthRules: [
        {
          version: 1,
          growthRuleId: 'growth.bad',
          resourceId: HERB,
          location: { kind: 'area', areaId: 'TN_YUE_01', placeId: 'nowhere' },
          amountPerWorldDay: '1',
          maxAmountPerApplication: '1',
        },
      ],
    });
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([
          { op: 'assert.worldRevision', expectedRevision: 7 },
        ]),
        catalog: badCatalog,
      }),
      'invalid_catalog',
    );
    expectRejection(
      validate({
        actor: actors.world,
        program: makeProgram([
          { op: 'assert.worldRevision', expectedRevision: 7 },
        ]),
        catalog: makeCatalog({
          storyProtection: makeStoryProtection({
            protectedActors: [{ kind: 'npc', id: 'ghost' }],
          }),
        }),
      }),
      'invalid_catalog',
    );
  });

  it('is deterministic for identical programs', () => {
    const program = makeProgram([populationTransition()]);
    const left = validate({ actor: actors.populace, program });
    const right = validate({ actor: actors.populace, program });
    expect(left).toEqual(right);
  });
});
