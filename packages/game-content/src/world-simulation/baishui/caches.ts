import {
  formatWorldAmount,
  parseWorldAmount,
} from '@daoyou/game-domain/world-simulation';
import {
  BAISHUI_CACHE_IDS,
  BAISHUI_ITEM_IDS,
  BAISHUI_RESOURCE_IDS,
  BAISHUI_STORY_GUARD_ID,
  BAISHUI_TERMINAL_DEMO_ID,
  WORLD_SIMULATION_INITIAL_REVISION,
  WORLD_SIMULATION_WORLD_ID,
} from './ids.js';
import { BAISHUI_TOWN_POPULATION_COHORT } from './populations.js';
import { BAISHUI_PROVISIONAL_PROFILE as NUMBERS } from './provisional.js';
import { SOURCE_REFS, WORLD_ACTOR_REFS, WORLD_LOCATION_REFS } from './refs.js';
import {
  WorldCacheTemplateV1Schema,
  WorldTerminalDemoV1Schema,
  type WorldCacheTemplateV1,
  type WorldTerminalDemoV1,
} from './schemas.js';

const foothillPavilion = WORLD_LOCATION_REFS.foothillPavilion;
const FOOTHILL_STOCK_AFTER_TERMINAL = formatWorldAmount(
  parseWorldAmount(NUMBERS.herb.stocks.foothill.amount) -
    parseWorldAmount(NUMBERS.changqi.dailyHarvest),
);
const TOWN_POPULATION_AFTER_TERMINAL = formatWorldAmount(
  parseWorldAmount(NUMBERS.populationPolicy.initialSize) -
    parseWorldAmount(NUMBERS.populationPolicy.deaths.amount),
);

const TERMINAL_TICK = NUMBERS.changqi.terminalTick;
const PATROL_AND_SEARCH_TICK = TERMINAL_TICK + 1;
const CACHE_DECAY_TICK = TERMINAL_TICK + NUMBERS.cachePolicy.decayAfterTicks;

const CACHE_CLAIM_ORDER = NUMBERS.cachePolicy.claimOrder.map((claimant) => {
  if (claimant === 'player-when-present') {
    return { kind: 'player-when-present' as const };
  }
  const actor =
    claimant === 'baishui-town-populace'
      ? WORLD_ACTOR_REFS.townPopulace
      : claimant === 'huangfeng'
        ? WORLD_ACTOR_REFS.huangfeng
        : WORLD_ACTOR_REFS.wanqiao;
  return { kind: 'actor' as const, actor };
});

export const CHANGQI_CACHE_TEMPLATE: WorldCacheTemplateV1 =
  WorldCacheTemplateV1Schema.parse({
    version: 1,
    cacheId: BAISHUI_CACHE_IDS.changqiFoothillSlope,
    location: foothillPavilion,
    sourceActor: WORLD_ACTOR_REFS.changqi,
    items: [
      {
        itemId: BAISHUI_ITEM_IDS.herb,
        quantity: NUMBERS.cachePolicy.herbQuantity,
      },
      {
        itemId: BAISHUI_ITEM_IDS.pharmacyTally,
        quantity: NUMBERS.cachePolicy.tallyQuantity,
      },
      {
        itemId: BAISHUI_ITEM_IDS.gathererKnife,
        quantity: NUMBERS.cachePolicy.knifeQuantity,
      },
    ],
    visibility: 'hidden',
    decayAfterTicks: NUMBERS.cachePolicy.decayAfterTicks,
    claimOrder: CACHE_CLAIM_ORDER,
    aheNeverClaims: NUMBERS.cachePolicy.aheNeverClaims,
    backpackRequired: NUMBERS.cachePolicy.backpackRequired,
    sourceRefs: [
      SOURCE_REFS.placeFoothillPavilion,
      SOURCE_REFS.npcPharmacyKeeper,
      SOURCE_REFS.materialNingxiRoot,
    ],
    provenance: 'provisional',
  });

const terminalHarvestStock = {
  location: foothillPavilion,
  resourceId: BAISHUI_RESOURCE_IDS.herb,
};

export const CHANGQI_TERMINAL_DEMO: WorldTerminalDemoV1 =
  WorldTerminalDemoV1Schema.parse({
    version: 1,
    demoId: BAISHUI_TERMINAL_DEMO_ID,
    worldId: WORLD_SIMULATION_WORLD_ID,
    npc: WORLD_ACTOR_REFS.changqi,
    location: foothillPavilion,
    atTick: NUMBERS.changqi.terminalTick,
    cause: 'patrol-disturbance-slope-fall',
    narrativeSummary: {
      text: '巡山号从山道方向传来，常青躲进湿滑的柳根坡；脚滑后头撞石或落浅水，死亡。巡山没有看见他死，镇民也没有看见。',
      provenance: 'provisional',
      sourceRefs: [SOURCE_REFS.placeFoothillPavilion, SOURCE_REFS.areaTaiyue],
    },
    evidenceRefs: [
      SOURCE_REFS.placeFoothillPavilion,
      SOURCE_REFS.areaTaiyue,
      SOURCE_REFS.npcPharmacyKeeper,
      SOURCE_REFS.npcAhe,
    ],
    preTerminalHarvest: {
      stock: terminalHarvestStock,
      amount: NUMBERS.changqi.dailyHarvest,
      reason: 'harvest',
      expectedAmountAfter: FOOTHILL_STOCK_AFTER_TERMINAL,
    },
    expectedNpcStatus: 'dead',
    terminalFactDraft: {
      kind: 'npc.terminated',
      npc: WORLD_ACTOR_REFS.changqi,
      fromStatus: 'active',
      toStatus: 'dead',
      location: foothillPavilion,
      cause: 'patrol-disturbance-slope-fall',
      evidenceRefs: [
        SOURCE_REFS.placeFoothillPavilion,
        SOURCE_REFS.areaTaiyue,
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.npcAhe,
      ],
    },
    cacheId: BAISHUI_CACHE_IDS.changqiFoothillSlope,
    populationTransition: {
      cohort: BAISHUI_TOWN_POPULATION_COHORT.cohort,
      expectedRevision: WORLD_SIMULATION_INITIAL_REVISION,
      births: '0',
      deaths: '1',
      arrivals: '0',
      departures: '0',
      sizeAfter: TOWN_POPULATION_AFTER_TERMINAL,
    },
    expectedFacts: [
      {
        kind: 'stock.transferred',
        from: {
          resourceId: BAISHUI_RESOURCE_IDS.herb,
          account: { kind: 'location', location: foothillPavilion },
        },
        to: {
          resourceId: BAISHUI_RESOURCE_IDS.herb,
          account: { kind: 'actor', actor: WORLD_ACTOR_REFS.changqi },
        },
        amount: NUMBERS.changqi.dailyHarvest,
        reason: 'harvest',
      },
      {
        kind: 'cache.created',
        cacheId: BAISHUI_CACHE_IDS.changqiFoothillSlope,
        location: foothillPavilion,
      },
      {
        kind: 'population.transitioned',
        cohort: BAISHUI_TOWN_POPULATION_COHORT.cohort,
        births: '0',
        deaths: '1',
        arrivals: '0',
        departures: '0',
        sizeAfter: TOWN_POPULATION_AFTER_TERMINAL,
      },
    ],
    deterministic: true,
    requiresLlm: false,
    storyGuardRef: BAISHUI_STORY_GUARD_ID,
    timeline: [
      {
        atTick: TERMINAL_TICK,
        summary: {
          text: '天亮时常青搭镇渡到白水渡，沿本岸上行到柳坡；镇渡船工与在接引亭卸药的阿禾可能看见他。',
          provenance: 'provisional',
          sourceRefs: [SOURCE_REFS.placeBaishuiFerry, SOURCE_REFS.npcAhe],
        },
        witnesses: [WORLD_ACTOR_REFS.townPopulace, WORLD_ACTOR_REFS.ahe],
        evidence: {
          text: '船次、客簿与目击。',
          provenance: 'proposed',
          sourceRefs: [SOURCE_REFS.facilityPassengerBook],
        },
      },
      {
        atTick: TERMINAL_TICK,
        summary: {
          text: `上午他在柳坡采了 ${NUMBERS.changqi.dailyHarvest} 份白节根；巡山号从山道方向传来。`,
          provenance: 'provisional',
          sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
        },
        witnesses: [WORLD_ACTOR_REFS.changqi],
        evidence: {
          text: '新鲜采痕、号声；玩家若在场则玩家也知道。号声不要求与排班同日，可能是山道另一队巡山或回声。',
          provenance: 'proposed',
          sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
        },
      },
      {
        atTick: TERMINAL_TICK,
        summary: {
          text: '他躲进湿滑的柳根坡，脚滑，头撞石或落浅水，死亡；无人直接目击（除非玩家在场）。',
          provenance: 'provisional',
          sourceRefs: [
            SOURCE_REFS.placeFoothillPavilion,
            SOURCE_REFS.areaTaiyue,
          ],
        },
        witnesses: [],
        evidence: {
          text: '滑痕、断根、散落竹篓与尸体。',
          provenance: 'proposed',
          sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
        },
      },
      {
        atTick: TERMINAL_TICK,
        summary: {
          text: '午后药铺等他送货未到；掌柜问镇渡与阿禾，镇里开始议论。',
          provenance: 'provisional',
          sourceRefs: [SOURCE_REFS.npcPharmacyKeeper, SOURCE_REFS.npcAhe],
        },
        witnesses: [WORLD_ACTOR_REFS.townPopulace, WORLD_ACTOR_REFS.ahe],
        evidence: {
          text: '欠账/订货记录、口供、巡山号。',
          provenance: 'proposed',
          sourceRefs: [SOURCE_REFS.npcPharmacyKeeper],
        },
      },
      {
        atTick: PATROL_AND_SEARCH_TICK,
        summary: {
          text: '黄枫谷巡山按例经过柳坡；若遗藏未被认领，可能发现。',
          provenance: 'provisional',
          sourceRefs: [
            SOURCE_REFS.areaTaiyue,
            SOURCE_REFS.placeFoothillPavilion,
          ],
        },
        witnesses: [WORLD_ACTOR_REFS.huangfeng],
        evidence: {
          text: '巡逻报告与货袋。',
          provenance: 'proposed',
          sourceRefs: [SOURCE_REFS.areaTaiyue],
        },
      },
      {
        atTick: PATROL_AND_SEARCH_TICK,
        summary: {
          text: '镇里派人沿柳坡寻找；若玩家未认领，伙计或船工可能发现遗藏与尸体。',
          provenance: 'provisional',
          sourceRefs: [SOURCE_REFS.npcPharmacyKeeper],
        },
        witnesses: [WORLD_ACTOR_REFS.townPopulace],
        evidence: {
          text: '寻找行动与遗藏。',
          provenance: 'proposed',
          sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
        },
      },
      {
        atTick: CACHE_DECAY_TICK,
        summary: {
          text: `死亡后第 ${NUMBERS.cachePolicy.decayAfterTicks} 日仍无人认领，遗藏衰败：白节根腐烂或被动物拖走，木牌与短刀散失。`,
          provenance: 'provisional',
          sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
        },
        witnesses: [],
        evidence: {
          text: '萎蔫、兽迹、空篓；必须记录可审计的衰败事实，不得静默消失。',
          provenance: 'proposed',
          sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
        },
      },
    ],
    executorGaps: [
      {
        factKind: 'npc.terminated',
        reason:
          'Domain fact catalogue lacks an NPC terminal fact; the demo cannot be fully audited until the executor emits npc.terminated with from/to status, location, cause and evidence.',
      },
      {
        factKind: 'cache.decayed',
        reason:
          'Cache status includes decayed, but no cache.decayed fact exists; decay must be explicit and auditable rather than silent deletion.',
      },
    ],
  });
