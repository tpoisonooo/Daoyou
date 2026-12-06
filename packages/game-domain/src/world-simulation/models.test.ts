import { describe, expect, it } from 'vitest';

import {
  WorldFactionIdentityV1Schema,
  WorldNpcIdentityV1Schema,
  WorldNpcPlayerRelationV1Schema,
} from './actors.js';
import { WorldCacheV1Schema } from './caches.js';
import { WorldPopulationCohortV1Schema } from './populations.js';
import {
  WorldLedgerAccountRefSchema,
  WorldLocationStockV1Schema,
  WorldResourceKindV1Schema,
  worldStockKey,
} from './resources.js';
import { WorldStateV1Schema } from './world.js';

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
const seedHash = `sha256:${'c'.repeat(64)}`;
const playerId = '2f0c4b7a-0d1e-4a6f-8b2c-9d3e5f607182';

const stock = { location: ferry, resourceId: 'herb.baishui' };

describe('world state and resources', () => {
  it('versions world state and rejects malformed seeds', () => {
    expect(
      WorldStateV1Schema.parse({
        version: 1,
        worldId: 'world.main',
        revision: 0,
        tick: 0,
        seedVersion: 1,
        seedHash,
      }),
    ).toMatchObject({ revision: 0, tick: 0 });
    for (const invalid of [
      {
        version: 1,
        worldId: 'world.main',
        revision: -1,
        tick: 0,
        seedVersion: 1,
        seedHash,
      },
      {
        version: 1,
        worldId: 'world.main',
        revision: 0,
        tick: 0,
        seedVersion: 0,
        seedHash,
      },
      {
        version: 1,
        worldId: 'world.main',
        revision: 0,
        tick: 0,
        seedVersion: 1,
        seedHash: 'sha256:bad',
      },
      {
        version: 1,
        worldId: 'world.main',
        revision: 0,
        tick: 0,
        seedVersion: 1,
        seedHash,
        extra: true,
      },
    ]) {
      expect(() => WorldStateV1Schema.parse(invalid)).toThrow();
    }
  });

  it('keeps stock within capacity and keys locations without bare place ids', () => {
    const locationStock = {
      version: 1,
      worldId: 'world.main',
      stock,
      amount: '100',
      capacity: '100',
      revision: 2,
      lastSettledTick: 40,
    };
    expect(WorldLocationStockV1Schema.parse(locationStock).amount).toBe('100');
    expect(worldStockKey(stock)).toBe(
      'area/TN_YUE_01/baishui-ferry#herb.baishui',
    );
    expect(() =>
      WorldLocationStockV1Schema.parse({ ...locationStock, amount: '101' }),
    ).toThrow();
    expect(() =>
      WorldLocationStockV1Schema.parse({
        ...locationStock,
        stock: { location: ferry, resourceId: 'Herb.Baishui' },
      }),
    ).toThrow();
  });

  it('declares strict resource kinds and ledger accounts', () => {
    expect(
      WorldResourceKindV1Schema.parse({
        version: 1,
        resourceId: 'herb.baishui',
        displayName: '白水苇草',
        accounting: 'renewable',
        unit: '株',
        divisible: false,
        stackable: true,
        transferable: true,
        naturallyGrowing: true,
        destructible: true,
        maxAmount: '1000000',
      }).accounting,
    ).toBe('renewable');
    expect(
      WorldLedgerAccountRefSchema.parse({
        kind: 'location',
        location: town,
      }),
    ).toEqual({ kind: 'location', location: town });
    expect(WorldLedgerAccountRefSchema.parse({ kind: 'mint' })).toEqual({
      kind: 'mint',
    });
    for (const invalid of [
      {
        version: 1,
        resourceId: 'herb.baishui',
        displayName: '白水苇草',
        accounting: 'valuable',
        unit: '株',
        divisible: false,
        stackable: true,
        transferable: true,
        naturallyGrowing: true,
        destructible: true,
        maxAmount: '1',
      },
    ]) {
      expect(() => WorldResourceKindV1Schema.parse(invalid)).toThrow();
    }
    for (const invalid of [
      { kind: 'vault', location: town },
      { kind: 'mint', amount: '1' },
    ]) {
      expect(() => WorldLedgerAccountRefSchema.parse(invalid)).toThrow();
    }
  });
});

describe('population and cache state', () => {
  it('bounds population cohorts by capacity', () => {
    const cohort = {
      version: 1,
      worldId: 'world.main',
      cohort: {
        cohortId: 'cohort.baishui-town',
        actor: { kind: 'aggregate', id: 'baishui-town-populace' },
        location: town,
      },
      resourceId: 'population.baishui-town',
      size: '300',
      capacity: '500',
      revision: 1,
    };
    expect(WorldPopulationCohortV1Schema.parse(cohort).size).toBe('300');
    expect(() =>
      WorldPopulationCohortV1Schema.parse({ ...cohort, size: '501' }),
    ).toThrow();
  });

  it('ties cache claim state to claimedBy', () => {
    const cache = {
      version: 1,
      worldId: 'world.main',
      cacheId: 'cache.reed-boat',
      location: ferry,
      sourceActor: { kind: 'npc', id: 'sim-npc.baishui' },
      items: [{ itemId: 'item.herb.baishui', quantity: '3' }],
      status: 'available',
      revision: 1,
    };
    expect(WorldCacheV1Schema.parse(cache).status).toBe('available');
    expect(
      WorldCacheV1Schema.parse({
        ...cache,
        status: 'claimed',
        claimedBy: { kind: 'player', id: playerId },
      }).claimedBy,
    ).toEqual({ kind: 'player', id: playerId });
    for (const invalid of [
      { ...cache, status: 'claimed' },
      { ...cache, claimedBy: { kind: 'player', id: playerId } },
      { ...cache, status: 'unknown' },
      { ...cache, items: [] },
    ]) {
      expect(() => WorldCacheV1Schema.parse(invalid)).toThrow();
    }
  });
});

describe('faction, npc and relation identity', () => {
  it('keeps faction and core-NPC identity versioned and alias-complete', () => {
    expect(
      WorldFactionIdentityV1Schema.parse({
        version: 1,
        factionId: 'wanqiao',
        displayName: '万窍山',
        homeLocation: { kind: 'node', nodeId: 'TN_YUE_01' },
        sectId: 'wanqiao',
        sourceRefs: [{ source: 'content', refId: 'sect.wanqiao' }],
      }).sectId,
    ).toBe('wanqiao');
    const npc = {
      version: 1,
      npcId: 'ahe',
      displayName: '阿禾',
      role: 'core',
      storyProtected: true,
      aliases: [
        { source: 'map-npc', sourceId: 'ahe' },
        { source: 'story-entry', sourceId: 'ahe' },
      ],
      homeLocation: ferry,
    };
    expect(WorldNpcIdentityV1Schema.parse(npc).storyProtected).toBe(true);
    expect(() =>
      WorldNpcIdentityV1Schema.parse({
        ...npc,
        aliases: [
          { source: 'map-npc', sourceId: 'ahe' },
          { source: 'map-npc', sourceId: 'ahe' },
        ],
      }),
    ).toThrow();
  });

  it('bounds private relations and their evidence', () => {
    const relation = {
      version: 1,
      worldId: 'world.main',
      npc: { kind: 'npc', id: 'ahe' },
      player: { kind: 'player', id: playerId },
      scores: { familiarity: 10, trust: 5, debt: 0, fear: 1 },
      revision: 2,
      evidenceRefs: [{ source: 'story-beat', refId: 'mine-departure' }],
    };
    expect(WorldNpcPlayerRelationV1Schema.parse(relation).scores.trust).toBe(5);
    for (const invalid of [
      {
        ...relation,
        scores: { ...relation.scores, trust: 1_000_001 },
      },
      { ...relation, evidenceRefs: [] },
      { ...relation, npc: { kind: 'faction', id: 'wanqiao' } },
    ]) {
      expect(() => WorldNpcPlayerRelationV1Schema.parse(invalid)).toThrow();
    }
  });
});
