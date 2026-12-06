import { BAISHUI_RESOURCE_IDS, BAISHUI_TERMINAL_DEMO_ID } from './ids.js';
import { SOURCE_REFS, WORLD_ACTOR_REFS, WORLD_LOCATION_REFS } from './refs.js';
import {
  WorldBaishuiProvisionalProfileV1Schema,
  type WorldBaishuiProvisionalProfileV1,
} from './schemas.js';

const foothillPavilion = WORLD_LOCATION_REFS.foothillPavilion;
const baishuiFerry = WORLD_LOCATION_REFS.baishuiFerry;

const TOWN_GATHERERS_RATE = { amount: '7', everyTicks: 1 } as const;
const CHANGQI_HARVEST_RATE = { amount: '3', everyTicks: 2 } as const;
const TERMINAL_TICK = 0 as const;

export const BAISHUI_PROVISIONAL_PROFILE: WorldBaishuiProvisionalProfileV1 =
  WorldBaishuiProvisionalProfileV1Schema.parse({
    version: 1,
    provenance: 'provisional',
    sourceRefs: [
      SOURCE_REFS.placeFoothillPavilion,
      SOURCE_REFS.placeBaishuiFerry,
      SOURCE_REFS.placeBaishuiTown,
      SOURCE_REFS.npcPharmacyKeeper,
      SOURCE_REFS.materialNingxiRoot,
      SOURCE_REFS.storyFoundationPill,
    ],
    herb: {
      version: 1,
      worldMaxAmount: '10000',
      harvestPolicy: {
        singleHarvestMax: '3',
        maxDailyGrowthPerTick: '10',
        harvestLocations: [foothillPavilion, baishuiFerry],
        recoveringThresholdPercentOfCapacity: 20,
        recoveringDurationTicks: 3,
        dormantDurationTicks: 5,
      },
      stocks: {
        foothill: { amount: '18', capacity: '40' },
        ferry: { amount: '72', capacity: '150' },
        pharmacy: { amount: '18', capacity: '60' },
      },
      growth: {
        spring: { foothill: '2', ferry: '10' },
        summer: { foothill: '1', ferry: '6' },
        autumn: { foothill: '2', ferry: '8' },
        winter: { foothill: '0', ferry: '2' },
        recovering: {
          thresholdPercentOfCapacity: 20,
          durationTicks: 3,
          multiplierNumerator: 1,
          multiplierDenominator: 2,
        },
        dormant: {
          durationTicks: 5,
          amountPerTick: '0',
        },
      },
    },
    populationPolicy: {
      version: 1,
      worldMaxAmount: '10000',
      initialSize: '220',
      capacity: '260',
      roleCounts: {
        boatWorkers: 12,
        gatherers: 8,
        shopHands: 6,
        dependents: 30,
      },
      births: { amount: '1', everyTicks: 60 },
      deaths: { amount: '1', everyTicks: 45 },
      migrationCheckEveryTicks: 7,
      migrationPolicy: {
        version: 1,
        checkEveryTicks: 7,
        admission: {
          populationDeltaMin: 1,
          populationDeltaMax: 3,
          minTurnoverDaysAtLeast: 6,
          maxDeficitPerTick: '0',
          minimumTrustScore: 100000,
        },
        departure: {
          populationDeltaMin: -2,
          populationDeltaMax: -1,
          maxDeficitDaysAtOrBelow: 7,
          turnoverDaysBelow: 2,
          minimumFearScore: 400000,
        },
        lowPopulation: {
          belowCapacityPercent: 70,
          populationDeltaMin: -2,
          populationDeltaMax: -1,
        },
      },
      zeroStockCrisisTicks: 3,
      crisisDepartures: '3',
      crisisDeaths: '1',
      gathererTerminalRoleDelta: -1,
      gathererReplacement: {
        afterTicks: 7,
        minimumPopulation: '200',
        minimumTrustScore: 100000,
        supplyPerTick: '1',
      },
    },
    changqi: {
      dailyHarvest: '3',
      terminalTick: TERMINAL_TICK,
      townPopulationAfterDeath: '219',
    },
    schedulePolicy: {
      version: 1,
      aheFerry: { firstDueTick: 0, everyTicks: 1 },
      townFerry: { firstDueTick: 0, everyTicks: 1 },
      patrol: { foothillFirstDueTick: 1, ferryFirstDueTick: 2, everyTicks: 2 },
      wanqiaoOrder: { firstDueTick: 0, everyTicks: 7 },
      pharmacyFlows: { firstDueTick: 0, everyTicks: 1 },
      populationCheck: { firstDueTick: 7, everyTicks: 7 },
      searchChangqi: { dueTick: 1 },
      terminalDemo: { dueTick: 0 },
      cacheDecay: { dueTick: 5 },
    },
    pharmacy: {
      version: 1,
      resourceId: BAISHUI_RESOURCE_IDS.herb,
      residentConsumptionPerTick: '6',
      spoilagePerTick: '1',
      huangfengTaxPerTick: '1',
      huangfengTaxPercentOfHarvest: 10,
      wanqiaoOrderAmount: '4',
      wanqiaoOrderEveryTicks: 7,
      baselineInflow: {
        routines: [
          {
            routineId: 'routine.baishui-town.ferry-harvest',
            actor: WORLD_ACTOR_REFS.townPopulace,
            location: baishuiFerry,
            rate: TOWN_GATHERERS_RATE,
            startsAtTick: 0,
            note: {
              text: `镇里采药人（除常青外）每 ${TOWN_GATHERERS_RATE.everyTicks} 日合计从下游苇丛采 ${TOWN_GATHERERS_RATE.amount} 份白节根，作为药铺基础流入；不另建采药人 cohort。`,
              provenance: 'provisional',
              sourceRefs: [
                SOURCE_REFS.placeBaishuiFerry,
                SOURCE_REFS.npcPharmacyKeeper,
              ],
            },
          },
          {
            routineId: 'routine.changqi.foothill-harvest',
            actor: WORLD_ACTOR_REFS.changqi,
            location: foothillPavilion,
            rate: CHANGQI_HARVEST_RATE,
            startsAtTick: 0,
            stopsAfterNpcTerminal: WORLD_ACTOR_REFS.changqi,
            supersededByTerminalDemoId: BAISHUI_TERMINAL_DEMO_ID,
            note: {
              text: `常青每 ${CHANGQI_HARVEST_RATE.everyTicks} 日从柳坡采 ${CHANGQI_HARVEST_RATE.amount} 份，均值 ${Number(CHANGQI_HARVEST_RATE.amount) / CHANGQI_HARVEST_RATE.everyTicks}/日；第 ${TERMINAL_TICK + 1} 日的 ${CHANGQI_HARVEST_RATE.amount} 份由确定性终局结算，执行器不得重复跑同日例行采摘。`,
              provenance: 'provisional',
              sourceRefs: [
                SOURCE_REFS.placeFoothillPavilion,
                SOURCE_REFS.npcPharmacyKeeper,
              ],
            },
          },
        ],
        averagePerTick: { numerator: '17', denominator: 2 },
      },
      outflowAveragePerTick: { numerator: '60', denominator: 7 },
      baselineDeficitPerTick: { numerator: '1', denominator: 14 },
      deficitPolicy: {
        tightWhenDeficitDaysAtOrBelow: 7,
        crisisWhenDeficitDaysAtOrBelow: 3,
        lowTurnoverWhenDaysBelow: 3,
        patrolTighteningHarvestReductionPerTick: '1',
        afterChangqiTerminal: {
          inflowPerTick: { numerator: '7', denominator: 1 },
          deficitPerTick: { numerator: '11', denominator: 7 },
          daysToZeroAtInitialStock: { numerator: '126', denominator: 11 },
        },
        afterPatrolTightening: {
          inflowPerTick: { numerator: '6', denominator: 1 },
          deficitPerTick: { numerator: '18', denominator: 7 },
          daysToZeroAtInitialStock: { numerator: '7', denominator: 1 },
        },
      },
      orderPolicy: {
        overdueTicks: 2,
        priority: 'residents-first',
      },
    },
    cachePolicy: {
      version: 1,
      decayAfterTicks: 5,
      herbQuantity: '3',
      tallyQuantity: '1',
      knifeQuantity: '1',
      claimOrder: [
        'player-when-present',
        'baishui-town-populace',
        'huangfeng',
        'wanqiao',
      ],
      aheNeverClaims: true,
      backpackRequired: true,
    },
    ahe: {
      version: 1,
      meaningfulRelationCapacity: 6,
      afterDeparture: {
        familiarity: 150000,
        trust: 50000,
        debt: 0,
        fear: 0,
      },
      afterBaishui: {
        familiarity: 250000,
        trust: 80000,
        debt: 0,
        fear: 0,
      },
    },
  });
