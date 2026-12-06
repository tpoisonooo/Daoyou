import { BAISHUI_PROVISIONAL_PROFILE as NUMBERS } from './provisional.js';
import { SOURCE_REFS, WORLD_ACTOR_REFS, WORLD_LOCATION_REFS } from './refs.js';
import {
  WorldScheduleSeedV1Schema,
  type WorldScheduleSeedV1,
} from './schemas.js';

export const WORLD_SCHEDULE_SEEDS: readonly WorldScheduleSeedV1[] = [
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.ahe.daily-ferry',
    actor: WORLD_ACTOR_REFS.ahe,
    dueTick: NUMBERS.schedulePolicy.aheFerry.firstDueTick,
    repeatEveryTicks: NUMBERS.schedulePolicy.aheFerry.everyTicks,
    location: WORLD_LOCATION_REFS.villageFerry,
    intent: {
      summary:
        '按客簿点名，早渡到接引亭卸药，再顺流到白水渡；剧情幕优先于任何环境排队。',
      rationale:
        '第三章早渡、第八章问船与第十二章回程都依赖阿禾的船与客簿；世界日程必须为剧情让位。',
      knowledgeRefs: [
        SOURCE_REFS.storyDeparture,
        SOURCE_REFS.storyBaishui,
        SOURCE_REFS.storyBaishuiRecovery,
        SOURCE_REFS.facilityPassengerBook,
      ],
    },
    storyProtected: true,
    silentZoneAware: true,
    provenance: 'proposed',
    sourceRefs: [
      SOURCE_REFS.storyDeparture,
      SOURCE_REFS.performanceAheAsk,
      SOURCE_REFS.performanceWait,
    ],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.baishui-town.dawn-ferry',
    actor: WORLD_ACTOR_REFS.townPopulace,
    dueTick: NUMBERS.schedulePolicy.townFerry.firstDueTick,
    repeatEveryTicks: NUMBERS.schedulePolicy.townFerry.everyTicks,
    location: WORLD_LOCATION_REFS.baishuiTown,
    intent: {
      summary:
        '镇渡天亮开船，横渡到白水渡；雾大或剧情窗口时延后，但不永久停渡。',
      rationale:
        '第十一章夜渡后，第十二章次晨镇渡搭头一趟船回白水渡；镇子日常也依赖镇渡。',
      knowledgeRefs: [
        SOURCE_REFS.facilityTownFerry,
        SOURCE_REFS.storyBaishuiRecovery,
      ],
    },
    storyProtected: true,
    silentZoneAware: true,
    provenance: 'proposed',
    sourceRefs: [
      SOURCE_REFS.facilityTownFerry,
      SOURCE_REFS.storyBaishuiRecovery,
    ],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.huangfeng.patrol.foothill',
    actor: WORLD_ACTOR_REFS.huangfeng,
    dueTick: NUMBERS.schedulePolicy.patrol.foothillFirstDueTick,
    repeatEveryTicks: NUMBERS.schedulePolicy.patrol.everyTicks,
    location: WORLD_LOCATION_REFS.foothillPavilion,
    intent: {
      summary: `巡山每 ${NUMBERS.schedulePolicy.patrol.everyTicks} 日经过接引亭与柳坡一次；看见采药人先驱离、查货，不进入旧泊位静默区。`,
      rationale:
        '黄枫谷以可见巡逻维持地界主张；路线与频率是提案，不改变既有地图或剧情。',
      knowledgeRefs: [
        SOURCE_REFS.areaTaiyue,
        SOURCE_REFS.placeFoothillPavilion,
      ],
    },
    storyProtected: false,
    silentZoneAware: true,
    provenance: 'provisional',
    sourceRefs: [SOURCE_REFS.areaTaiyue, SOURCE_REFS.placeFoothillPavilion],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.huangfeng.patrol.ferry',
    actor: WORLD_ACTOR_REFS.huangfeng,
    dueTick: NUMBERS.schedulePolicy.patrol.ferryFirstDueTick,
    repeatEveryTicks: NUMBERS.schedulePolicy.patrol.everyTicks,
    location: WORLD_LOCATION_REFS.baishuiFerry,
    intent: {
      summary: `巡山每 ${NUMBERS.schedulePolicy.patrol.everyTicks} 日经过白水渡查货一次，与接引亭巡逻错开；不进入芦苇口旧泊位。`,
      rationale:
        '渡口是抽税与查货的实际节点；巡逻必须避开第九至十一章的旧泊位静默区。',
      knowledgeRefs: [
        SOURCE_REFS.facilityFerryBerth,
        SOURCE_REFS.facilityReedBerth,
        SOURCE_REFS.storyBaishuiLamp,
        SOURCE_REFS.storyBaishuiNight,
      ],
    },
    storyProtected: false,
    silentZoneAware: true,
    provenance: 'provisional',
    sourceRefs: [SOURCE_REFS.facilityFerryBerth, SOURCE_REFS.areaTaiyue],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.wanqiao.herb-order',
    actor: WORLD_ACTOR_REFS.wanqiao,
    dueTick: NUMBERS.schedulePolicy.wanqiaoOrder.firstDueTick,
    repeatEveryTicks: NUMBERS.schedulePolicy.wanqiaoOrder.everyTicks,
    location: WORLD_LOCATION_REFS.baishuiTown,
    intent: {
      summary: `万窍山每 ${NUMBERS.pharmacy.wanqiaoOrderEveryTicks} 日向白水镇药铺订购 ${NUMBERS.pharmacy.wanqiaoOrderAmount} 份白节根；本期已拖 ${NUMBERS.pharmacy.orderPolicy.overdueTicks} 日，先低调派买药弟子，不派护山弟子。`,
      rationale:
        '草木园自种不足，万窍山依赖药铺外购；订单是外部需求账，不进入三地点库存。',
      knowledgeRefs: [
        SOURCE_REFS.sectWanqiao,
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.storyBaishuiMedicine,
      ],
    },
    storyProtected: false,
    silentZoneAware: false,
    provenance: 'provisional',
    sourceRefs: [SOURCE_REFS.sectWanqiao, SOURCE_REFS.npcPharmacyKeeper],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.baishui-town.pharmacy-consumption',
    actor: WORLD_ACTOR_REFS.townPopulace,
    dueTick: NUMBERS.schedulePolicy.pharmacyFlows.firstDueTick,
    repeatEveryTicks: NUMBERS.schedulePolicy.pharmacyFlows.everyTicks,
    location: WORLD_LOCATION_REFS.baishuiTown,
    intent: {
      summary: `药铺每日流出：镇民消耗 ${NUMBERS.pharmacy.residentConsumptionPerTick} 份、自然损耗 ${NUMBERS.pharmacy.spoilagePerTick} 份；优先保证镇民常用药，再考虑外宗订单。`,
      rationale:
        '镇子维持用周转与缺口代理衡量，不引入粮食/货币资源；流出必须逐条记录去向。',
      knowledgeRefs: [
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.storyBaishuiMedicine,
      ],
    },
    storyProtected: false,
    silentZoneAware: false,
    provenance: 'provisional',
    sourceRefs: [SOURCE_REFS.npcPharmacyKeeper],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.huangfeng.drug-tax',
    actor: WORLD_ACTOR_REFS.huangfeng,
    dueTick: NUMBERS.schedulePolicy.pharmacyFlows.firstDueTick,
    repeatEveryTicks: NUMBERS.schedulePolicy.pharmacyFlows.everyTicks,
    location: WORLD_LOCATION_REFS.baishuiTown,
    intent: {
      summary: `黄枫谷按采药量约 ${NUMBERS.pharmacy.huangfengTaxPercentOfHarvest}% 抽药税，约 ${NUMBERS.pharmacy.huangfengTaxPerTick} 份/日；从药铺或采药人流向黄枫谷外部账，不静默减库存。`,
      rationale:
        '抽税是黄枫谷维持巡逻与保护的实际收入；税负过重会引发藏货与迁出。',
      knowledgeRefs: [SOURCE_REFS.areaTaiyue, SOURCE_REFS.placeBaishuiTown],
    },
    storyProtected: false,
    silentZoneAware: false,
    provenance: 'provisional',
    sourceRefs: [SOURCE_REFS.areaTaiyue, SOURCE_REFS.placeBaishuiTown],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.baishui-town.population-check',
    actor: WORLD_ACTOR_REFS.townPopulace,
    dueTick: NUMBERS.schedulePolicy.populationCheck.firstDueTick,
    repeatEveryTicks: NUMBERS.schedulePolicy.populationCheck.everyTicks,
    location: WORLD_LOCATION_REFS.baishuiTown,
    intent: {
      summary: `每 ${NUMBERS.populationPolicy.migrationPolicy.checkEveryTicks} 日检查：周转 ≥${NUMBERS.populationPolicy.migrationPolicy.admission.minTurnoverDaysAtLeast} 日且无缺口、信任 ≥${NUMBERS.populationPolicy.migrationPolicy.admission.minimumTrustScore} 时迁入 +${NUMBERS.populationPolicy.migrationPolicy.admission.populationDeltaMin}..+${NUMBERS.populationPolicy.migrationPolicy.admission.populationDeltaMax}；缺口 ≤${NUMBERS.populationPolicy.migrationPolicy.departure.maxDeficitDaysAtOrBelow} 日或周转 <${NUMBERS.populationPolicy.migrationPolicy.departure.turnoverDaysBelow} 日、恐惧 ≥${NUMBERS.populationPolicy.migrationPolicy.departure.minimumFearScore} 时迁出 ${NUMBERS.populationPolicy.migrationPolicy.departure.populationDeltaMin}..${NUMBERS.populationPolicy.migrationPolicy.departure.populationDeltaMax}；人口低于容量 ${NUMBERS.populationPolicy.migrationPolicy.lowPopulation.belowCapacityPercent}% 也触发迁出。补采药人需人口 ≥${NUMBERS.populationPolicy.gathererReplacement.minimumPopulation}、信任 ≥${NUMBERS.populationPolicy.gathererReplacement.minimumTrustScore}，${NUMBERS.populationPolicy.gathererReplacement.afterTicks} 日后 +${NUMBERS.populationPolicy.gathererReplacement.supplyPerTick}。`,
      rationale:
        '人口变化必须由可见资源与关系触发，不能让聚合主体全知或凭空白涨落。',
      knowledgeRefs: [
        SOURCE_REFS.placeBaishuiTown,
        SOURCE_REFS.npcPharmacyKeeper,
      ],
    },
    storyProtected: false,
    silentZoneAware: false,
    provenance: 'proposed',
    sourceRefs: [SOURCE_REFS.placeBaishuiTown, SOURCE_REFS.npcPharmacyKeeper],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.baishui-town.births',
    actor: WORLD_ACTOR_REFS.townPopulace,
    dueTick: NUMBERS.populationPolicy.births.everyTicks,
    repeatEveryTicks: NUMBERS.populationPolicy.births.everyTicks,
    location: WORLD_LOCATION_REFS.baishuiTown,
    intent: {
      summary: `基线出生每 ${NUMBERS.populationPolicy.births.everyTicks} 日 +${NUMBERS.populationPolicy.births.amount}，作为人口事实，不指向具体 NPC。`,
      rationale:
        '聚合人口需要出生来源；具体家庭与角色构成只作叙事，不另建 cohort。',
      knowledgeRefs: [SOURCE_REFS.placeBaishuiTown],
    },
    storyProtected: false,
    silentZoneAware: false,
    provenance: 'provisional',
    sourceRefs: [SOURCE_REFS.placeBaishuiTown],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.baishui-town.deaths',
    actor: WORLD_ACTOR_REFS.townPopulace,
    dueTick: NUMBERS.populationPolicy.deaths.everyTicks,
    repeatEveryTicks: NUMBERS.populationPolicy.deaths.everyTicks,
    location: WORLD_LOCATION_REFS.baishuiTown,
    intent: {
      summary: `基线死亡每 ${NUMBERS.populationPolicy.deaths.everyTicks} 日 +${NUMBERS.populationPolicy.deaths.amount}，作为人口事实；老人或病人，不指向具体 NPC。`,
      rationale: '聚合人口需要死亡来源；不能把常青之死套用到其他角色。',
      knowledgeRefs: [SOURCE_REFS.placeBaishuiTown],
    },
    storyProtected: false,
    silentZoneAware: false,
    provenance: 'provisional',
    sourceRefs: [SOURCE_REFS.placeBaishuiTown],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.baishui-town.search-changqi',
    actor: WORLD_ACTOR_REFS.townPopulace,
    dueTick: NUMBERS.schedulePolicy.searchChangqi.dueTick,
    location: WORLD_LOCATION_REFS.baishuiFerry,
    intent: {
      summary: `常青第 ${NUMBERS.changqi.terminalTick + 1} 日午后未送货；第 ${NUMBERS.schedulePolicy.searchChangqi.dueTick + 1} 日镇里问阿禾、镇渡船工与巡山，派人沿白水渡到柳坡寻找；不进入旧泊位静默区。`,
      rationale:
        '常青失踪必须先由药铺、船工与阿禾的可见证词触发，镇民不能自动知道死因。',
      knowledgeRefs: [
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.npcAhe,
        SOURCE_REFS.placeBaishuiFerry,
      ],
    },
    storyProtected: false,
    silentZoneAware: true,
    provenance: 'proposed',
    sourceRefs: [SOURCE_REFS.npcPharmacyKeeper, SOURCE_REFS.placeBaishuiFerry],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.changqi.terminal-demo',
    actor: WORLD_ACTOR_REFS.changqi,
    dueTick: NUMBERS.schedulePolicy.terminalDemo.dueTick,
    location: WORLD_LOCATION_REFS.foothillPavilion,
    intent: {
      summary: `确定性示范：常青在柳坡采 ${NUMBERS.changqi.dailyHarvest} 份白节根后遇巡山号，躲进湿滑坡面滑倒死亡；生成遗藏并扣人口 ${NUMBERS.populationPolicy.deaths.amount}。`,
      rationale:
        '死亡必须有关闭 LLM 也能跑的确定性命中与可回看证据；地点避开旧泊位静默区。',
      knowledgeRefs: [
        SOURCE_REFS.placeFoothillPavilion,
        SOURCE_REFS.areaTaiyue,
        SOURCE_REFS.npcPharmacyKeeper,
      ],
    },
    storyProtected: false,
    silentZoneAware: true,
    provenance: 'provisional',
    sourceRefs: [SOURCE_REFS.placeFoothillPavilion, SOURCE_REFS.areaTaiyue],
  }),
  WorldScheduleSeedV1Schema.parse({
    version: 1,
    scheduleId: 'schedule.cache.changqi.decay',
    actor: { kind: 'world', id: 'world.baishui' },
    dueTick: NUMBERS.schedulePolicy.cacheDecay.dueTick,
    location: WORLD_LOCATION_REFS.foothillPavilion,
    intent: {
      summary: `常青遗藏 ${NUMBERS.schedulePolicy.cacheDecay.dueTick} 个世界日无人认领则衰败：白节根腐烂或被动物拖走，木牌与短刀散失，并记录可审计事实。`,
      rationale: '衰败不能静默删除；遗藏状态、物品、地点和时间必须可回看。',
      knowledgeRefs: [SOURCE_REFS.placeFoothillPavilion],
    },
    storyProtected: false,
    silentZoneAware: true,
    provenance: 'provisional',
    sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
  }),
];
