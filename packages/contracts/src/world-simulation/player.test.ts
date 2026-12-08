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
  WorldPlayerStockViewV1Schema,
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

const FOOTHILL_REF = {
  placeId: 'foothill-pavilion',
  displayName: '山脚接引亭',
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
      growthMode: 'normal',
      recoveringDays: 3,
      dormantDays: 5,
    },
  ],
  clock: {
    tickIntervalMs: 1_800_000,
    nextTickAt: '2026-12-08T10:30:00.000+08:00',
  },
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
      exterior: {
        title: '湿透的药篓',
        description:
          '半倒在湿泥里的竹药篓，篓身浸得发涨，口边露出几茎草药的叶梢，旁边搁着一块药铺收货木牌。',
      },
      status: 'available',
      revision: 0,
      discoveredAt: '2026-12-07T08:00:00.000+08:00',
      claimedByCurrentPlayer: false,
      decayDueWorldTick: 5,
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
      text: '你在柳坡发现了湿透的药篓，还没打开。',
      emphasis: 'change',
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

  it('states a truthful growth mode, threshold and both durations', () => {
    const stock = placeView.stocks[0];
    expect(
      WorldPlayerStockViewV1Schema.safeParse({
        ...stock,
        amount: '4',
        growthMode: 'recovering',
      }).success,
    ).toBe(true);
    expect(
      WorldPlayerStockViewV1Schema.safeParse({
        ...stock,
        amount: '0',
        growthMode: 'dormant',
      }).success,
    ).toBe(true);
    expect(
      WorldPlayerStockViewV1Schema.safeParse({
        ...stock,
        growthMode: 'recovering',
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerStockViewV1Schema.safeParse({
        ...stock,
        amount: '0',
        growthMode: 'normal',
      }).success,
    ).toBe(false);
    const { recoverThresholdPercent: _threshold, ...withoutGrowth } = stock;
    expect(
      WorldPlayerStockViewV1Schema.safeParse({
        ...withoutGrowth,
        growthMode: undefined,
        recoveringDays: undefined,
        dormantDays: undefined,
      }).success,
    ).toBe(true);
  });

  it('accepts pinned and suppressed Ahe story views without leaking a route', () => {
    const pinned = {
      ...placeView,
      ahe: {
        ...placeView.ahe,
        location: FOOTHILL_REF,
        present: true,
        story: {
          storyId: 'mine-baishui',
          beatId: 'ask',
          mode: 'pinned',
        },
      },
    };
    expect(WorldPlayerPlaceViewV1Schema.safeParse(pinned).success).toBe(true);

    const suppressed = {
      ...placeView,
      ahe: {
        ...placeView.ahe,
        story: {
          storyId: 'mine-baishui-night',
          beatId: 'warn',
          mode: 'suppressed',
        },
      },
    };
    expect(WorldPlayerPlaceViewV1Schema.safeParse(suppressed).success).toBe(
      true,
    );
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...suppressed,
        ahe: { ...suppressed.ahe, present: true },
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...suppressed,
        ahe: {
          ...suppressed.ahe,
          route: { stepId: 'step.ahe.passenger-book', text: '在船头点名。' },
        },
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...pinned,
        ahe: {
          ...pinned.ahe,
          route: { stepId: 'step.ahe.foothill-unload', text: '卸药。' },
        },
      }).success,
    ).toBe(false);
  });

  it('enables relation only for an unpinned present Ahe', () => {
    const relation = {
      version: 1,
      key: 'relation',
      label: '回想与阿禾的交情',
      enabled: true,
      expectedWorldRevision: 4,
    } as const;
    const absent = {
      ...placeView,
      actions: [...placeView.actions, relation],
    };
    expect(WorldPlayerPlaceViewV1Schema.safeParse(absent).success).toBe(false);
    const present = {
      ...placeView,
      ahe: { ...placeView.ahe, location: FOOTHILL_REF, present: true },
      actions: [...placeView.actions, relation],
    };
    expect(WorldPlayerPlaceViewV1Schema.safeParse(present).success).toBe(true);
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...present,
        ahe: {
          ...present.ahe,
          story: {
            storyId: 'mine-baishui',
            beatId: 'ask',
            mode: 'pinned',
          },
        },
      }).success,
    ).toBe(false);
  });

  it('binds cache deadline and status ticks to the cache status', () => {
    const cache = placeView.caches[0];
    expect(WorldPlayerCacheViewV1Schema.safeParse(cache).success).toBe(true);
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...cache,
        statusChangedWorldTick: 4,
      }).success,
    ).toBe(false);
    const claimed = {
      ...cache,
      status: 'claimed',
      claimedByCurrentPlayer: false,
      decayDueWorldTick: undefined,
      statusChangedWorldTick: 4,
    };
    expect(WorldPlayerCacheViewV1Schema.safeParse(claimed).success).toBe(true);
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...claimed,
        decayDueWorldTick: 5,
      }).success,
    ).toBe(false);
  });

  it('allows at most one change lead fact', () => {
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...placeView,
        facts: [
          placeView.facts[0],
          { ...placeView.facts[1], text: '第一个变化' },
          { ...placeView.facts[1], text: '第二个变化' },
        ],
      }).success,
    ).toBe(false);
  });

  it('exposes an optional clock and rejects a zero interval', () => {
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...placeView,
        clock: { tickIntervalMs: 1_800_000 },
      }).success,
    ).toBe(true);
    expect(
      WorldPlayerPlaceViewV1Schema.safeParse({
        ...placeView,
        clock: { tickIntervalMs: 0 },
      }).success,
    ).toBe(false);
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

  it('reveals source and items only after the current player opens a cache', () => {
    const unopened = placeView.caches[0];
    expect(WorldPlayerCacheViewV1Schema.safeParse(unopened).success).toBe(true);
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...unopened,
        source: { actorId: 'changqi', displayName: '常青' },
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...unopened,
        items: [
          {
            itemId: 'story.herb.ningxi-root',
            displayName: '白节根',
            quantity: 3,
          },
        ],
      }).success,
    ).toBe(false);

    const opened = {
      ...unopened,
      source: { actorId: 'changqi', displayName: '常青' },
      items: [
        {
          itemId: 'story.herb.ningxi-root',
          displayName: '白节根',
          quantity: 3,
        },
        {
          itemId: 'world.item.pharmacy-tally',
          displayName: '药铺收货木牌',
          quantity: 1,
        },
      ],
      status: 'claimed',
      claimedByCurrentPlayer: true,
      decayDueWorldTick: undefined,
      statusChangedWorldTick: 4,
    } as const;
    expect(WorldPlayerCacheViewV1Schema.safeParse(opened).success).toBe(true);
    const { source: _source, ...withoutSource } = opened;
    expect(WorldPlayerCacheViewV1Schema.safeParse(withoutSource).success).toBe(
      false,
    );
    const { items: _items, ...withoutItems } = opened;
    expect(WorldPlayerCacheViewV1Schema.safeParse(withoutItems).success).toBe(
      false,
    );
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...opened,
        claimedByCurrentPlayer: false,
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...unopened,
        status: 'claimed',
        claimedByCurrentPlayer: false,
        decayDueWorldTick: undefined,
        statusChangedWorldTick: 4,
      }).success,
    ).toBe(true);
  });

  it('requires a bounded exterior for every discovered cache', () => {
    const cache = placeView.caches[0];
    const { exterior: _exterior, ...withoutExterior } = cache;
    expect(
      WorldPlayerCacheViewV1Schema.safeParse(withoutExterior).success,
    ).toBe(false);
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...cache,
        exterior: { title: '', description: '看不清。' },
      }).success,
    ).toBe(false);
    expect(
      WorldPlayerCacheViewV1Schema.safeParse({
        ...cache,
        exterior: { title: '湿透的药篓', description: '雨'.repeat(301) },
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
        placeId: 'foothill-pavilion',
      }).success,
    ).toBe(true);
    expect(
      WorldAheRelationRefreshRequestV1Schema.safeParse({
        version: 1,
        requestId: REQUEST_ID,
        expectedWorldRevision: 4,
      }).success,
    ).toBe(false);
    expect(
      WorldAheRelationRefreshRequestV1Schema.safeParse({
        version: 1,
        requestId: REQUEST_ID,
        expectedWorldRevision: 4,
        placeId: 'pharmacy-counter',
      }).success,
    ).toBe(false);
    expect(
      WorldAheRelationRefreshRequestV1Schema.safeParse({
        version: 1,
        requestId: REQUEST_ID,
        expectedWorldRevision: 4,
        placeId: 'foothill-pavilion',
        expectedCacheRevision: 0,
      }).success,
    ).toBe(false);
  });
});
