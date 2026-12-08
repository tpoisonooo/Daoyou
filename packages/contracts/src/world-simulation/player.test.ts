import { describe, expect, it } from 'vitest';

import {
  WORLD_PLAYER_ERROR_CODES,
  WORLD_PLAYER_PLACE_IDS,
  WorldAheRelationRefreshRequestV1Schema,
  WorldCacheClaimRequestV1Schema,
  WorldCacheSearchRequestV1Schema,
  WorldHarvestRequestV1Schema,
  WorldPlaceActionViewV1Schema,
  WorldPlayerCacheViewV1Schema,
  WorldPlayerPlaceIdSchema,
  WorldPlayerPlaceViewV1Schema,
  WorldPlayerRelationViewV1Schema,
} from '../public/world-simulation.js';

const REQUEST_ID = '11111111-1111-4111-8111-111111111111';

const FOOTHILL = {
  placeId: 'foothill-pavilion',
  displayName: '山脚接引亭',
  description: '上游门户、小队药坡与地方巡山的交叉点。',
} as const;

const FERRY = {
  placeId: 'baishui-ferry',
  displayName: '白水渡',
} as const;

const transientRelation = {
  version: 1,
  persisted: false,
  scores: { familiarity: 0, trust: 0, debt: 0, fear: 0 },
  revision: 0,
} as const;

const placeView = {
  version: 1,
  worldId: 'world.baishui',
  worldRevision: 4,
  worldTick: 0,
  place: FOOTHILL,
  stocks: [
    {
      version: 1,
      resourceId: 'herb.baijie-root',
      displayName: '白节根',
      amount: '18',
      capacity: '40',
      revision: 2,
      recoverThresholdPercent: 20,
    },
  ],
  populations: [],
  ahe: {
    version: 1,
    npcId: 'ahe',
    displayName: '阿禾',
    status: 'active',
    location: FERRY,
    present: false,
    relation: transientRelation,
  },
  caches: [
    {
      version: 1,
      cacheId: 'cache.changqi.foothill-slope',
      source: { actorId: 'changqi', displayName: '常青' },
      items: [
        { itemId: 'story.herb.ningxi-root', displayName: '白节根', quantity: 3 },
        {
          itemId: 'world.item.pharmacy-tally',
          displayName: '药铺收货木牌',
          quantity: 1,
        },
      ],
      status: 'available',
      revision: 0,
      discoveredAt: '2026-12-07T08:00:00.000+08:00',
      claimedByCurrentPlayer: false,
    },
  ],
  facts: [
    {
      version: 1,
      kind: 'public',
      source: 'world',
      text: '柳坡的白节根还剩 18/40 份。',
    },
    {
      version: 1,
      kind: 'own',
      source: 'discovery',
      text: '你在柳坡发现了常青留下的白节根。',
    },
  ],
  actions: [
    {
      version: 1,
      key: 'harvest',
      label: '采白节根',
      enabled: true,
      expectedWorldRevision: 4,
      expectedStockRevision: 2,
      harvestMaxAmount: 3,
    },
    {
      version: 1,
      key: 'search',
      label: '搜寻附近',
      enabled: true,
      expectedWorldRevision: 4,
    },
  ],
} as const;

describe('world player place contracts', () => {
  it('accepts the three Baishui place ids and rejects others', () => {
    expect([...WORLD_PLAYER_PLACE_IDS]).toEqual([
      'foothill-pavilion',
      'baishui-ferry',
      'baishui-town',
    ]);
    for (const placeId of WORLD_PLAYER_PLACE_IDS) {
      expect(WorldPlayerPlaceIdSchema.parse(placeId)).toBe(placeId);
    }
    expect(() => WorldPlayerPlaceIdSchema.parse('pharmacy-counter')).toThrow();
  });

  it('accepts a bounded public/own place view', () => {
    expect(WorldPlayerPlaceViewV1Schema.parse(placeView)).toEqual(placeView);
  });

  it('shows an Ahe location outside the three open places', () => {
    const outside = {
      ...placeView,
      ahe: {
        ...placeView.ahe,
        location: { placeId: 'village-ferry', displayName: '村口渡口' },
      },
    };
    expect(WorldPlayerPlaceViewV1Schema.parse(outside).ahe.location).toEqual({
      placeId: 'village-ferry',
      displayName: '村口渡口',
    });
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...outside,
        ahe: {
          ...outside.ahe,
          location: { placeId: 'Not A Place', displayName: '错误地点' },
        },
      }).success,
    ).toBe(false);
  });

  it('keeps internal ledger, schedule and proposal data out of the view', () => {
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...placeView,
        ledger: [],
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...placeView,
        playerId: REQUEST_ID,
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...placeView,
        actions: [
          ...placeView.actions,
          {
            version: 1,
            key: 'harvest',
            label: '重复采摘',
            enabled: false,
            disabledReason: '重复动作',
            expectedWorldRevision: 4,
            expectedStockRevision: 2,
            harvestMaxAmount: 3,
          },
        ],
      }).success,
    ).toBe(false);
  });

  it('rejects a cache view that leaks a claimant identity', () => {
    const cache = placeView.caches[0];
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...cache,
        claimedBy: { kind: 'player', id: REQUEST_ID },
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...cache,
        claimedByCurrentPlayer: true,
      }).success,
    ).toBe(false);
  });

  it('requires disabled actions to explain themselves', () => {
    expect(
      WorldPlaceActionViewV1Schema.safeParse({
        version: 1,
        key: 'harvest',
        label: '采白节根',
        enabled: false,
        expectedWorldRevision: 4,
        expectedStockRevision: 2,
        harvestMaxAmount: 3,
      }).success,
    ).toBe(false);
    expect(
      WorldPlaceActionViewV1Schema.safeParse({
        version: 1,
        key: 'claim',
        label: '认领遗藏',
        enabled: true,
        expectedWorldRevision: 4,
      }).success,
    ).toBe(false);
  });

  it('binds persisted relations to revision 0 or a positive revision', () => {
    expect(
      WorldPlayerRelationViewV1Schema.safeParse({
        ...transientRelation,
        persisted: true,
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerRelationViewV1Schema.safeParse({
        ...transientRelation,
        revision: 2,
      }).success,
    ).toBe(false);
  });

  it('exposes stable mutation error codes', () => {
    expect(new Set(WORLD_PLAYER_ERROR_CODES).size).toBe(
      WORLD_PLAYER_ERROR_CODES.length,
    );
    expect(WORLD_PLAYER_ERROR_CODES).toContain('WORLD_STALE_REVISION');
    expect(WORLD_PLAYER_ERROR_CODES).toContain('WORLD_CACHE_CLAIMED');
  });
});

describe('world player request contracts', () => {
  it('accepts strict harvest requests with UUID request ids', () => {
    expect(
      WorldHarvestRequestV1Schema.parse({
        version: 1,
        requestId: REQUEST_ID,
        expectedWorldRevision: 4,
        expectedStockRevision: 2,
        amount: 2,
      }).amount,
    ).toBe(2);
  });

  it('rejects player identity, free-form intent and out-of-range harvests', () => {
    const base = {
      version: 1,
      requestId: REQUEST_ID,
      expectedWorldRevision: 4,
      expectedStockRevision: 2,
    };
    expect(
      WorldHarvestRequestV1Schema.safeParse({
        ...base,
        playerId: REQUEST_ID,
        amount: 1,
      }).success,
    ).toBe(false);
    expect(
      WorldHarvestRequestV1Schema.safeParse({
        ...base,
        amount: 1,
        intent: { summary: '任意自由文本' },
      }).success,
    ).toBe(false);
    expect(
      WorldHarvestRequestV1Schema.safeParse({ ...base, amount: 0 }).success,
    ).toBe(false);
    expect(
      WorldHarvestRequestV1Schema.safeParse({ ...base, amount: 4 }).success,
    ).toBe(false);
    expect(
      WorldHarvestRequestV1Schema.safeParse({
        ...base,
        amount: 1,
        requestId: 'not-a-uuid',
      }).success,
    ).toBe(false);
  });

  it('accepts search, claim and relation refresh request shapes', () => {
    expect(
      WorldCacheSearchRequestV1Schema.parse({
        version: 1,
        requestId: REQUEST_ID,
        expectedWorldRevision: 4,
      }).expectedWorldRevision,
    ).toBe(4);
    expect(
      WorldCacheClaimRequestV1Schema.parse({
        version: 1,
        requestId: REQUEST_ID,
        expectedWorldRevision: 4,
        expectedCacheRevision: 0,
      }).expectedCacheRevision,
    ).toBe(0);
    expect(
      WorldAheRelationRefreshRequestV1Schema.safeParse({
        version: 1,
        requestId: REQUEST_ID,
        expectedWorldRevision: 4,
        expectedCacheRevision: 0,
      }).success,
    ).toBe(false);
  });
});
