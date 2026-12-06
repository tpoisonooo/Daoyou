import {
  BAISHUI_GROWTH_PROFILE_ID,
  BAISHUI_GROWTH_RULE_IDS,
  BAISHUI_ITEM_IDS,
  BAISHUI_RESOURCE_IDS,
} from './ids.js';
import { BAISHUI_PROVISIONAL_PROFILE as NUMBERS } from './provisional.js';
import { SOURCE_REFS, WORLD_LOCATION_REFS } from './refs.js';
import {
  WorldHerbGrowthProfileV1Schema,
  WorldResourceSeedV1Schema,
  type WorldHerbGrowthProfileV1,
  type WorldResourceSeedV1,
} from './schemas.js';

const foothillPavilion = WORLD_LOCATION_REFS.foothillPavilion;
const baishuiFerry = WORLD_LOCATION_REFS.baishuiFerry;

export const WORLD_SIMULATION_RESOURCES: readonly WorldResourceSeedV1[] = [
  WorldResourceSeedV1Schema.parse({
    version: 1,
    resource: {
      version: 1,
      resourceId: BAISHUI_RESOURCE_IDS.herb,
      displayName: '白节根',
      accounting: 'renewable',
      unit: '份',
      divisible: false,
      stackable: true,
      transferable: true,
      naturallyGrowing: true,
      destructible: true,
      maxAmount: NUMBERS.herb.worldMaxAmount,
    },
    itemIds: [BAISHUI_ITEM_IDS.herb],
    sourceRefs: [
      SOURCE_REFS.materialNingxiRoot,
      SOURCE_REFS.storyFoundationPill,
    ],
    notes: {
      text: '既有炼丹材料 story.herb.ningxi-root：名称白节根，凡品、土属性，根皮黄褐、节上泛白；第十三章丹方用量为两份。',
      provenance: 'source',
      sourceRefs: [
        SOURCE_REFS.materialNingxiRoot,
        SOURCE_REFS.storyFoundationPill,
      ],
    },
  }),
  WorldResourceSeedV1Schema.parse({
    version: 1,
    resource: {
      version: 1,
      resourceId: BAISHUI_RESOURCE_IDS.population,
      displayName: '白水镇民',
      accounting: 'renewable',
      unit: '人',
      divisible: false,
      stackable: false,
      transferable: false,
      naturallyGrowing: true,
      destructible: true,
      maxAmount: NUMBERS.populationPolicy.worldMaxAmount,
    },
    itemIds: [],
    sourceRefs: [
      SOURCE_REFS.placeBaishuiTown,
      SOURCE_REFS.storyBaishuiMedicine,
    ],
    notes: {
      text: '聚合人口只记白水镇一个 cohort；角色构成只是描述性分项，不与总人口相加。',
      provenance: 'proposed',
      sourceRefs: [SOURCE_REFS.placeBaishuiTown, SOURCE_REFS.npcPharmacyKeeper],
    },
  }),
];

export const BAISHUI_HERB_GROWTH_PROFILE: WorldHerbGrowthProfileV1 =
  WorldHerbGrowthProfileV1Schema.parse({
    version: 1,
    profileId: BAISHUI_GROWTH_PROFILE_ID,
    resourceId: BAISHUI_RESOURCE_IDS.herb,
    defaultSeason: 'spring',
    seasons: [
      {
        version: 1,
        ruleId: BAISHUI_GROWTH_RULE_IDS.spring,
        season: 'spring',
        rates: [
          {
            location: foothillPavilion,
            amountPerTick: NUMBERS.herb.growth.spring.foothill,
          },
          {
            location: baishuiFerry,
            amountPerTick: NUMBERS.herb.growth.spring.ferry,
          },
        ],
      },
      {
        version: 1,
        ruleId: BAISHUI_GROWTH_RULE_IDS.summer,
        season: 'summer',
        rates: [
          {
            location: foothillPavilion,
            amountPerTick: NUMBERS.herb.growth.summer.foothill,
          },
          {
            location: baishuiFerry,
            amountPerTick: NUMBERS.herb.growth.summer.ferry,
          },
        ],
      },
      {
        version: 1,
        ruleId: BAISHUI_GROWTH_RULE_IDS.autumn,
        season: 'autumn',
        rates: [
          {
            location: foothillPavilion,
            amountPerTick: NUMBERS.herb.growth.autumn.foothill,
          },
          {
            location: baishuiFerry,
            amountPerTick: NUMBERS.herb.growth.autumn.ferry,
          },
        ],
      },
      {
        version: 1,
        ruleId: BAISHUI_GROWTH_RULE_IDS.winter,
        season: 'winter',
        rates: [
          {
            location: foothillPavilion,
            amountPerTick: NUMBERS.herb.growth.winter.foothill,
          },
          {
            location: baishuiFerry,
            amountPerTick: NUMBERS.herb.growth.winter.ferry,
          },
        ],
      },
    ],
    recovering: {
      version: 1,
      ruleId: BAISHUI_GROWTH_RULE_IDS.recovering,
      thresholdPercentOfCapacity:
        NUMBERS.herb.growth.recovering.thresholdPercentOfCapacity,
      durationTicks: NUMBERS.herb.growth.recovering.durationTicks,
      multiplierNumerator: NUMBERS.herb.growth.recovering.multiplierNumerator,
      multiplierDenominator:
        NUMBERS.herb.growth.recovering.multiplierDenominator,
      appliesTo: [foothillPavilion, baishuiFerry],
    },
    dormant: {
      version: 1,
      ruleId: BAISHUI_GROWTH_RULE_IDS.dormant,
      durationTicks: NUMBERS.herb.growth.dormant.durationTicks,
      appliesTo: [foothillPavilion, baishuiFerry],
      amountPerTick: NUMBERS.herb.growth.dormant.amountPerTick,
    },
  });
