import { describe, expect, it } from 'vitest';

import * as publicWorldSimulation from '../public/world-simulation.js';
import { worldMutationProgramHashInput } from './canonical.js';
import {
  WORLD_MUTATION_OP_KINDS,
  WorldActivityObserveOperationSchema,
  WorldMutationProgramV1Schema,
  WorldNpcMoveOperationSchema,
  WorldStockSettleOperationSchema,
} from './program.js';

const ferry = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-ferry',
} as const;
const town = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-town',
} as const;
const playerId = '2f0c4b7a-0d1e-4a6f-8b2c-9d3e5f607182';

const herbAtFerry = { location: ferry, resourceId: 'herb.baishui' };
const ferryHerbAccount = {
  resourceId: 'herb.baishui',
  account: { kind: 'location', location: ferry },
} as const;
const townHerbAccount = {
  resourceId: 'herb.baishui',
  account: { kind: 'location', location: town },
} as const;
const townPopulationAccount = {
  resourceId: 'population.baishui-town',
  account: { kind: 'location', location: town },
} as const;
const mintedHerbAccount = {
  resourceId: 'herb.baishui',
  account: { kind: 'mint' },
} as const;
const burnedHerbAccount = {
  resourceId: 'herb.baishui',
  account: { kind: 'burn' },
} as const;

const validOps = [
  { op: 'assert.worldRevision', expectedRevision: 4 },
  { op: 'assert.stockRevision', stock: herbAtFerry, expectedRevision: 2 },
  { op: 'assert.stockAtLeast', stock: herbAtFerry, amount: '10' },
  {
    op: 'assert.cacheAvailable',
    cacheId: 'cache.reed-boat',
    expectedRevision: 1,
  },
  {
    op: 'stock.grow',
    stock: herbAtFerry,
    growthRuleId: 'growth.baishui-reed',
    amount: '100',
  },
  { op: 'stock.settle', stock: herbAtFerry, expectedRevision: 2 },
  {
    op: 'stock.transfer',
    from: ferryHerbAccount,
    to: townHerbAccount,
    amount: '25',
    reason: 'harvest',
  },
  {
    op: 'population.transition',
    cohort: {
      cohortId: 'cohort.baishui-town',
      actor: { kind: 'aggregate', id: 'baishui-town-populace' },
      location: town,
    },
    expectedRevision: 3,
    births: '1',
    deaths: '0',
    arrivals: '2',
    departures: '0',
  },
  {
    op: 'cache.create',
    cacheId: 'cache.simulated-npc',
    location: ferry,
    sourceActor: { kind: 'npc', id: 'sim-npc.baishui' },
    items: [{ itemId: 'item.herb.baishui', quantity: '3' }],
  },
  {
    op: 'cache.claim',
    cacheId: 'cache.reed-boat',
    expectedRevision: 2,
    claimant: { kind: 'player', id: playerId },
  },
  {
    op: 'cache.decay',
    cacheId: 'cache.reed-boat',
    expectedRevision: 3,
    reason: 'unclaimed-timeout',
  },
  {
    op: 'npc.move',
    npc: { kind: 'npc', id: 'ahe' },
    expectedRevision: 2,
    fromLocation: ferry,
    toLocation: town,
    reason: 'morning-ferry-route',
    evidenceRefs: [{ source: 'content', refId: 'schedule.ahe.morning-ferry' }],
  },
  {
    op: 'npc.terminal',
    npc: { kind: 'npc', id: 'sim-npc.baishui' },
    expectedRevision: 1,
    fromStatus: 'active',
    toStatus: 'dead',
    location: ferry,
    cause: 'patrol-disturbance-slope-fall',
    evidenceRefs: [{ source: 'observation', refId: 'obs.slope-fall' }],
  },
  {
    op: 'relation.upsert',
    npc: { kind: 'npc', id: 'ahe' },
    player: { kind: 'player', id: playerId },
    expectedRevision: 1,
    scores: { familiarity: 1, trust: 2, debt: 0, fear: 0 },
    evidenceRefs: [{ source: 'story-beat', refId: 'mine-departure' }],
  },
  {
    op: 'doctrine.revise',
    npc: { kind: 'npc', id: 'ahe' },
    revision: {
      revisionId: 'doctrine.ahe.v2',
      basedOnRevisionId: 'doctrine.ahe.v1',
      doctrineRef: 'doctrine.ahe',
      evidenceRefs: [{ source: 'observation', refId: 'obs.night-ferry' }],
      summary: '不再接夜渡。',
    },
  },
  {
    op: 'schedule.create',
    scheduleId: 'schedule.next-ferry',
    dueTick: 120,
    actor: { kind: 'faction', id: 'wanqiao' },
    intent: {
      summary: '安排下一班渡船',
      rationale: '白水渡需要按时补货。',
      knowledgeRefs: [],
    },
  },
  {
    op: 'activity.observe',
    activityId: 'activity.baishui-town.dawn-ferry',
    location: town,
    category: 'ferry',
    summary: '镇渡天亮开船，横渡到白水渡。',
    evidenceRefs: [{ source: 'content', refId: 'town-ferry' }],
  },
];

function programWith(ops: unknown[]) {
  return {
    version: 1,
    kind: 'world.mutation.program',
    ops,
  };
}

describe('world mutation program', () => {
  it('parses every first-slice operation in one strict versioned program', () => {
    const parsed = WorldMutationProgramV1Schema.parse(programWith(validOps));
    expect(parsed.version).toBe(1);
    expect(parsed.kind).toBe('world.mutation.program');
    expect(parsed.ops).toHaveLength(validOps.length);
    expect(parsed.ops.map((op) => op.op).sort()).toEqual(
      [...WORLD_MUTATION_OP_KINDS].sort(),
    );
    expect(parsed.ops.map((op) => op.op)).toEqual([
      'assert.worldRevision',
      'assert.stockRevision',
      'assert.stockAtLeast',
      'assert.cacheAvailable',
      'stock.grow',
      'stock.settle',
      'stock.transfer',
      'population.transition',
      'cache.create',
      'cache.claim',
      'cache.decay',
      'npc.move',
      'npc.terminal',
      'relation.upsert',
      'doctrine.revise',
      'schedule.create',
      'activity.observe',
    ]);
  });

  it('rejects unknown versions, unknown operations and arbitrary fields', () => {
    for (const invalid of [
      { ...programWith(validOps), version: 2 },
      { ...programWith(validOps), extra: true },
      programWith([]),
      programWith([{ op: 'sql.execute', sql: 'DELETE FROM worlds' }]),
      programWith([{ op: 'insert', table: 'wanjiedaoyou_cultivators' }]),
      programWith([
        {
          op: 'assert.worldRevision',
          expectedRevision: 1,
          source: 'return true',
        },
      ]),
      programWith([
        {
          op: 'stock.grow',
          stock: herbAtFerry,
          growthRuleId: 'growth.baishui-reed',
          amount: '1',
          field: 'amount',
        },
      ]),
    ]) {
      expect(() => WorldMutationProgramV1Schema.parse(invalid)).toThrow();
    }
  });

  it('bounds operation count and mutation amounts', () => {
    const assertOp = { op: 'assert.worldRevision', expectedRevision: 1 };
    expect(() =>
      WorldMutationProgramV1Schema.parse(
        programWith(Array.from({ length: 65 }, () => assertOp)),
      ),
    ).toThrow();
    for (const amount of ['0', '1000000000000000', '-1', '1.5']) {
      expect(() =>
        WorldMutationProgramV1Schema.parse(
          programWith([
            {
              op: 'stock.grow',
              stock: herbAtFerry,
              growthRuleId: 'growth.baishui-reed',
              amount,
            },
          ]),
        ),
      ).toThrow();
    }
  });

  it('rejects transfers that break resource-scoped ledger account identity', () => {
    for (const transfer of [
      {
        op: 'stock.transfer',
        from: ferryHerbAccount,
        to: townPopulationAccount,
        amount: '1',
        reason: 'transport',
      },
      {
        op: 'stock.transfer',
        from: ferryHerbAccount,
        to: ferryHerbAccount,
        amount: '1',
        reason: 'transport',
      },
      {
        op: 'stock.transfer',
        from: burnedHerbAccount,
        to: townHerbAccount,
        amount: '1',
        reason: 'upkeep',
      },
      {
        op: 'stock.transfer',
        from: ferryHerbAccount,
        to: mintedHerbAccount,
        amount: '1',
        reason: 'transport',
      },
      {
        op: 'stock.transfer',
        from: mintedHerbAccount,
        to: burnedHerbAccount,
        amount: '1',
        reason: 'upkeep',
      },
      {
        op: 'stock.transfer',
        from: ferryHerbAccount,
        to: { resourceId: 'herb.baishui', account: { kind: 'vault' } },
        amount: '1',
        reason: 'transport',
      },
      {
        op: 'stock.transfer',
        from: ferryHerbAccount,
        to: {
          ...townHerbAccount,
          account: { ...townHerbAccount.account, extra: true },
        },
        amount: '1',
        reason: 'transport',
      },
      {
        op: 'stock.transfer',
        from: ferryHerbAccount,
        to: townHerbAccount,
        amount: '1',
        reason: 'teleport',
      },
    ]) {
      expect(() =>
        WorldMutationProgramV1Schema.parse(programWith([transfer])),
      ).toThrow();
    }
  });

  it('requires a real population transition within bounds', () => {
    const cohort = {
      cohortId: 'cohort.baishui-town',
      actor: { kind: 'aggregate', id: 'baishui-town-populace' },
      location: town,
    };
    expect(() =>
      WorldMutationProgramV1Schema.parse(
        programWith([
          {
            op: 'population.transition',
            cohort,
            expectedRevision: 0,
            births: '0',
            deaths: '0',
            arrivals: '0',
            departures: '0',
          },
        ]),
      ),
    ).toThrow();
    expect(() =>
      WorldMutationProgramV1Schema.parse(
        programWith([
          {
            op: 'population.transition',
            cohort,
            expectedRevision: 0,
            births: '1000000000000000',
            deaths: '0',
            arrivals: '0',
            departures: '0',
          },
        ]),
      ),
    ).toThrow();
  });

  it('rejects empty, duplicated or world-sourced cache contents', () => {
    for (const cache of [
      {
        op: 'cache.create',
        cacheId: 'cache.empty',
        location: ferry,
        sourceActor: { kind: 'npc', id: 'sim-npc.baishui' },
        items: [],
      },
      {
        op: 'cache.create',
        cacheId: 'cache.duplicate',
        location: ferry,
        sourceActor: { kind: 'npc', id: 'sim-npc.baishui' },
        items: [
          { itemId: 'item.herb.baishui', quantity: '1' },
          { itemId: 'item.herb.baishui', quantity: '2' },
        ],
      },
      {
        op: 'cache.create',
        cacheId: 'cache.world',
        location: ferry,
        sourceActor: { kind: 'world', id: 'world.main' },
        items: [{ itemId: 'item.herb.baishui', quantity: '1' }],
      },
      {
        op: 'cache.claim',
        cacheId: 'cache.world',
        expectedRevision: 0,
        claimant: { kind: 'world', id: 'world.main' },
      },
    ]) {
      expect(() =>
        WorldMutationProgramV1Schema.parse(programWith([cache])),
      ).toThrow();
    }
  });

  it('rejects relation and doctrine references without bounded evidence', () => {
    for (const op of [
      {
        op: 'relation.upsert',
        npc: { kind: 'npc', id: 'ahe' },
        player: { kind: 'player', id: playerId },
        expectedRevision: 0,
        scores: { familiarity: 0, trust: 0, debt: 0, fear: 1_000_001 },
        evidenceRefs: [],
      },
      {
        op: 'doctrine.revise',
        npc: { kind: 'npc', id: 'ahe' },
        revision: {
          revisionId: 'doctrine.ahe.v2',
          basedOnRevisionId: 'doctrine.ahe.v2',
          doctrineRef: 'doctrine.ahe',
          evidenceRefs: [],
          summary: '无据变更。',
        },
      },
    ]) {
      expect(() =>
        WorldMutationProgramV1Schema.parse(programWith([op])),
      ).toThrow();
    }
  });

  it('rejects unbounded terminal and decay operations', () => {
    const terminal = {
      op: 'npc.terminal',
      npc: { kind: 'npc', id: 'sim-npc.baishui' },
      expectedRevision: 1,
      fromStatus: 'active',
      toStatus: 'dead',
      location: ferry,
      cause: 'patrol-disturbance-slope-fall',
      evidenceRefs: [{ source: 'observation', refId: 'obs.slope-fall' }],
    };
    const decay = {
      op: 'cache.decay',
      cacheId: 'cache.reed-boat',
      expectedRevision: 1,
      reason: 'unclaimed-timeout',
    };
    for (const op of [
      { ...terminal, toStatus: 'missing' },
      { ...terminal, fromStatus: 'dead' },
      { ...terminal, npc: { kind: 'faction', id: 'wanqiao' } },
      { ...terminal, evidenceRefs: [] },
      { ...terminal, evidenceRefs: [{ source: 'sql', refId: 'x' }] },
      { ...terminal, cause: '' },
      { ...terminal, sql: 'DELETE FROM worlds' },
      { ...decay, reason: 'vaporized' },
      { ...decay, expectedRevision: -1 },
      { ...decay, extra: true },
    ]) {
      expect(() =>
        WorldMutationProgramV1Schema.parse(programWith([op])),
      ).toThrow();
    }
  });

  it('requires distinct locations and bounded movement evidence', () => {
    const move = {
      op: 'npc.move',
      npc: { kind: 'npc', id: 'ahe' },
      expectedRevision: 2,
      fromLocation: ferry,
      toLocation: town,
      reason: 'morning-ferry-route',
      evidenceRefs: [
        { source: 'content', refId: 'schedule.ahe.morning-ferry' },
      ],
    };
    expect(WorldNpcMoveOperationSchema.parse(move)).toEqual(move);
    const nodeMove = {
      ...move,
      fromLocation: { kind: 'node', nodeId: 'node.baishui-ferry' },
      toLocation: { kind: 'node', nodeId: 'node.foothill-pavilion' },
    };
    expect(WorldNpcMoveOperationSchema.parse(nodeMove)).toEqual(nodeMove);
    for (const op of [
      { ...move, toLocation: ferry },
      {
        ...move,
        toLocation: {
          kind: 'area',
          placeId: ferry.placeId,
          areaId: ferry.areaId,
        },
      },
      { ...move, npc: { kind: 'faction', id: 'huangfeng' } },
      { ...move, expectedRevision: -1 },
      { ...move, expectedRevision: 1.5 },
      {
        ...move,
        fromLocation: { kind: 'node', nodeId: 'node.baishui-ferry', x: 1 },
      },
      { ...move, fromLocation: { kind: 'map', placeId: 'baishui-ferry' } },
      { ...move, reason: '' },
      { ...move, reason: '   ' },
      { ...move, reason: 'patrol route' },
      { ...move, reason: 'x'.repeat(97) },
      { ...move, evidenceRefs: [] },
      {
        ...move,
        evidenceRefs: Array.from({ length: 17 }, (_, index) => ({
          source: 'content',
          refId: `schedule.ahe.${index}`,
        })),
      },
      { ...move, evidenceRefs: [{ source: 'sql', refId: 'ref' }] },
      { ...move, evidenceRefs: [{ source: 'content' }] },
      { ...move, evidenceRefs: [{ source: 'content', refId: 'ref', x: 1 }] },
      { ...move, extra: true },
      { ...move, op: 'npc.teleport' },
      { ...move, toLocation: undefined },
      { ...move, reason: undefined },
    ]) {
      expect(() =>
        WorldMutationProgramV1Schema.parse(programWith([op])),
      ).toThrow();
    }
  });

  it('exposes NPC movement schemas from the public entrypoint', () => {
    expect(publicWorldSimulation.WorldNpcMoveOperationSchema).toBe(
      WorldNpcMoveOperationSchema,
    );
    expect(
      publicWorldSimulation.WorldNpcMovedFactSchema.safeParse({
        kind: 'npc.moved',
        npc: { kind: 'npc', id: 'ahe' },
        fromLocation: ferry,
        toLocation: town,
        reason: 'morning-ferry-route',
        evidenceRefs: [
          { source: 'content', refId: 'schedule.ahe.morning-ferry' },
        ],
      }).success,
    ).toBe(true);
  });

  it('accepts a strict stock settlement op and canonicalizes its hash input', () => {
    const settle = {
      op: 'stock.settle',
      stock: herbAtFerry,
      expectedRevision: 2,
    };
    expect(WorldStockSettleOperationSchema.parse(settle)).toEqual(settle);
    expect(publicWorldSimulation.WorldStockSettleOperationSchema).toBe(
      WorldStockSettleOperationSchema,
    );
    expect(
      worldMutationProgramHashInput(
        WorldMutationProgramV1Schema.parse(programWith([settle])),
      ),
    ).toBe(
      '{"kind":"world.mutation.program","ops":[{"expectedRevision":2,"op":"stock.settle","stock":{"location":{"areaId":"TN_YUE_01","kind":"area","placeId":"baishui-ferry"},"resourceId":"herb.baishui"}}],"version":1}',
    );
    for (const op of [
      { ...settle, amount: '1' },
      { ...settle, reason: 'harvest' },
      { ...settle, expectedRevision: -1 },
      { ...settle, stock: undefined },
      { ...settle, extra: true },
      { ...settle, stock: { resourceId: 'herb.baishui' } },
    ]) {
      expect(() =>
        WorldMutationProgramV1Schema.parse(programWith([op])),
      ).toThrow();
    }
  });

  it('accepts a strict world-only activity observation and trims its summary', () => {
    const observe = {
      op: 'activity.observe',
      activityId: 'activity.huangfeng.patrol-foothill-slope',
      location: ferry,
      category: 'patrol',
      summary: '  巡山沿柳坡与石阶走动，看见采药人先驱离再查货。  ',
      evidenceRefs: [
        { source: 'content', refId: 'TN_YUE_01' },
        { source: 'content', refId: 'foothill-pavilion' },
      ],
    };
    const parsed = WorldActivityObserveOperationSchema.parse(observe);
    expect(parsed.summary).toBe(
      '巡山沿柳坡与石阶走动，看见采药人先驱离再查货。',
    );
    expect(publicWorldSimulation.WorldActivityObserveOperationSchema).toBe(
      WorldActivityObserveOperationSchema,
    );
    for (const op of [
      { ...observe, category: 'raid' },
      { ...observe, category: undefined },
      { ...observe, summary: '   ' },
      { ...observe, summary: 'x'.repeat(281) },
      { ...observe, evidenceRefs: [] },
      {
        ...observe,
        evidenceRefs: Array.from({ length: 17 }, (_, index) => ({
          source: 'content',
          refId: `ref.${index}`,
        })),
      },
      { ...observe, evidenceRefs: [{ source: 'sql', refId: 'x' }] },
      { ...observe, activityId: '' },
      { ...observe, activityId: 'activity with space' },
      { ...observe, location: { kind: 'map', placeId: 'baishui-ferry' } },
      { ...observe, actor: { kind: 'world', id: 'world.baishui' } },
      { ...observe, expectedRevision: 0 },
      { ...observe, extra: true },
      { ...observe, op: 'activity.teleport' },
    ]) {
      expect(() =>
        WorldMutationProgramV1Schema.parse(programWith([op])),
      ).toThrow();
    }
  });

  it('rejects invalid schedule and assertion revisions', () => {
    for (const op of [
      {
        op: 'schedule.create',
        scheduleId: 'schedule.next-ferry',
        dueTick: -1,
        actor: { kind: 'faction', id: 'wanqiao' },
        intent: { summary: '安排', rationale: '理由', knowledgeRefs: [] },
      },
      {
        op: 'assert.stockRevision',
        stock: herbAtFerry,
        expectedRevision: -1,
      },
      {
        op: 'assert.cacheAvailable',
        cacheId: 'cache.reed-boat',
        expectedRevision: 1.5,
      },
    ]) {
      expect(() =>
        WorldMutationProgramV1Schema.parse(programWith([op])),
      ).toThrow();
    }
  });
});
