import {
  BAISHUI_CACHE_IDS,
  BAISHUI_COHORT_ID,
  BAISHUI_SCHEDULE_IDS,
  BAISHUI_SILENT_ZONE_FACILITY_ID,
  BAISHUI_TERMINAL_DEMO_ID,
  WORLD_SIMULATION_WORLD_ID,
} from './ids.js';
import { BAISHUI_PROVISIONAL_PROFILE as NUMBERS } from './provisional.js';
import { SOURCE_REFS, WORLD_ACTOR_REFS, WORLD_LOCATION_REFS } from './refs.js';
import {
  WorldBaishuiLivingRoutinesV1Schema,
  type WorldBaishuiLivingRouteV1,
  type WorldBaishuiLivingRoutinesV1,
  type WorldBaishuiLivingStandingFlowV1,
  type WorldBaishuiScheduleHandlerV1,
} from './schemas.js';

export const BAISHUI_LIVING_ROUTE_IDS = {
  aheMorningFerry: 'route.ahe.morning-ferry',
  huangfengPatrol: 'route.huangfeng.patrol',
} as const;

export const BAISHUI_SCHEDULE_HANDLER_KEYS = {
  aheDailyFerry: 'ahe.daily-ferry',
  townDawnFerry: 'baishui-town.dawn-ferry',
  huangfengPatrolFoothill: 'huangfeng.patrol.foothill',
  huangfengPatrolFerry: 'huangfeng.patrol.ferry',
  wanqiaoHerbOrder: 'wanqiao.herb-order',
  pharmacyConsumption: 'baishui-town.pharmacy-consumption',
  huangfengDrugTax: 'huangfeng.drug-tax',
  populationCheck: 'baishui-town.population-check',
  births: 'baishui-town.births',
  deaths: 'baishui-town.deaths',
  searchChangqi: 'baishui-town.search-changqi',
  changqiTerminalDemo: 'changqi.terminal-demo',
  cacheChangqiDecay: 'cache.changqi.decay',
} as const;

export const BAISHUI_STANDING_FLOW_HANDLER_KEYS = {
  townGathererInflow: 'pharmacy.gatherer-inflow',
  changqiHarvest: 'changqi.daily-harvest',
} as const;

const foothillPavilion = WORLD_LOCATION_REFS.foothillPavilion;
const baishuiFerry = WORLD_LOCATION_REFS.baishuiFerry;
const baishuiTown = WORLD_LOCATION_REFS.baishuiTown;
const villageFerry = WORLD_LOCATION_REFS.villageFerry;

const AHE_MORNING_FERRY_ROUTE: WorldBaishuiLivingRouteV1 = {
  version: 1,
  routeId: BAISHUI_LIVING_ROUTE_IDS.aheMorningFerry,
  actor: WORLD_ACTOR_REFS.ahe,
  summary: {
    text: '阿禾天亮前在村口渡按客簿点名、装药，顺流到山脚接引亭卸药，再下行到白水渡交货，傍晚逆流回村口；剧情幕优先于任何环境排队，且从不驶入芦苇口旧泊位。',
    provenance: 'proposed',
    sourceRefs: [
      SOURCE_REFS.storyDeparture,
      SOURCE_REFS.storyBaishui,
      SOURCE_REFS.performanceMorning,
      SOURCE_REFS.facilityReedBerth,
    ],
  },
  storyEncounterPrecedence: true,
  silentZoneAware: true,
  forbiddenFacilityIds: [BAISHUI_SILENT_ZONE_FACILITY_ID],
  steps: [
    {
      version: 1,
      stepId: 'step.ahe.passenger-book',
      order: 0,
      location: villageFerry,
      facilityRefId: SOURCE_REFS.facilityPassengerBook.refId,
      activityKey: 'activity.ahe.collect-passengers-and-herbs',
      visibleEvidence: {
        text: '阿禾在船头按客簿点名，把药婆托带的药包收进船篷，赶在药铺开门前开船。',
        provenance: 'source',
        sourceRefs: [
          SOURCE_REFS.facilityPassengerBook,
          SOURCE_REFS.storyDeparture,
          SOURCE_REFS.performanceMorning,
        ],
      },
    },
    {
      version: 1,
      stepId: 'step.ahe.foothill-unload',
      order: 1,
      location: foothillPavilion,
      facilityRefId: SOURCE_REFS.facilityFoothillLanding.refId,
      activityKey: 'activity.ahe.unload-herbs-and-passengers',
      visibleEvidence: {
        text: '船靠山脚柳树渡埠，阿禾卸下药包，让持路帖的乘客从石阶上接引亭。',
        provenance: 'source',
        sourceRefs: [
          SOURCE_REFS.facilityFoothillLanding,
          SOURCE_REFS.storyBaishui,
          SOURCE_REFS.performanceAheAsk,
        ],
      },
    },
    {
      version: 1,
      stepId: 'step.ahe.baishui-delivery',
      order: 2,
      location: baishuiFerry,
      facilityRefId: SOURCE_REFS.facilityFerryBerth.refId,
      activityKey: 'activity.ahe.deliver-downstream-cargo',
      visibleEvidence: {
        text: '阿禾顺本岸下行，过了河弯把余货卸在白水渡石阶；他不横渡到镇，也不进芦苇后的旧泊位。',
        provenance: 'source',
        sourceRefs: [
          SOURCE_REFS.facilityFerryBerth,
          SOURCE_REFS.storyBaishui,
          SOURCE_REFS.performanceWait,
          SOURCE_REFS.facilityReedBerth,
        ],
      },
    },
    {
      version: 1,
      stepId: 'step.ahe.return-village',
      order: 3,
      location: villageFerry,
      facilityRefId: SOURCE_REFS.facilityPassengerBook.refId,
      activityKey: 'activity.ahe.return-upstream',
      visibleEvidence: {
        text: '傍晚阿禾逆流回村口渡，把船系回窗下，等第二天的客簿与药包。',
        provenance: 'proposed',
        sourceRefs: [
          SOURCE_REFS.placeVillageFerry,
          SOURCE_REFS.performanceAheAsk,
        ],
      },
    },
  ],
};

const HUANGFENG_PATROL_ROUTE: WorldBaishuiLivingRouteV1 = {
  version: 1,
  routeId: BAISHUI_LIVING_ROUTE_IDS.huangfengPatrol,
  actor: WORLD_ACTOR_REFS.huangfeng,
  summary: {
    text: `黄枫谷巡山每 ${NUMBERS.schedulePolicy.patrol.everyTicks} 日交替经过接引亭与白水渡：查采药、查货并抽税，只在坡面和渡埠停留，不进入芦苇口旧泊位。`,
    provenance: 'provisional',
    sourceRefs: [
      SOURCE_REFS.areaTaiyue,
      SOURCE_REFS.placeFoothillPavilion,
      SOURCE_REFS.facilityFerryBerth,
    ],
  },
  storyEncounterPrecedence: false,
  silentZoneAware: true,
  forbiddenFacilityIds: [BAISHUI_SILENT_ZONE_FACILITY_ID],
  steps: [
    {
      version: 1,
      stepId: 'step.huangfeng.foothill-patrol',
      order: 0,
      location: foothillPavilion,
      facilityRefId: SOURCE_REFS.facilityFoothillLanding.refId,
      activityKey: 'activity.huangfeng.patrol-foothill-slope',
      visibleEvidence: {
        text: '巡山弟子沿柳坡与石阶走动，看见采药人先驱离再查货，号声从山道方向传来。',
        provenance: 'provisional',
        sourceRefs: [SOURCE_REFS.areaTaiyue, SOURCE_REFS.placeFoothillPavilion],
      },
    },
    {
      version: 1,
      stepId: 'step.huangfeng.ferry-inspection',
      order: 1,
      location: baishuiFerry,
      facilityRefId: SOURCE_REFS.facilityFerryBerth.refId,
      activityKey: 'activity.huangfeng.inspect-ferry-cargo-and-tax',
      visibleEvidence: {
        text: '巡山在白水渡石阶与泊位翻看药篓、按采药量抽税，只停在渡埠，不往芦苇后的旧泊位去。',
        provenance: 'provisional',
        sourceRefs: [
          SOURCE_REFS.facilityFerryBerth,
          SOURCE_REFS.placeBaishuiFerry,
          SOURCE_REFS.storyBaishuiLamp,
        ],
      },
    },
  ],
};

function baselineRoutine(routineId: string) {
  const routine = NUMBERS.pharmacy.baselineInflow.routines.find(
    (candidate) => candidate.routineId === routineId,
  );
  if (!routine) {
    throw new Error(`Missing provisional herb routine: ${routineId}`);
  }
  return routine;
}

const townGathererRoutine = baselineRoutine(
  'routine.baishui-town.ferry-harvest',
);
const changqiHarvestRoutine = baselineRoutine(
  'routine.changqi.foothill-harvest',
);

const TOWN_GATHERER_FLOW: WorldBaishuiLivingStandingFlowV1 = {
  version: 1,
  flowId: townGathererRoutine.routineId,
  handlerKey: BAISHUI_STANDING_FLOW_HANDLER_KEYS.townGathererInflow,
  actor: townGathererRoutine.actor,
  location: townGathererRoutine.location,
  resourceId: NUMBERS.pharmacy.resourceId,
  rate: townGathererRoutine.rate,
  startsAtTick: townGathererRoutine.startsAtTick,
  note: townGathererRoutine.note,
};

const CHANGQI_HARVEST_FLOW: WorldBaishuiLivingStandingFlowV1 = {
  version: 1,
  flowId: changqiHarvestRoutine.routineId,
  handlerKey: BAISHUI_STANDING_FLOW_HANDLER_KEYS.changqiHarvest,
  actor: changqiHarvestRoutine.actor,
  location: changqiHarvestRoutine.location,
  resourceId: NUMBERS.pharmacy.resourceId,
  rate: changqiHarvestRoutine.rate,
  startsAtTick: changqiHarvestRoutine.startsAtTick,
  stopsAfterNpcTerminal: changqiHarvestRoutine.stopsAfterNpcTerminal,
  supersededByTerminalDemoId: changqiHarvestRoutine.supersededByTerminalDemoId,
  note: changqiHarvestRoutine.note,
};

type BaishuiScheduleId =
  (typeof BAISHUI_SCHEDULE_IDS)[keyof typeof BAISHUI_SCHEDULE_IDS];

export const BAISHUI_SCHEDULE_HANDLERS = {
  [BAISHUI_SCHEDULE_IDS.aheDailyFerry]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.aheDailyFerry,
    routeId: BAISHUI_LIVING_ROUTE_IDS.aheMorningFerry,
    storyEncounterPrecedence: true,
    silentZoneAware: true,
    claimsCaches: false,
  },
  [BAISHUI_SCHEDULE_IDS.townDawnFerry]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.townDawnFerry,
    from: baishuiTown,
    to: baishuiFerry,
    deferDuringStoryWindow: true,
    permanentStopAllowed: false,
    silentZoneAware: true,
  },
  [BAISHUI_SCHEDULE_IDS.huangfengPatrolFoothill]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.huangfengPatrolFoothill,
    routeId: BAISHUI_LIVING_ROUTE_IDS.huangfengPatrol,
    patrolLeg: 'foothill',
    announceWithHorn: true,
    silentZoneAware: true,
  },
  [BAISHUI_SCHEDULE_IDS.huangfengPatrolFerry]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.huangfengPatrolFerry,
    routeId: BAISHUI_LIVING_ROUTE_IDS.huangfengPatrol,
    patrolLeg: 'ferry',
    announceWithHorn: true,
    silentZoneAware: true,
  },
  [BAISHUI_SCHEDULE_IDS.wanqiaoHerbOrder]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.wanqiaoHerbOrder,
    destination: baishuiTown,
    resourceId: NUMBERS.pharmacy.resourceId,
    orderAmount: NUMBERS.pharmacy.wanqiaoOrderAmount,
    orderEveryTicks: NUMBERS.pharmacy.wanqiaoOrderEveryTicks,
    overdueTicks: NUMBERS.pharmacy.orderPolicy.overdueTicks,
    priority: 'residents-first',
    ledger: 'external-account',
  },
  [BAISHUI_SCHEDULE_IDS.pharmacyConsumption]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.pharmacyConsumption,
    location: baishuiTown,
    resourceId: NUMBERS.pharmacy.resourceId,
    residentConsumptionPerTick: NUMBERS.pharmacy.residentConsumptionPerTick,
    spoilagePerTick: NUMBERS.pharmacy.spoilagePerTick,
    priority: 'residents-first',
    ledger: 'location-stock',
  },
  [BAISHUI_SCHEDULE_IDS.huangfengDrugTax]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.huangfengDrugTax,
    location: baishuiTown,
    resourceId: NUMBERS.pharmacy.resourceId,
    taxPerTick: NUMBERS.pharmacy.huangfengTaxPerTick,
    taxPercentOfHarvest: NUMBERS.pharmacy.huangfengTaxPercentOfHarvest,
    destination: 'external-account',
  },
  [BAISHUI_SCHEDULE_IDS.populationCheck]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.populationCheck,
    cohortId: BAISHUI_COHORT_ID,
    migrationPolicy: NUMBERS.populationPolicy.migrationPolicy,
    gathererReplacement: NUMBERS.populationPolicy.gathererReplacement,
  },
  [BAISHUI_SCHEDULE_IDS.births]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.births,
    cohortId: BAISHUI_COHORT_ID,
    rate: NUMBERS.populationPolicy.births,
  },
  [BAISHUI_SCHEDULE_IDS.deaths]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.deaths,
    cohortId: BAISHUI_COHORT_ID,
    rate: NUMBERS.populationPolicy.deaths,
  },
  [BAISHUI_SCHEDULE_IDS.searchChangqi]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.searchChangqi,
    missingNpc: WORLD_ACTOR_REFS.changqi,
    dueTick: NUMBERS.schedulePolicy.searchChangqi.dueTick,
    searchRoute: [baishuiFerry, foothillPavilion],
    witnessRefs: [
      SOURCE_REFS.npcAhe,
      SOURCE_REFS.npcPharmacyKeeper,
      SOURCE_REFS.facilityTownFerry,
      SOURCE_REFS.performanceAskBoatman,
    ],
    silentZoneAware: true,
    claimsCache: false,
  },
  [BAISHUI_SCHEDULE_IDS.changqiTerminalDemo]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.changqiTerminalDemo,
    demoId: BAISHUI_TERMINAL_DEMO_ID,
    location: foothillPavilion,
    cacheId: BAISHUI_CACHE_IDS.changqiFoothillSlope,
    harvestAmount: NUMBERS.changqi.dailyHarvest,
    populationDeaths: NUMBERS.populationPolicy.deaths.amount,
    silentZoneAware: true,
  },
  [BAISHUI_SCHEDULE_IDS.cacheChangqiDecay]: {
    handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.cacheChangqiDecay,
    cacheId: BAISHUI_CACHE_IDS.changqiFoothillSlope,
    location: foothillPavilion,
    decayAfterTicks: NUMBERS.cachePolicy.decayAfterTicks,
    claimOrder: NUMBERS.cachePolicy.claimOrder,
    thirdPartyClaimOrder: [
      WORLD_ACTOR_REFS.townPopulace,
      WORLD_ACTOR_REFS.huangfeng,
      WORLD_ACTOR_REFS.wanqiao,
    ],
    thirdPartyClaimBeforeDecayTicks: NUMBERS.cachePolicy.decayAfterTicks,
    aheNeverClaims: NUMBERS.cachePolicy.aheNeverClaims,
    silentZoneAware: true,
  },
} satisfies Record<BaishuiScheduleId, WorldBaishuiScheduleHandlerV1>;

const scheduleHandlerBindings = Object.entries(BAISHUI_SCHEDULE_HANDLERS).map(
  ([scheduleId, handler]) => ({
    version: 1 as const,
    scheduleId,
    handler,
  }),
);

export const BAISHUI_LIVING_ROUTINES: WorldBaishuiLivingRoutinesV1 =
  WorldBaishuiLivingRoutinesV1Schema.parse({
    version: 1,
    worldId: WORLD_SIMULATION_WORLD_ID,
    provenance: 'provisional',
    sourceRefs: [
      SOURCE_REFS.areaMineValley,
      SOURCE_REFS.areaTaiyue,
      SOURCE_REFS.placeVillageFerry,
      SOURCE_REFS.placeFoothillPavilion,
      SOURCE_REFS.placeBaishuiFerry,
      SOURCE_REFS.placeBaishuiTown,
      SOURCE_REFS.facilityPassengerBook,
      SOURCE_REFS.facilityFoothillLanding,
      SOURCE_REFS.facilityFerryBerth,
      SOURCE_REFS.facilityTownFerry,
      SOURCE_REFS.facilityReedBerth,
      SOURCE_REFS.npcAhe,
      SOURCE_REFS.npcPharmacyKeeper,
      SOURCE_REFS.storyDeparture,
      SOURCE_REFS.storyBaishui,
      SOURCE_REFS.storyBaishuiLamp,
    ],
    routes: [AHE_MORNING_FERRY_ROUTE, HUANGFENG_PATROL_ROUTE],
    standingFlows: [TOWN_GATHERER_FLOW, CHANGQI_HARVEST_FLOW],
    scheduleHandlers: scheduleHandlerBindings,
  });
