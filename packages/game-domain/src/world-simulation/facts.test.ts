import { describe, expect, it } from 'vitest';

import * as publicWorldSimulation from '../public/world-simulation.js';
import {
  WORLD_FACT_KINDS,
  WorldActivityObservedFactSchema,
  WorldFactV1Schema,
  WorldNpcMovedFactSchema,
  WorldStockSettledFactSchema,
  type WorldFactV1,
} from './facts.js';

const ferry = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-ferry',
} as const;
const foothill = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'foothill-pavilion',
} as const;
const npc = { kind: 'npc', id: 'changqi' } as const;
const player = {
  kind: 'player',
  id: '2f0c4b7a-0d1e-4a6f-8b2c-9d3e5f607182',
} as const;
const herbAccount = {
  resourceId: 'herb.baijie-root',
  account: { kind: 'location', location: ferry },
} as const;
const npcHerbAccount = {
  resourceId: 'herb.baijie-root',
  account: { kind: 'actor', actor: npc },
} as const;
const evidenceRef = {
  source: 'observation',
  refId: 'obs.slope-fall',
} as const;
const cacheId = 'cache.changqi.foothill-slope';
const items = [
  { itemId: 'story.herb.ningxi-root', quantity: '3' },
  { itemId: 'world.item.pharmacy-tally', quantity: '1' },
];
const movedFact = {
  kind: 'npc.moved',
  npc,
  fromLocation: ferry,
  toLocation: foothill,
  reason: 'patrol-route',
  evidenceRefs: [evidenceRef],
} satisfies WorldFactV1;

const validFacts: WorldFactV1[] = [
  {
    kind: 'stock.grown',
    stock: { location: ferry, resourceId: 'herb.baijie-root' },
    amount: '2',
    amountAfter: '74',
  },
  {
    kind: 'stock.transferred',
    from: herbAccount,
    to: npcHerbAccount,
    amount: '3',
    reason: 'harvest',
  },
  {
    kind: 'population.transitioned',
    cohort: {
      cohortId: 'baishui-town.residents',
      actor: { kind: 'aggregate', id: 'baishui-town-populace' },
      location: {
        kind: 'area',
        areaId: 'TN_YUE_01',
        placeId: 'baishui-town',
      },
    },
    births: '0',
    deaths: '1',
    arrivals: '0',
    departures: '0',
    sizeAfter: '219',
  },
  { kind: 'cache.created', cacheId, location: foothill },
  { kind: 'cache.claimed', cacheId, claimant: player },
  {
    kind: 'cache.decayed',
    cacheId,
    location: foothill,
    items,
    reason: 'unclaimed-timeout',
  },
  {
    kind: 'npc.terminated',
    npc,
    fromStatus: 'active',
    toStatus: 'dead',
    location: foothill,
    cause: 'patrol-disturbance-slope-fall',
    evidenceRefs: [evidenceRef],
  },
  movedFact,
  {
    kind: 'relation.updated',
    npc,
    player,
    revision: 1,
  },
  {
    kind: 'doctrine.revised',
    npc,
    revisionId: 'doctrine.changqi.debt.v1',
  },
  {
    kind: 'schedule.created',
    scheduleId: 'schedule.cache.changqi.decay',
    dueTick: 5,
  },
  {
    kind: 'stock.settled',
    stock: { location: ferry, resourceId: 'herb.baijie-root' },
    fromTick: 90,
    toTick: 92,
  },
  {
    kind: 'activity.observed',
    activityId: 'activity.baishui-town.dawn-ferry',
    location: ferry,
    category: 'ferry',
    summary: '镇渡天亮从白水镇开船，横渡到白水渡石阶靠岸。',
    evidenceRefs: [{ source: 'content', refId: 'town-ferry' }],
  },
];

describe('world facts', () => {
  it('parses every fact kind in the versioned union', () => {
    const parsed = validFacts.map((fact) => WorldFactV1Schema.parse(fact));
    expect(parsed.map((fact) => fact.kind).sort()).toEqual(
      [...WORLD_FACT_KINDS].sort(),
    );
    expect(parsed.find((fact) => fact.kind === 'npc.terminated')).toEqual(
      validFacts[6],
    );
    expect(parsed.find((fact) => fact.kind === 'cache.decayed')).toEqual(
      validFacts[5],
    );
    expect(parsed.find((fact) => fact.kind === 'npc.moved')).toEqual(movedFact);
    expect(WorldNpcMovedFactSchema.parse(movedFact)).toEqual(movedFact);
  });

  it('accepts a zero-movement settlement fact and rejects a backwards cursor', () => {
    const settled = {
      kind: 'stock.settled',
      stock: { location: ferry, resourceId: 'herb.baijie-root' },
      fromTick: 90,
      toTick: 90,
    } satisfies WorldFactV1;
    expect(WorldStockSettledFactSchema.parse(settled)).toEqual(settled);
    expect(publicWorldSimulation.WorldStockSettledFactSchema).toBe(
      WorldStockSettledFactSchema,
    );
    for (const invalid of [
      { ...settled, toTick: 89 },
      { ...settled, fromTick: -1 },
      { ...settled, toTick: 1.5 },
      { ...settled, amount: '1' },
      { ...settled, extra: true },
      { kind: 'stock.settled', stock: { location: ferry } },
      { ...settled, kind: 'stock.grown' },
    ]) {
      expect(() => WorldFactV1Schema.parse(invalid)).toThrow();
    }
  });

  it('accepts a bounded activity observation fact and rejects smuggled state', () => {
    const observed = validFacts.find(
      (fact) => fact.kind === 'activity.observed',
    );
    if (!observed) throw new Error('Expected an activity observation fact');
    expect(WorldActivityObservedFactSchema.parse(observed)).toEqual(observed);
    expect(publicWorldSimulation.WorldActivityObservedFactSchema).toBe(
      WorldActivityObservedFactSchema,
    );
    for (const invalid of [
      { ...observed, category: 'raid' },
      { ...observed, summary: '   ' },
      { ...observed, summary: 'x'.repeat(281) },
      { ...observed, evidenceRefs: [] },
      { ...observed, activityId: '' },
      { ...observed, location: { kind: 'map', placeId: 'baishui-ferry' } },
      {
        ...observed,
        stock: { location: ferry, resourceId: 'herb.baijie-root' },
      },
      { ...observed, extra: true },
      { ...observed, kind: 'activity.cancelled' },
    ]) {
      expect(() => WorldFactV1Schema.parse(invalid)).toThrow();
    }
  });

  it('rejects malformed movement, terminal and decay facts', () => {
    const invalid = [
      { ...movedFact, toLocation: ferry },
      {
        ...movedFact,
        toLocation: {
          kind: 'area',
          placeId: ferry.placeId,
          areaId: ferry.areaId,
        },
      },
      { ...movedFact, npc: { kind: 'faction', id: 'wanqiao' } },
      {
        ...movedFact,
        fromLocation: { kind: 'node', nodeId: 'node.baishui-ferry', x: 1 },
      },
      { ...movedFact, reason: '' },
      { ...movedFact, reason: 'patrol route' },
      { ...movedFact, evidenceRefs: [] },
      {
        ...movedFact,
        evidenceRefs: Array.from({ length: 17 }, (_, index) => ({
          source: 'observation',
          refId: `obs.patrol.${index}`,
        })),
      },
      { ...movedFact, evidenceRefs: [{ source: 'sql', refId: 'x' }] },
      { ...movedFact, extra: true },
      { ...movedFact, kind: 'npc.teleport' },
      { ...movedFact, kind: 'npc.terminated' },
      { kind: 'npc.moved', npc, fromLocation: ferry },
      { ...validFacts[6], evidenceRefs: [] },
      { ...validFacts[6], fromStatus: 'dead' },
      { ...validFacts[6], toStatus: 'missing' },
      { ...validFacts[6], npc: { kind: 'faction', id: 'wanqiao' } },
      { ...validFacts[6], extra: true },
      { ...validFacts[5], items: [] },
      { ...validFacts[5], reason: 'vaporized' },
      { ...validFacts[5], extra: true },
      { ...validFacts[5], kind: 'cache.claimed' },
      { kind: 'sql.execute', statement: 'DELETE FROM worlds' },
    ];
    for (const fact of invalid) {
      expect(() => WorldFactV1Schema.parse(fact)).toThrow();
    }
  });
});
