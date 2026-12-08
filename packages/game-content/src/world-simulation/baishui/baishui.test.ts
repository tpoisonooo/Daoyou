import {
  canonicalizeWorldSimulationJson,
  compareWorldAmounts,
  parseWorldAmount,
  sameWorldLocation,
  WORLD_STABLE_ID_PATTERN,
  WorldStateV1Schema,
  type WorldActorRef,
  type WorldKnowledgeRef,
  type WorldLocationRef,
} from '@daoyou/game-domain/world-simulation';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FOUNDATION_LESSON_MATERIALS } from '../../alchemy/foundation-lesson.js';
import { ITEM_DEFINITIONS } from '../../items/registry.js';
import {
  getPerformanceScript,
  listPerformanceScripts,
} from '../../performance/catalog.js';
import { SECT_ORGANIZATION_DEFINITIONS } from '../../sect-organization/definitions.js';
import { COMBAT_V6_SECT_DEFINITIONS } from '../../sects/registry.js';
import { getStoryChapter } from '../../story/catalog.js';
import { getMapAreaContent, getMapPassage } from '../../world/areas.js';
import {
  getAllMapNodes,
  getAllSatelliteNodes,
  getAllSectLandmarks,
  getWorldMapLocation,
} from '../../world/map.js';
import {
  BAISHUI_HERB_GROWTH_PROFILE,
  BAISHUI_LIVING_ROUTE_IDS,
  BAISHUI_LIVING_ROUTINES,
  BAISHUI_POPULATION_DYNAMICS,
  BAISHUI_PROVISIONAL_PROFILE,
  BAISHUI_SCHEDULE_HANDLER_KEYS,
  BAISHUI_SCHEDULE_HANDLERS,
  BAISHUI_SCHEDULE_IDS,
  BAISHUI_SILENT_ZONE_FACILITY_ID,
  BAISHUI_STANDING_FLOW_HANDLER_KEYS,
  BAISHUI_TOWN_POPULATION_COHORT,
  CHANGQI_CACHE_TEMPLATE,
  CHANGQI_TERMINAL_DEMO,
  SOURCE_REFS,
  WORLD_ACTOR_REFS,
  WORLD_FACTION_SEEDS,
  WORLD_ITEM_SEEDS,
  WORLD_LOCATION_REFS,
  WORLD_LOCATION_SEEDS,
  WORLD_NPC_SEEDS,
  WORLD_SCHEDULE_SEEDS,
  WORLD_SIMULATION_FLOWS,
  WORLD_SIMULATION_RESOURCES,
  WORLD_SIMULATION_SEED_HASH,
  WORLD_SIMULATION_SEED_HASH_INPUT,
  WORLD_SIMULATION_SEED_PAYLOAD,
  WORLD_SIMULATION_SEED_STATE,
  WORLD_STORY_GUARD,
  WORLD_SUBJECT_DOCTRINES,
  WorldBaishuiLivingRoutinesV1Schema,
} from './index.js';

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isKnowledgeRef(value: unknown): value is WorldKnowledgeRef {
  if (!isRecord(value)) return false;
  return (
    Object.keys(value).length === 2 &&
    typeof value.source === 'string' &&
    typeof value.refId === 'string'
  );
}

function collectKnowledgeRefs(
  value: unknown,
  out: WorldKnowledgeRef[] = [],
): WorldKnowledgeRef[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKnowledgeRefs(item, out);
    return out;
  }
  if (!isRecord(value)) return out;
  if (isKnowledgeRef(value)) {
    out.push(value);
    return out;
  }
  for (const item of Object.values(value)) collectKnowledgeRefs(item, out);
  return out;
}

function isActorRef(value: unknown): value is WorldActorRef {
  if (!isRecord(value)) return false;
  return (
    Object.keys(value).length === 2 &&
    ['faction', 'npc', 'aggregate', 'player', 'world'].includes(
      value.kind as string,
    ) &&
    typeof value.id === 'string'
  );
}

function collectActorRefs(
  value: unknown,
  out: WorldActorRef[] = [],
): WorldActorRef[] {
  if (Array.isArray(value)) {
    for (const item of value) collectActorRefs(item, out);
    return out;
  }
  if (!isRecord(value)) return out;
  if (isActorRef(value)) {
    out.push(value);
    return out;
  }
  for (const item of Object.values(value)) collectActorRefs(item, out);
  return out;
}

function isLocationRef(value: unknown): value is WorldLocationRef {
  if (!isRecord(value)) return false;
  if (value.kind === 'area') {
    return (
      Object.keys(value).length === 3 &&
      typeof value.areaId === 'string' &&
      typeof value.placeId === 'string'
    );
  }
  if (value.kind === 'node') {
    return Object.keys(value).length === 2 && typeof value.nodeId === 'string';
  }
  return false;
}

function collectLocationRefs(
  value: unknown,
  out: WorldLocationRef[] = [],
): WorldLocationRef[] {
  if (Array.isArray(value)) {
    for (const item of value) collectLocationRefs(item, out);
    return out;
  }
  if (!isRecord(value)) return out;
  if (isLocationRef(value)) {
    out.push(value);
    return out;
  }
  for (const item of Object.values(value)) collectLocationRefs(item, out);
  return out;
}

const areaNodes = getAllMapNodes().filter((node) => 'region' in node);
const areaContents = new Map(
  areaNodes.map((node) => [node.id, getMapAreaContent(node.id)]),
);
const placeIds = new Set<string>();
const facilityIds = new Set<string>();
const mapNpcIds = new Set<string>();
for (const content of areaContents.values()) {
  for (const place of content?.places ?? []) {
    placeIds.add(place.id);
    for (const facility of place.scene?.facilities ?? []) {
      facilityIds.add(facility.id);
    }
    for (const npc of place.scene?.npcs ?? []) {
      mapNpcIds.add(npc.id);
    }
  }
}
const nodeIds = new Set([
  ...getAllMapNodes().map((node) => node.id),
  ...getAllSatelliteNodes().map((node) => node.id),
  ...getAllSectLandmarks().map((node) => node.id),
]);
const performanceScriptIds = new Set(
  listPerformanceScripts().map((script) => script.id),
);
const itemIds = new Set(ITEM_DEFINITIONS.map((item) => item.id));
const materialIds = new Set(Object.keys(FOUNDATION_LESSON_MATERIALS));
const sectIds = new Set(Object.keys(SECT_ORGANIZATION_DEFINITIONS));
const worldItemIds = new Set(WORLD_ITEM_SEEDS.map((item) => item.itemId));

function contentIdExists(id: string): boolean {
  return (
    nodeIds.has(id) ||
    placeIds.has(id) ||
    facilityIds.has(id) ||
    mapNpcIds.has(id) ||
    performanceScriptIds.has(id) ||
    itemIds.has(id) ||
    materialIds.has(id) ||
    sectIds.has(id) ||
    worldItemIds.has(id) ||
    getMapPassage(id) !== undefined
  );
}

function storyChapterExists(id: string): boolean {
  try {
    getStoryChapter(id);
    return true;
  } catch {
    return false;
  }
}

function knowledgeRefKey(ref: WorldKnowledgeRef): string {
  return `${ref.source}:${ref.refId}`;
}

function assertKnowledgeRef(ref: WorldKnowledgeRef): void {
  if (ref.source === 'content') {
    expect(
      contentIdExists(ref.refId),
      `unknown content ref: ${ref.refId}`,
    ).toBe(true);
    return;
  }
  if (ref.source === 'story-beat') {
    expect(
      storyChapterExists(ref.refId),
      `unknown story ref: ${ref.refId}`,
    ).toBe(true);
    return;
  }
  throw new Error(`Seed content cannot cite ${ref.source}:${ref.refId}`);
}

function locationKey(location: WorldLocationRef): string {
  return location.kind === 'area'
    ? `${location.areaId}/${location.placeId}`
    : location.nodeId;
}

function endpointKey(reference: {
  kind: string;
  areaId?: string;
  placeId?: string;
  spotId?: string;
}): string {
  if (reference.kind === 'area') {
    return `area/${reference.areaId}/${reference.placeId}`;
  }
  if (reference.kind === 'sect') return `sect/${reference.spotId}`;
  return 'cave';
}

function sha256(value: string): string {
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

type Fraction = { numerator: string; denominator: number };

function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a;
}

function fraction(numerator: bigint, denominator: bigint): Fraction {
  const divisor = gcd(numerator, denominator);
  return {
    numerator: (numerator / divisor).toString(),
    denominator: Number(denominator / divisor),
  };
}

function addFractions(left: Fraction, right: Fraction): Fraction {
  return fraction(
    parseWorldAmount(left.numerator) * BigInt(right.denominator) +
      parseWorldAmount(right.numerator) * BigInt(left.denominator),
    BigInt(left.denominator) * BigInt(right.denominator),
  );
}

function subtractFractions(left: Fraction, right: Fraction): Fraction {
  return fraction(
    parseWorldAmount(left.numerator) * BigInt(right.denominator) -
      parseWorldAmount(right.numerator) * BigInt(left.denominator),
    BigInt(left.denominator) * BigInt(right.denominator),
  );
}

function divideAmountByFraction(amount: string, rate: Fraction): Fraction {
  return fraction(
    parseWorldAmount(amount) * BigInt(rate.denominator),
    parseWorldAmount(rate.numerator),
  );
}

function findStock(placeId: string) {
  const location = WORLD_LOCATION_SEEDS.find(
    (seed) => seed.location.placeId === placeId,
  );
  expect(location, `missing location seed: ${placeId}`).toBeDefined();
  return location!.stocks[0];
}

const allKnowledgeRefs = collectKnowledgeRefs(WORLD_SIMULATION_SEED_PAYLOAD);
const allActorRefs = collectActorRefs(WORLD_SIMULATION_SEED_PAYLOAD);
const allLocationRefs = collectLocationRefs(WORLD_SIMULATION_SEED_PAYLOAD);

const factionSeedActors = new Set(
  WORLD_FACTION_SEEDS.filter((seed) => seed.seedKind === 'faction').map(
    (seed) => seed.identity.factionId,
  ),
);
const aggregateSeedActors = new Set(
  WORLD_FACTION_SEEDS.filter((seed) => seed.seedKind === 'aggregate').map(
    (seed) => seed.actor.id,
  ),
);
const npcSeedActors = new Set(
  WORLD_NPC_SEEDS.map((seed) => seed.identity.npcId),
);

describe('白水水路 seed 版本、引用与哈希', () => {
  it('uses a single versioned world seed at revision 0 and tick 0', () => {
    expect(WORLD_SIMULATION_SEED_PAYLOAD.metadata.ticksPerWorldDay).toBe(1);
    expect(WorldStateV1Schema.parse(WORLD_SIMULATION_SEED_STATE)).toEqual({
      version: 1,
      worldId: 'world.baishui',
      revision: 0,
      tick: 0,
      seedVersion: 1,
      seedHash: WORLD_SIMULATION_SEED_HASH,
    });
  });

  it('resolves every source reference against existing map, story, performance, item and sect content', () => {
    expect(allKnowledgeRefs.length).toBeGreaterThan(50);
    for (const ref of allKnowledgeRefs) assertKnowledgeRef(ref);
  });

  it('keeps every named source ref used by the seed payload', () => {
    const used = new Set(allKnowledgeRefs.map(knowledgeRefKey));
    for (const ref of Object.values(SOURCE_REFS)) {
      expect(used.has(knowledgeRefKey(ref)), `unused ref: ${ref.refId}`).toBe(
        true,
      );
    }
  });

  it('rejects player and unknown actor refs, and resolves every subject actor', () => {
    for (const actor of allActorRefs) {
      expect(actor.kind, 'seed content must not mint player actors').not.toBe(
        'player',
      );
      if (actor.kind === 'faction') {
        expect(factionSeedActors.has(actor.id)).toBe(true);
      } else if (actor.kind === 'aggregate') {
        expect(aggregateSeedActors.has(actor.id)).toBe(true);
      } else if (actor.kind === 'npc') {
        expect(npcSeedActors.has(actor.id)).toBe(true);
      } else {
        expect(actor.id).toBe('world.baishui');
      }
    }
  });

  it('resolves every location ref to an existing area place or map node', () => {
    for (const location of allLocationRefs) {
      if (location.kind === 'area') {
        const content = areaContents.get(location.areaId);
        expect(
          content?.places.some((place) => place.id === location.placeId),
          `unknown place: ${locationKey(location)}`,
        ).toBe(true);
      } else {
        expect(
          getWorldMapLocation(location.nodeId),
          `unknown node: ${location.nodeId}`,
        ).toBeDefined();
      }
    }
  });

  it('keeps stable content ids pattern-valid and unique per category', () => {
    const categories: string[][] = [
      WORLD_SIMULATION_RESOURCES.map((seed) => seed.resource.resourceId),
      BAISHUI_HERB_GROWTH_PROFILE.seasons
        .map((rule) => rule.ruleId)
        .concat(
          BAISHUI_HERB_GROWTH_PROFILE.recovering.ruleId,
          BAISHUI_HERB_GROWTH_PROFILE.dormant.ruleId,
        ),
      WORLD_ITEM_SEEDS.map((item) => item.itemId),
      [CHANGQI_CACHE_TEMPLATE.cacheId],
      ['wanqiao', 'huangfeng', 'baishui-town-populace', 'ahe', 'changqi'],
      WORLD_SUBJECT_DOCTRINES.map((doctrine) => doctrine.doctrineRef),
      WORLD_FACTION_SEEDS.map((seed) => seed.seedId),
      WORLD_NPC_SEEDS.map((seed) => seed.seedId),
      WORLD_SCHEDULE_SEEDS.map((schedule) => schedule.scheduleId),
      [WORLD_STORY_GUARD.guardId, CHANGQI_TERMINAL_DEMO.demoId],
      WORLD_STORY_GUARD.protectedNpcs.map((npc) => npc.protectionId),
      WORLD_SUBJECT_DOCTRINES.flatMap((doctrine) =>
        doctrine.assets.map((asset) => asset.assetId),
      ),
    ];
    for (const ids of categories) {
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) {
        expect(WORLD_STABLE_ID_PATTERN.test(id), `invalid id: ${id}`).toBe(
          true,
        );
      }
    }
  });

  it('keeps every stock, cohort, NPC state and demo on world.baishui', () => {
    const worldIds = [
      ...WORLD_LOCATION_SEEDS.flatMap((seed) =>
        seed.stocks.map((stock) => stock.worldId),
      ),
      BAISHUI_TOWN_POPULATION_COHORT.worldId,
      ...WORLD_NPC_SEEDS.map((seed) => seed.initialState.worldId),
      CHANGQI_TERMINAL_DEMO.worldId,
      WORLD_SIMULATION_SEED_PAYLOAD.metadata.worldId,
    ];
    expect(new Set(worldIds)).toEqual(new Set(['world.baishui']));
  });

  it('does not add map nodes, areas or sect landmarks', () => {
    expect(getAllMapNodes()).toHaveLength(23);
    expect(getAllSatelliteNodes()).toHaveLength(60);
    expect(getAllSectLandmarks()).toHaveLength(8);
  });

  it('includes the validated provisional profile in the canonical payload', () => {
    expect(WORLD_SIMULATION_SEED_PAYLOAD.provisionalProfile).toEqual(
      BAISHUI_PROVISIONAL_PROFILE,
    );
    expect(WORLD_SIMULATION_SEED_HASH_INPUT).toBe(
      canonicalizeWorldSimulationJson(WORLD_SIMULATION_SEED_PAYLOAD),
    );
    expect(sha256(WORLD_SIMULATION_SEED_HASH_INPUT)).toBe(
      WORLD_SIMULATION_SEED_HASH,
    );
    expect(WORLD_SIMULATION_SEED_STATE.seedHash).toBe(
      WORLD_SIMULATION_SEED_HASH,
    );
  });

  it('changes the canonical hash for every operative policy and flow category', () => {
    const tamperCases: Array<{
      category: string;
      mutate: (payload: any) => void;
    }> = [
      {
        category: 'clock',
        mutate: (payload) => {
          payload.metadata.ticksPerWorldDay = 2;
        },
      },
      {
        category: 'stock',
        mutate: (payload) => {
          payload.locations[0].stocks[0].amount = '19';
        },
      },
      {
        category: 'doctrine',
        mutate: (payload) => {
          payload.factionSeeds[0].doctrine.publicClaim.text += '（改）';
        },
      },
      {
        category: 'herb-harvest-bounds',
        mutate: (payload) => {
          payload.provisionalProfile.herb.harvestPolicy.singleHarvestMax = '4';
        },
      },
      {
        category: 'herb-growth-bounds',
        mutate: (payload) => {
          payload.provisionalProfile.herb.harvestPolicy.maxDailyGrowthPerTick =
            '11';
        },
      },
      {
        category: 'herb-growth-season',
        mutate: (payload) => {
          payload.provisionalProfile.herb.growth.spring.ferry = '11';
        },
      },
      {
        category: 'pharmacy-inflow-routine',
        mutate: (payload) => {
          payload.provisionalProfile.pharmacy.baselineInflow.routines[1].rate.amount =
            '4';
        },
      },
      {
        category: 'pharmacy-inflow-average',
        mutate: (payload) => {
          payload.provisionalProfile.pharmacy.baselineInflow.averagePerTick.numerator =
            '18';
        },
      },
      {
        category: 'pharmacy-resident-consumption',
        mutate: (payload) => {
          payload.provisionalProfile.pharmacy.residentConsumptionPerTick = '7';
        },
      },
      {
        category: 'pharmacy-wanqiao-order',
        mutate: (payload) => {
          payload.provisionalProfile.pharmacy.wanqiaoOrderAmount = '5';
        },
      },
      {
        category: 'pharmacy-huangfeng-tax',
        mutate: (payload) => {
          payload.provisionalProfile.pharmacy.huangfengTaxPerTick = '2';
        },
      },
      {
        category: 'pharmacy-deficit-policy',
        mutate: (payload) => {
          payload.provisionalProfile.pharmacy.deficitPolicy.afterChangqiTerminal.deficitPerTick.numerator =
            '12';
        },
      },
      {
        category: 'population-policy',
        mutate: (payload) => {
          payload.provisionalProfile.populationPolicy.births.everyTicks = 61;
        },
      },
      {
        category: 'population-migration-cadence',
        mutate: (payload) => {
          payload.provisionalProfile.populationPolicy.migrationPolicy.checkEveryTicks = 8;
        },
      },
      {
        category: 'population-admission-policy',
        mutate: (payload) => {
          payload.provisionalProfile.populationPolicy.migrationPolicy.admission.populationDeltaMax = 4;
        },
      },
      {
        category: 'population-departure-policy',
        mutate: (payload) => {
          payload.provisionalProfile.populationPolicy.migrationPolicy.departure.maxDeficitDaysAtOrBelow = 8;
        },
      },
      {
        category: 'population-low-population-policy',
        mutate: (payload) => {
          payload.provisionalProfile.populationPolicy.migrationPolicy.lowPopulation.belowCapacityPercent = 60;
        },
      },
      {
        category: 'population-gatherer-trust-policy',
        mutate: (payload) => {
          payload.provisionalProfile.populationPolicy.gathererReplacement.minimumTrustScore = 200000;
        },
      },
      {
        category: 'schedule-policy',
        mutate: (payload) => {
          payload.provisionalProfile.schedulePolicy.patrol.everyTicks = 3;
        },
      },
      {
        category: 'cache-policy',
        mutate: (payload) => {
          payload.provisionalProfile.cachePolicy.decayAfterTicks = 6;
        },
      },
      {
        category: 'ahe-relation-policy',
        mutate: (payload) => {
          payload.provisionalProfile.ahe.meaningfulRelationCapacity = 7;
        },
      },
      {
        category: 'changqi-policy',
        mutate: (payload) => {
          payload.provisionalProfile.changqi.terminalTick = 1;
        },
      },
    ];

    for (const { category, mutate } of tamperCases) {
      const changed = structuredClone(WORLD_SIMULATION_SEED_PAYLOAD);
      mutate(changed);
      const changedInput = canonicalizeWorldSimulationJson(changed);
      expect(changedInput, category).not.toBe(WORLD_SIMULATION_SEED_HASH_INPUT);
      expect(sha256(changedInput), category).not.toBe(
        WORLD_SIMULATION_SEED_HASH,
      );
    }
  });
});

describe('三处既有地点与白节根初始库存', () => {
  it('seeds exactly the three TN_YUE_01 places without new place ids', () => {
    expect(WORLD_LOCATION_SEEDS).toHaveLength(3);
    expect(
      WORLD_LOCATION_SEEDS.map((seed) => seed.location.placeId).sort(),
    ).toEqual(['baishui-ferry', 'baishui-town', 'foothill-pavilion']);
    for (const seed of WORLD_LOCATION_SEEDS) {
      expect(seed.location.areaId).toBe('TN_YUE_01');
    }
  });

  it('uses the structured provisional stocks and capacities', () => {
    expect(findStock('foothill-pavilion')).toMatchObject(
      BAISHUI_PROVISIONAL_PROFILE.herb.stocks.foothill,
    );
    expect(findStock('baishui-ferry')).toMatchObject(
      BAISHUI_PROVISIONAL_PROFILE.herb.stocks.ferry,
    );
    expect(findStock('baishui-town')).toMatchObject(
      BAISHUI_PROVISIONAL_PROFILE.herb.stocks.pharmacy,
    );
    for (const location of WORLD_LOCATION_SEEDS) {
      for (const stock of location.stocks) {
        expect(stock.stock.resourceId).toBe('herb.baijie-root');
        expect(
          compareWorldAmounts(stock.amount, stock.capacity),
        ).toBeLessThanOrEqual(0);
      }
    }
  });

  it('keeps the spring growth profile and all six growth rule ids', () => {
    const rates = (season: string) =>
      BAISHUI_HERB_GROWTH_PROFILE.seasons.find(
        (rule) => rule.season === season,
      )!.rates;
    const rateFor = (season: string, placeId: string) =>
      rates(season).find((rate) => rate.location.placeId === placeId)!
        .amountPerTick;

    expect(rateFor('spring', 'foothill-pavilion')).toBe(
      BAISHUI_PROVISIONAL_PROFILE.herb.growth.spring.foothill,
    );
    expect(rateFor('spring', 'baishui-ferry')).toBe(
      BAISHUI_PROVISIONAL_PROFILE.herb.growth.spring.ferry,
    );
    expect(rateFor('summer', 'foothill-pavilion')).toBe(
      BAISHUI_PROVISIONAL_PROFILE.herb.growth.summer.foothill,
    );
    expect(rateFor('summer', 'baishui-ferry')).toBe(
      BAISHUI_PROVISIONAL_PROFILE.herb.growth.summer.ferry,
    );
    expect(rateFor('autumn', 'foothill-pavilion')).toBe(
      BAISHUI_PROVISIONAL_PROFILE.herb.growth.autumn.foothill,
    );
    expect(rateFor('autumn', 'baishui-ferry')).toBe(
      BAISHUI_PROVISIONAL_PROFILE.herb.growth.autumn.ferry,
    );
    expect(rateFor('winter', 'foothill-pavilion')).toBe(
      BAISHUI_PROVISIONAL_PROFILE.herb.growth.winter.foothill,
    );
    expect(rateFor('winter', 'baishui-ferry')).toBe(
      BAISHUI_PROVISIONAL_PROFILE.herb.growth.winter.ferry,
    );
    expect(BAISHUI_HERB_GROWTH_PROFILE.recovering).toMatchObject({
      thresholdPercentOfCapacity:
        BAISHUI_PROVISIONAL_PROFILE.herb.growth.recovering
          .thresholdPercentOfCapacity,
      durationTicks:
        BAISHUI_PROVISIONAL_PROFILE.herb.growth.recovering.durationTicks,
      multiplierNumerator:
        BAISHUI_PROVISIONAL_PROFILE.herb.growth.recovering.multiplierNumerator,
      multiplierDenominator:
        BAISHUI_PROVISIONAL_PROFILE.herb.growth.recovering
          .multiplierDenominator,
    });
    expect(BAISHUI_HERB_GROWTH_PROFILE.dormant).toMatchObject({
      durationTicks:
        BAISHUI_PROVISIONAL_PROFILE.herb.growth.dormant.durationTicks,
      amountPerTick:
        BAISHUI_PROVISIONAL_PROFILE.herb.growth.dormant.amountPerTick,
    });
    expect(
      new Set([
        ...BAISHUI_HERB_GROWTH_PROFILE.seasons.map((rule) => rule.ruleId),
        BAISHUI_HERB_GROWTH_PROFILE.recovering.ruleId,
        BAISHUI_HERB_GROWTH_PROFILE.dormant.ruleId,
      ]).size,
    ).toBe(6);
    for (const rule of BAISHUI_HERB_GROWTH_PROFILE.seasons) {
      for (const rate of rule.rates) {
        expect(
          compareWorldAmounts(
            rate.amountPerTick,
            BAISHUI_PROVISIONAL_PROFILE.herb.harvestPolicy
              .maxDailyGrowthPerTick,
          ),
        ).toBeLessThanOrEqual(0);
      }
    }
    expect(
      BAISHUI_PROVISIONAL_PROFILE.herb.harvestPolicy.singleHarvestMax,
    ).toBe('3');
    expect(
      compareWorldAmounts(
        CHANGQI_TERMINAL_DEMO.preTerminalHarvest.amount,
        BAISHUI_PROVISIONAL_PROFILE.herb.harvestPolicy.singleHarvestMax,
      ),
    ).toBeLessThanOrEqual(0);
  });

  it('keeps only the pharmacy from growing, and no spirit-stone or food resource', () => {
    const town = WORLD_LOCATION_SEEDS.find(
      (seed) => seed.location.placeId === 'baishui-town',
    )!;
    expect(town.growth).toEqual({ naturallyGrows: false });
    expect(
      WORLD_SIMULATION_RESOURCES.map((seed) => seed.resource.resourceId),
    ).toEqual(['herb.baijie-root', 'population.residents']);
    expect(
      WORLD_SIMULATION_RESOURCES.every(
        (seed) =>
          !/spirit|stone|food|coin|currency/i.test(seed.resource.resourceId),
      ),
    ).toBe(true);
  });

  it('bounds all herb stocks by the world maximum and keeps the initial total at 108', () => {
    const maxAmount = WORLD_SIMULATION_RESOURCES.find(
      (seed) => seed.resource.resourceId === 'herb.baijie-root',
    )!.resource.maxAmount;
    const stocks = WORLD_LOCATION_SEEDS.flatMap((seed) => seed.stocks);
    const total = stocks.reduce(
      (sum, stock) => sum + parseWorldAmount(stock.amount),
      0n,
    );
    const expectedTotal = Object.values(
      BAISHUI_PROVISIONAL_PROFILE.herb.stocks,
    ).reduce((sum, stock) => sum + parseWorldAmount(stock.amount), 0n);
    expect(total).toBe(expectedTotal);
    for (const stock of stocks) {
      expect(compareWorldAmounts(stock.amount, maxAmount)).toBeLessThanOrEqual(
        0,
      );
      expect(
        compareWorldAmounts(stock.capacity, maxAmount),
      ).toBeLessThanOrEqual(0);
    }
  });

  it('documents the five resource, people, information and risk flows', () => {
    expect(WORLD_SIMULATION_FLOWS).toHaveLength(5);
    expect(
      new Set(WORLD_SIMULATION_FLOWS.map((flow) => flow.flowKind)),
    ).toEqual(new Set(['herb', 'people', 'information', 'risk']));
    for (const flow of WORLD_SIMULATION_FLOWS) {
      expect(flow.summary.text.length).toBeGreaterThan(0);
      expect(flow.bottleneck.text.length).toBeGreaterThan(0);
    }
  });
});

describe('暂定控制的结构化算术与日程派生', () => {
  const profile = BAISHUI_PROVISIONAL_PROFILE;

  it('keeps harvest bounds, stocks and growth rates internally consistent', () => {
    expect(
      profile.herb.harvestPolicy.recoveringThresholdPercentOfCapacity,
    ).toBe(profile.herb.growth.recovering.thresholdPercentOfCapacity);
    expect(profile.herb.harvestPolicy.recoveringDurationTicks).toBe(
      profile.herb.growth.recovering.durationTicks,
    );
    expect(profile.herb.harvestPolicy.dormantDurationTicks).toBe(
      profile.herb.growth.dormant.durationTicks,
    );
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      for (const place of ['foothill', 'ferry'] as const) {
        expect(
          compareWorldAmounts(
            profile.herb.growth[season][place],
            profile.herb.harvestPolicy.maxDailyGrowthPerTick,
          ),
        ).toBeLessThanOrEqual(0);
      }
    }
    expect(
      compareWorldAmounts(
        profile.herb.harvestPolicy.singleHarvestMax,
        profile.herb.stocks.foothill.capacity,
      ),
    ).toBeLessThanOrEqual(0);
  });

  it('derives baseline inflow, outflow and deficit from the structured routines and fees', () => {
    const pharmacy = profile.pharmacy;
    const routineFractions = pharmacy.baselineInflow.routines.map((routine) =>
      fraction(
        parseWorldAmount(routine.rate.amount),
        BigInt(routine.rate.everyTicks),
      ),
    );
    const inflow = routineFractions.reduce(
      (sum, value) => addFractions(sum, value),
      fraction(0n, 1n),
    );
    expect(inflow).toEqual(pharmacy.baselineInflow.averagePerTick);

    const outflow = [
      fraction(parseWorldAmount(pharmacy.residentConsumptionPerTick), 1n),
      fraction(parseWorldAmount(pharmacy.spoilagePerTick), 1n),
      fraction(parseWorldAmount(pharmacy.huangfengTaxPerTick), 1n),
      fraction(
        parseWorldAmount(pharmacy.wanqiaoOrderAmount),
        BigInt(pharmacy.wanqiaoOrderEveryTicks),
      ),
    ].reduce((sum, value) => addFractions(sum, value), fraction(0n, 1n));
    expect(outflow).toEqual(pharmacy.outflowAveragePerTick);
    expect(subtractFractions(outflow, inflow)).toEqual(
      pharmacy.baselineDeficitPerTick,
    );

    const afterChangqiInflow = pharmacy.baselineInflow.routines
      .filter((routine) => routine.stopsAfterNpcTerminal === undefined)
      .map((routine) =>
        fraction(
          parseWorldAmount(routine.rate.amount),
          BigInt(routine.rate.everyTicks),
        ),
      )
      .reduce((sum, value) => addFractions(sum, value), fraction(0n, 1n));
    expect(afterChangqiInflow).toEqual(
      pharmacy.deficitPolicy.afterChangqiTerminal.inflowPerTick,
    );
    const afterChangqiDeficit = subtractFractions(outflow, afterChangqiInflow);
    expect(afterChangqiDeficit).toEqual(
      pharmacy.deficitPolicy.afterChangqiTerminal.deficitPerTick,
    );
    expect(
      divideAmountByFraction(
        profile.herb.stocks.pharmacy.amount,
        afterChangqiDeficit,
      ),
    ).toEqual(
      pharmacy.deficitPolicy.afterChangqiTerminal.daysToZeroAtInitialStock,
    );

    const patrolReduction = fraction(
      parseWorldAmount(
        pharmacy.deficitPolicy.patrolTighteningHarvestReductionPerTick,
      ),
      1n,
    );
    const afterPatrolInflow = subtractFractions(
      afterChangqiInflow,
      patrolReduction,
    );
    expect(afterPatrolInflow).toEqual(
      pharmacy.deficitPolicy.afterPatrolTightening.inflowPerTick,
    );
    const afterPatrolDeficit = subtractFractions(outflow, afterPatrolInflow);
    expect(afterPatrolDeficit).toEqual(
      pharmacy.deficitPolicy.afterPatrolTightening.deficitPerTick,
    );
    expect(
      divideAmountByFraction(
        profile.herb.stocks.pharmacy.amount,
        afterPatrolDeficit,
      ),
    ).toEqual(
      pharmacy.deficitPolicy.afterPatrolTightening.daysToZeroAtInitialStock,
    );
  });

  it('keeps changqi harvest, cache and population figures mutually bounded', () => {
    expect(profile.changqi.dailyHarvest).toBe(profile.cachePolicy.herbQuantity);
    expect(
      compareWorldAmounts(
        profile.changqi.dailyHarvest,
        profile.herb.harvestPolicy.singleHarvestMax,
      ),
    ).toBeLessThanOrEqual(0);
    expect(parseWorldAmount(profile.changqi.townPopulationAfterDeath)).toBe(
      parseWorldAmount(profile.populationPolicy.initialSize) -
        parseWorldAmount(profile.populationPolicy.deaths.amount),
    );
  });

  it('keeps duplicated cadences and relation policy tied to the provisional source', () => {
    expect(profile.schedulePolicy.terminalDemo.dueTick).toBe(
      profile.changqi.terminalTick,
    );
    expect(profile.schedulePolicy.cacheDecay.dueTick).toBe(
      profile.changqi.terminalTick + profile.cachePolicy.decayAfterTicks,
    );
    expect(profile.schedulePolicy.wanqiaoOrder.everyTicks).toBe(
      profile.pharmacy.wanqiaoOrderEveryTicks,
    );
    expect(profile.schedulePolicy.populationCheck.everyTicks).toBe(
      profile.populationPolicy.migrationCheckEveryTicks,
    );
    expect(BAISHUI_POPULATION_DYNAMICS.baselineBirthEveryTicks).toBe(
      profile.populationPolicy.births.everyTicks,
    );
    expect(BAISHUI_POPULATION_DYNAMICS.baselineDeathEveryTicks).toBe(
      profile.populationPolicy.deaths.everyTicks,
    );
    expect(BAISHUI_POPULATION_DYNAMICS.gathererRole.delta).toBe(
      profile.populationPolicy.gathererTerminalRoleDelta,
    );
    const ahe = WORLD_NPC_SEEDS.find((seed) => seed.identity.npcId === 'ahe')!;
    expect(ahe.relationPolicy?.meaningfulRelationCapacity).toBe(
      profile.ahe.meaningfulRelationCapacity,
    );
    expect(ahe.relationPolicy?.progressScores[0].scores).toEqual(
      profile.ahe.afterDeparture,
    );
    expect(ahe.relationPolicy?.progressScores[1].scores).toEqual(
      profile.ahe.afterBaishui,
    );
  });

  it('keeps deficit thresholds ordered and cache/terminal values derived from policy', () => {
    expect(
      profile.pharmacy.deficitPolicy.tightWhenDeficitDaysAtOrBelow,
    ).toBeGreaterThan(
      profile.pharmacy.deficitPolicy.crisisWhenDeficitDaysAtOrBelow,
    );
    expect(
      profile.pharmacy.deficitPolicy.crisisWhenDeficitDaysAtOrBelow,
    ).toBeGreaterThan(0);
    expect(profile.pharmacy.deficitPolicy.lowTurnoverWhenDaysBelow).toBe(
      profile.pharmacy.deficitPolicy.crisisWhenDeficitDaysAtOrBelow,
    );
    expect(CHANGQI_CACHE_TEMPLATE.decayAfterTicks).toBe(
      profile.cachePolicy.decayAfterTicks,
    );
    expect(CHANGQI_CACHE_TEMPLATE.items.map((item) => item.quantity)).toEqual([
      profile.cachePolicy.herbQuantity,
      profile.cachePolicy.tallyQuantity,
      profile.cachePolicy.knifeQuantity,
    ]);
    expect(CHANGQI_CACHE_TEMPLATE.aheNeverClaims).toBe(
      profile.cachePolicy.aheNeverClaims,
    );
    expect(CHANGQI_CACHE_TEMPLATE.backpackRequired).toBe(
      profile.cachePolicy.backpackRequired,
    );
    expect(CHANGQI_TERMINAL_DEMO.preTerminalHarvest.amount).toBe(
      profile.changqi.dailyHarvest,
    );
    expect(CHANGQI_TERMINAL_DEMO.populationTransition.sizeAfter).toBe(
      profile.changqi.townPopulationAfterDeath,
    );
  });
});

describe('聚合人口与角色分项', () => {
  it('seeds one cohort at 220/260 and no population location stock', () => {
    expect(BAISHUI_TOWN_POPULATION_COHORT).toMatchObject({
      size: BAISHUI_PROVISIONAL_PROFILE.populationPolicy.initialSize,
      capacity: BAISHUI_PROVISIONAL_PROFILE.populationPolicy.capacity,
      resourceId: 'population.residents',
    });
    expect(BAISHUI_TOWN_POPULATION_COHORT.cohort.actor).toEqual(
      WORLD_ACTOR_REFS.townPopulace,
    );
    const populationStocks = WORLD_LOCATION_SEEDS.flatMap(
      (seed) => seed.stocks,
    ).filter((stock) => stock.stock.resourceId === 'population.residents');
    expect(populationStocks).toHaveLength(0);
  });

  it('keeps role composition descriptive and non-additive', () => {
    const populace = WORLD_FACTION_SEEDS.find(
      (seed) => seed.seedKind === 'aggregate',
    )!;
    expect(populace.actor).toEqual(WORLD_ACTOR_REFS.townPopulace);
    const counts = Object.fromEntries(
      populace.roleComposition.map((role) => [role.roleId, role.count]),
    );
    expect(counts['role.baishui-town.boat-workers']).toBe(12);
    expect(counts['role.baishui-town.gatherers']).toBe(8);
    expect(counts['role.baishui-town.shop-hands']).toBe(6);
    expect(counts['role.baishui-town.dependents']).toBe(30);
    expect(counts['role.baishui-town.other-households']).toBeNull();
    for (const role of populace.roleComposition) {
      expect(role.descriptive).toBe(true);
      expect(role.countsTowardCohort).toBe(false);
    }
  });

  it('carries bounded migration admission, departure and low-population policy', () => {
    const profile = BAISHUI_PROVISIONAL_PROFILE;
    const migration = profile.populationPolicy.migrationPolicy;
    expect(migration).toEqual({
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
    });
    expect(profile.populationPolicy.migrationCheckEveryTicks).toBe(
      migration.checkEveryTicks,
    );
    expect(BAISHUI_POPULATION_DYNAMICS.migrationCheckEveryTicks).toBe(
      migration.checkEveryTicks,
    );
    expect(BAISHUI_POPULATION_DYNAMICS.migrationPolicy).toEqual(migration);
    expect(
      BAISHUI_POPULATION_DYNAMICS.gathererReplacement.minimumTrustScore,
    ).toBe(profile.populationPolicy.gathererReplacement.minimumTrustScore);
    expect(migration.admission.populationDeltaMin).toBeGreaterThan(0);
    expect(migration.departure.populationDeltaMax).toBeLessThan(0);
    expect(migration.lowPopulation.populationDeltaMax).toBeLessThan(0);
    expect(migration.admission.minTurnoverDaysAtLeast).toBeGreaterThan(
      migration.departure.turnoverDaysBelow,
    );
  });

  it('keeps role knowledge keyed to the descriptive composition', () => {
    const populace = WORLD_FACTION_SEEDS.find(
      (seed) => seed.seedKind === 'aggregate',
    )!;
    const roleIds = new Set(
      populace.roleComposition.map((role) => role.roleId),
    );
    for (const knowledge of populace.knowledgePolicy.roleKnowledge) {
      expect(roleIds.has(knowledge.roleId)).toBe(true);
    }
  });

  it('uses the accepted population dynamics and a non-additive gatherer change', () => {
    expect(BAISHUI_POPULATION_DYNAMICS).toMatchObject({
      baselineBirthEveryTicks: 60,
      baselineDeathEveryTicks: 45,
      migrationCheckEveryTicks: 7,
      zeroStockCrisisTicks: 3,
      crisisDepartures: '3',
      crisisDeaths: '1',
      changqiTerminalDeaths: '1',
    });
    expect(BAISHUI_POPULATION_DYNAMICS.gathererRole).toEqual({
      roleId: 'role.baishui-town.gatherers',
      delta: -1,
      countsTowardCohort: false,
    });
    expect(BAISHUI_POPULATION_DYNAMICS.gathererReplacement).toMatchObject({
      afterTicks: 7,
      minimumPopulation: '200',
      supplyPerTick: '1',
    });
  });
});

describe('三个势力／主体种子与七项生存法则', () => {
  it('seeds wanqiao, huangfeng and the town aggregate, without a new playable sect', () => {
    expect(WORLD_FACTION_SEEDS).toHaveLength(3);
    const wanqiao = WORLD_FACTION_SEEDS.find(
      (seed) =>
        seed.seedKind === 'faction' && seed.identity.factionId === 'wanqiao',
    )!;
    const huangfeng = WORLD_FACTION_SEEDS.find(
      (seed) =>
        seed.seedKind === 'faction' && seed.identity.factionId === 'huangfeng',
    )!;
    expect(wanqiao.identity.sectId).toBe('wanqiao');
    expect(SECT_ORGANIZATION_DEFINITIONS.wanqiao).toBeDefined();
    expect(huangfeng.identity.sectId).toBeUndefined();
    expect(Object.hasOwn(SECT_ORGANIZATION_DEFINITIONS, 'huangfeng')).toBe(
      false,
    );
    expect(Object.hasOwn(COMBAT_V6_SECT_DEFINITIONS, 'huangfeng')).toBe(false);
    expect(WORLD_FACTION_SEEDS.length).toBe(3);
  });

  it('gives every subject a complete seven-seed doctrine with sourced facts marked', () => {
    expect(WORLD_SUBJECT_DOCTRINES).toHaveLength(5);
    const sevenKeys = [
      'irreplaceableAdvantage',
      'externalDependency',
      'ongoingUpkeep',
      'bindingObligation',
      'approachingPressure',
      'relationToAnotherSubject',
      'unacknowledgedExit',
    ];
    for (const doctrine of WORLD_SUBJECT_DOCTRINES) {
      expect(Object.keys(doctrine.sevenSeeds).sort()).toEqual(
        [...sevenKeys].sort(),
      );
      for (const key of sevenKeys) {
        expect(doctrine.sevenSeeds[key].text.length).toBeGreaterThan(0);
      }
      expect(doctrine.stableCore.length).toBeGreaterThan(0);
      expect(doctrine.publicClaim.provenance).not.toBe('source');
      for (const core of doctrine.stableCore) {
        expect(core.provenance).not.toBe('source');
      }
      expect(doctrine.storyProtectionConstraints.length).toBeGreaterThan(0);
      expect(doctrine.knowledgeBoundary.knows.length).toBeGreaterThan(0);
      expect(doctrine.knowledgeBoundary.unknown.length).toBeGreaterThan(0);
      expect(doctrine.assets.length).toBeGreaterThan(0);
    }
  });

  it('binds each doctrine ref to exactly one seeded actor', () => {
    expect(
      WORLD_SUBJECT_DOCTRINES.map((doctrine) => [
        doctrine.actor.id,
        doctrine.doctrineRef,
      ]),
    ).toEqual([
      ['wanqiao', 'doctrine.wanqiao.listening'],
      ['huangfeng', 'doctrine.huangfeng.territory'],
      ['baishui-town-populace', 'doctrine.baishui-town.survival'],
      ['ahe', 'doctrine.ahe.ferry'],
      ['changqi', 'doctrine.changqi.debt'],
    ]);
  });

  it('projects remaining operative doctrine, relation and schedule prose from the profile', () => {
    const profile = BAISHUI_PROVISIONAL_PROFILE;
    const ahe = WORLD_NPC_SEEDS.find((seed) => seed.identity.npcId === 'ahe')!;
    expect(ahe.relationPolicy).toBeDefined();
    const relationLimit = ahe.relationPolicy!.antiFarmingRules.find((rule) =>
      rule.text.includes('最多维持'),
    )!;
    expect(relationLimit.text).toContain(
      String(profile.ahe.meaningfulRelationCapacity),
    );

    const wanqiao = WORLD_SUBJECT_DOCTRINES.find(
      (doctrine) => doctrine.actor.id === 'wanqiao',
    )!;
    expect(wanqiao.sevenSeeds.approachingPressure.text).toContain(
      String(profile.pharmacy.orderPolicy.overdueTicks),
    );

    const town = WORLD_SUBJECT_DOCTRINES.find(
      (doctrine) => doctrine.actor.id === 'baishui-town-populace',
    )!;
    const stockAsset = town.assets.find(
      (asset) => asset.assetId === 'asset.baishui-town.pharmacy-stock',
    )!;
    expect(stockAsset.ledgerNote).toContain(
      `${profile.herb.stocks.pharmacy.amount}/${profile.herb.stocks.pharmacy.capacity}`,
    );
    const populationAsset = town.assets.find(
      (asset) => asset.assetId === 'asset.baishui-town.population',
    )!;
    expect(populationAsset.ledgerNote).toContain(
      `${profile.populationPolicy.initialSize}/${profile.populationPolicy.capacity}`,
    );

    const changqi = WORLD_SUBJECT_DOCTRINES.find(
      (doctrine) => doctrine.actor.id === 'changqi',
    )!;
    const allowed = changqi.allowedChanges.find((change) =>
      change.text.includes('人口 cohort 死亡'),
    )!;
    expect(allowed.text).toContain(
      `+${profile.populationPolicy.deaths.amount}`,
    );
    expect(allowed.text).toContain(
      `${profile.populationPolicy.roleCounts.gatherers}→${
        profile.populationPolicy.roleCounts.gatherers +
        profile.populationPolicy.gathererTerminalRoleDelta
      }`,
    );

    const populationSchedule = WORLD_SCHEDULE_SEEDS.find(
      (schedule) =>
        schedule.scheduleId === 'schedule.baishui-town.population-check',
    )!;
    const migration = profile.populationPolicy.migrationPolicy;
    const summary = populationSchedule.intent.summary;
    for (const expected of [
      String(migration.checkEveryTicks),
      String(migration.admission.minTurnoverDaysAtLeast),
      String(migration.admission.minimumTrustScore),
      `+${migration.admission.populationDeltaMin}`,
      `+${migration.admission.populationDeltaMax}`,
      String(migration.departure.maxDeficitDaysAtOrBelow),
      String(migration.departure.turnoverDaysBelow),
      String(migration.departure.minimumFearScore),
      `${migration.departure.populationDeltaMin}`,
      `${migration.departure.populationDeltaMax}`,
      String(migration.lowPopulation.belowCapacityPercent),
      profile.populationPolicy.gathererReplacement.minimumPopulation,
      String(profile.populationPolicy.gathererReplacement.minimumTrustScore),
      String(profile.populationPolicy.gathererReplacement.afterTicks),
      `+${profile.populationPolicy.gathererReplacement.supplyPerTick}`,
    ]) {
      expect(summary, expected).toContain(expected);
    }
  });

  it('keeps every asset ledger reference resolvable and avoids population-as-stock', () => {
    const resourceIds = new Set(
      WORLD_SIMULATION_RESOURCES.map((seed) => seed.resource.resourceId),
    );
    const assetIds = new Set<string>();
    for (const doctrine of WORLD_SUBJECT_DOCTRINES) {
      for (const asset of doctrine.assets) {
        expect(assetIds.has(asset.assetId)).toBe(false);
        assetIds.add(asset.assetId);
        if (asset.resourceId) {
          expect(resourceIds.has(asset.resourceId)).toBe(true);
        }
        if (asset.ledger === 'location-stock') {
          expect(
            WORLD_LOCATION_SEEDS.some((seed) =>
              seed.stocks.some(
                (stock) =>
                  stock.stock.resourceId === asset.resourceId &&
                  asset.location !== undefined &&
                  sameWorldLocation(stock.stock.location, asset.location),
              ),
            ),
          ).toBe(true);
        }
        if (asset.ledger === 'population-cohort') {
          expect(asset.resourceId).toBe('population.residents');
          expect(asset.location).toEqual(WORLD_LOCATION_REFS.baishuiTown);
        }
      }
    }
    const populationAsStock = WORLD_SUBJECT_DOCTRINES.flatMap(
      (doctrine) => doctrine.assets,
    ).filter(
      (asset) =>
        asset.ledger === 'location-stock' &&
        asset.resourceId === 'population.residents',
    );
    expect(populationAsStock).toHaveLength(0);
  });
});

describe('阿禾与常青的全局身份、保护与终局', () => {
  const ahe = WORLD_NPC_SEEDS.find((seed) => seed.identity.npcId === 'ahe')!;
  const changqi = WORLD_NPC_SEEDS.find(
    (seed) => seed.identity.npcId === 'changqi',
  )!;

  it('keeps ahe active, core and story-protected with the accepted aliases', () => {
    expect(ahe.identity).toMatchObject({
      displayName: '阿禾',
      role: 'core',
      storyProtected: true,
    });
    expect(ahe.initialState).toMatchObject({
      status: 'active',
      location: WORLD_LOCATION_REFS.villageFerry,
    });
    expect(
      ahe.identity.aliases
        .map((alias) => `${alias.source}:${alias.sourceId}`)
        .sort(),
    ).toEqual([
      'map-npc:ahe',
      'performance-cast:he',
      'story-entry:mine-baishui',
      'story-entry:mine-departure',
    ]);
    expect(ahe.terminalPolicy).toBe('story-protected');
    expect(ahe.endgame?.v1Triggerable).toBe(false);
    expect(ahe.protectedAssets.map((asset) => asset.assetId).sort()).toEqual([
      'asset.ahe.boat',
      'asset.ahe.passenger-book',
      'asset.ahe.route-knowledge',
    ]);
  });

  it('resolves the ahe map, cast and story aliases in existing content', () => {
    for (const location of [
      WORLD_LOCATION_REFS.villageFerry,
      WORLD_LOCATION_REFS.foothillPavilion,
    ]) {
      const place = getMapAreaContent(location.areaId)?.places.find(
        (entry) => entry.id === location.placeId,
      );
      expect(
        place?.scene?.npcs.some((npc) => npc.id === 'ahe'),
        `ahe missing at ${location.placeId}`,
      ).toBe(true);
    }
    for (const scriptId of [
      'mine-departure-ask',
      'mine-departure-morning',
      'mine-baishui-ask',
    ]) {
      expect(getPerformanceScript(scriptId).cast.he).toBeDefined();
    }
    expect(storyChapterExists('mine-departure')).toBe(true);
    expect(storyChapterExists('mine-baishui')).toBe(true);
  });

  it('keeps ahe related content refs and the boat passage intact', () => {
    expect(
      ahe.relatedContentRefs.some(
        (ref) =>
          ref.kind === 'passage' &&
          ref.refId === 'foothill-to-baishui' &&
          ref.label === '阿禾的船',
      ),
    ).toBe(true);
    expect(getMapPassage('foothill-to-baishui')?.entrance.name).toBe(
      '阿禾的船',
    );
  });

  it('adds changqi as a mortal simulated NPC named 常青 with the stable id', () => {
    expect(changqi.identity).toMatchObject({
      npcId: 'changqi',
      displayName: '常青',
      role: 'simulated',
      storyProtected: false,
    });
    expect(changqi.initialState).toMatchObject({
      status: 'active',
      location: WORLD_LOCATION_REFS.foothillPavilion,
    });
    expect(changqi.identity.aliases).toEqual([]);
    expect(changqi.terminalPolicy).toBe('deterministic-terminal-demo');
    expect(changqi.endgame?.v1Triggerable).toBe(true);
  });

  it('resolves every NPC related content reference', () => {
    const assetIds = new Set(
      WORLD_SUBJECT_DOCTRINES.flatMap((doctrine) =>
        doctrine.assets.map((asset) => asset.assetId),
      ),
    );
    for (const seed of WORLD_NPC_SEEDS) {
      for (const ref of seed.relatedContentRefs) {
        if (ref.kind === 'location') {
          expect(placeIds.has(ref.refId), ref.refId).toBe(true);
        } else if (ref.kind === 'facility') {
          expect(facilityIds.has(ref.refId), ref.refId).toBe(true);
        } else if (ref.kind === 'npc') {
          expect(mapNpcIds.has(ref.refId), ref.refId).toBe(true);
        } else if (ref.kind === 'passage') {
          expect(getMapPassage(ref.refId), ref.refId).toBeDefined();
        } else if (ref.kind === 'story') {
          expect(storyChapterExists(ref.refId), ref.refId).toBe(true);
        } else {
          expect(assetIds.has(ref.refId), ref.refId).toBe(true);
        }
      }
    }
  });

  it('protects ahe plus the five story NPCs and the running peer', () => {
    const ids = new Set(
      WORLD_STORY_GUARD.protectedNpcs.map((npc) => npc.protectionId),
    );
    for (const id of [
      'protection.npc.ahe',
      'protection.npc.cake-vendor',
      'protection.npc.pharmacy-keeper',
      'protection.performance.boatman',
      'protection.performance.porter',
      'protection.performance.ferryman',
      'protection.performance.peer',
    ]) {
      expect(ids.has(id), `missing protection: ${id}`).toBe(true);
    }
    const aheProtection = WORLD_STORY_GUARD.protectedNpcs.find(
      (npc) => npc.worldNpc?.id === 'ahe',
    )!;
    expect(aheProtection.requiredLocations).toHaveLength(3);
    expect(aheProtection.storyEntries.length).toBeGreaterThan(0);
    expect(aheProtection.protectedAssets.map((asset) => asset.assetId)).toEqual(
      ahe.protectedAssets.map((asset) => asset.assetId),
    );
  });

  it('resolves every protected map NPC, cast and story entry', () => {
    for (const protection of WORLD_STORY_GUARD.protectedNpcs) {
      for (const ref of protection.mapNpcRefs) {
        const place = getMapAreaContent(ref.location.areaId)?.places.find(
          (entry) => entry.id === ref.location.placeId,
        );
        expect(
          place?.scene?.npcs.some((npc) => npc.id === ref.npcId),
          `missing map npc ${ref.npcId}`,
        ).toBe(true);
      }
      for (const cast of protection.performanceCasts) {
        for (const scriptId of cast.scriptIds) {
          expect(
            getPerformanceScript(scriptId).cast[cast.castKey],
            `missing cast ${cast.castKey} in ${scriptId}`,
          ).toBeDefined();
        }
      }
      for (const entry of protection.storyEntries) assertKnowledgeRef(entry);
    }
  });

  it('protects all seven story passages and the reed-berth silent window', () => {
    expect(WORLD_STORY_GUARD.protectedPassages).toHaveLength(7);
    const expectedEndpoints: Record<string, [string, string]> = {
      'village-ferry-to-foothill': [
        'area/TN_MINE_VALLEY/village-ferry',
        'area/TN_YUE_01/foothill-pavilion',
      ],
      'sect-gate-to-foothill': [
        'sect/gate',
        'area/TN_YUE_01/foothill-pavilion',
      ],
      'foothill-to-baishui': [
        'area/TN_YUE_01/foothill-pavilion',
        'area/TN_YUE_01/baishui-ferry',
      ],
      'baishui-ferry-to-town': [
        'area/TN_YUE_01/baishui-ferry',
        'area/TN_YUE_01/baishui-town',
      ],
      'baishui-town-to-ferry': [
        'area/TN_YUE_01/baishui-town',
        'area/TN_YUE_01/baishui-ferry',
      ],
      'baishui-to-foothill': [
        'area/TN_YUE_01/baishui-ferry',
        'area/TN_YUE_01/foothill-pavilion',
      ],
      'foothill-to-own-sect': ['area/TN_YUE_01/foothill-pavilion', 'sect/gate'],
    };
    for (const passage of WORLD_STORY_GUARD.protectedPassages) {
      const actual = getMapPassage(passage.passageId);
      expect(actual, `missing passage ${passage.passageId}`).toBeDefined();
      expect([endpointKey(actual!.from), endpointKey(actual!.to)]).toEqual(
        expectedEndpoints[passage.passageId],
      );
    }
    const silent = WORLD_STORY_GUARD.silentZones.find(
      (zone) => zone.facilityId === 'reed-berth',
    )!;
    expect(silent.location).toEqual(WORLD_LOCATION_REFS.baishuiFerry);
    expect(silent.protectedStoryEntries.map((entry) => entry.refId)).toEqual([
      'mine-baishui-lamp',
      'mine-baishui-night',
      'mine-baishui-medicine',
    ]);
    expect(silent.forbiddenSimulationEffects).toEqual(
      expect.arrayContaining([
        'cache.create',
        'cache.claim',
        'cache.decay',
        'npc.terminal',
        'stock.transfer',
      ]),
    );
  });

  it('has no V1 unprotect switch and keeps the death demo out of the silent zone', () => {
    expect(WORLD_STORY_GUARD.unprotectPolicy).toBe('not-supported-in-v1');
    expect(CHANGQI_TERMINAL_DEMO.location).toEqual(
      WORLD_LOCATION_REFS.foothillPavilion,
    );
    expect(CHANGQI_TERMINAL_DEMO.npc.id).toBe('changqi');
    expect(
      WORLD_STORY_GUARD.protectedNpcs.some(
        (npc) => npc.worldNpc?.id === 'changqi',
      ),
    ).toBe(false);
  });
});

describe('物品目录、遗藏模板与确定性终局', () => {
  it('registers the herb material identity and the fixed changqi props', () => {
    const herb = WORLD_ITEM_SEEDS.find(
      (item) => item.itemId === 'story.herb.ningxi-root',
    )!;
    const facts = FOUNDATION_LESSON_MATERIALS['story.herb.ningxi-root'];
    expect(herb).toMatchObject({
      displayName: facts.name,
      itemKind: 'herb-material',
      inventoryGrant: 'story-material',
    });
    expect(herb.notes.text).toContain('根皮黄褐');
    const fixedProps = {
      'world.item.pharmacy-tally': 'quest_item',
      'world.item.gatherer-knife': 'tool',
    } as const;
    for (const [itemId, kind] of Object.entries(fixedProps)) {
      const item = WORLD_ITEM_SEEDS.find((entry) => entry.itemId === itemId)!;
      const definition = ITEM_DEFINITIONS.find((entry) => entry.id === itemId);
      expect(item.inventoryGrant).toBe('inventory-item');
      expect(definition).toMatchObject({
        name: item.displayName,
        kind,
        stackLimit: item.stackLimit,
      });
      expect(definition?.description).toBeTruthy();
    }
  });

  it('maps every changqi cache item to a registered inventory grant', () => {
    for (const cacheItem of CHANGQI_CACHE_TEMPLATE.items) {
      const item = WORLD_ITEM_SEEDS.find(
        (entry) => entry.itemId === cacheItem.itemId,
      )!;
      if (item.inventoryGrant === 'inventory-item') {
        expect(itemIds.has(cacheItem.itemId)).toBe(true);
      } else {
        expect(item.inventoryGrant).toBe('story-material');
        expect(materialIds.has(cacheItem.itemId)).toBe(true);
      }
    }
  });

  it('seeds a hidden changqi cache with exactly the accepted items', () => {
    expect(CHANGQI_CACHE_TEMPLATE).toMatchObject({
      cacheId: 'cache.changqi.foothill-slope',
      location: WORLD_LOCATION_REFS.foothillPavilion,
      sourceActor: WORLD_ACTOR_REFS.changqi,
      visibility: 'hidden',
      decayAfterTicks: 5,
      aheNeverClaims: true,
      backpackRequired: true,
    });
    expect(
      CHANGQI_CACHE_TEMPLATE.items.map((item) => [item.itemId, item.quantity]),
    ).toEqual([
      [
        'story.herb.ningxi-root',
        BAISHUI_PROVISIONAL_PROFILE.cachePolicy.herbQuantity,
      ],
      [
        'world.item.pharmacy-tally',
        BAISHUI_PROVISIONAL_PROFILE.cachePolicy.tallyQuantity,
      ],
      [
        'world.item.gatherer-knife',
        BAISHUI_PROVISIONAL_PROFILE.cachePolicy.knifeQuantity,
      ],
    ]);
    expect(CHANGQI_CACHE_TEMPLATE.claimOrder[0]).toEqual({
      kind: 'player-when-present',
    });
    expect(
      CHANGQI_CACHE_TEMPLATE.claimOrder
        .filter((claim) => claim.kind === 'actor')
        .map((claim) => claim.actor.id),
    ).toEqual(['baishui-town-populace', 'huangfeng', 'wanqiao']);
  });

  it('keeps the demo harvest and cache from double-counting herb', () => {
    expect(CHANGQI_TERMINAL_DEMO.preTerminalHarvest).toMatchObject({
      amount: BAISHUI_PROVISIONAL_PROFILE.changqi.dailyHarvest,
      reason: 'harvest',
      expectedAmountAfter: (
        parseWorldAmount(
          BAISHUI_PROVISIONAL_PROFILE.herb.stocks.foothill.amount,
        ) - parseWorldAmount(BAISHUI_PROVISIONAL_PROFILE.changqi.dailyHarvest)
      ).toString(),
    });
    expect(CHANGQI_TERMINAL_DEMO.preTerminalHarvest.stock).toMatchObject({
      resourceId: 'herb.baijie-root',
      location: WORLD_LOCATION_REFS.foothillPavilion,
    });
    const herbItem = CHANGQI_CACHE_TEMPLATE.items.find(
      (item) => item.itemId === 'story.herb.ningxi-root',
    )!;
    expect(
      compareWorldAmounts(
        herbItem.quantity,
        CHANGQI_TERMINAL_DEMO.preTerminalHarvest.amount,
      ),
    ).toBeLessThanOrEqual(0);
    expect(
      parseWorldAmount(
        BAISHUI_PROVISIONAL_PROFILE.herb.stocks.foothill.amount,
      ) - parseWorldAmount(BAISHUI_PROVISIONAL_PROFILE.changqi.dailyHarvest),
    ).toBe(15n);
  });

  it('matches the cache contents to the simulated NPC carry set', () => {
    const changqi = WORLD_NPC_SEEDS.find(
      (seed) => seed.identity.npcId === 'changqi',
    )!;
    const assets = changqi.doctrine.assets;
    expect(assets.map((asset) => asset.assetId)).toEqual(
      expect.arrayContaining([
        'asset.changqi.herb-satchel',
        'asset.changqi.pharmacy-tally',
        'asset.changqi.gatherer-knife',
      ]),
    );
    expect(
      assets.find((asset) => asset.assetId === 'asset.changqi.herb-satchel'),
    ).toMatchObject({
      resourceId: 'herb.baijie-root',
      ledger: 'actor-account',
    });
  });

  it('emits stock, terminal, cache and population facts deterministically', () => {
    expect(CHANGQI_TERMINAL_DEMO.expectedNpcStatus).toBe('dead');
    expect(CHANGQI_TERMINAL_DEMO.terminalFact).toMatchObject({
      kind: 'npc.terminated',
      npc: WORLD_ACTOR_REFS.changqi,
      fromStatus: 'active',
      toStatus: 'dead',
      location: WORLD_LOCATION_REFS.foothillPavilion,
      cause: 'patrol-disturbance-slope-fall',
    });
    expect(CHANGQI_TERMINAL_DEMO.cacheDecayFact).toMatchObject({
      kind: 'cache.decayed',
      cacheId: CHANGQI_CACHE_TEMPLATE.cacheId,
      location: WORLD_LOCATION_REFS.foothillPavilion,
      items: CHANGQI_CACHE_TEMPLATE.items,
      reason: 'unclaimed-timeout',
    });
    expect(CHANGQI_TERMINAL_DEMO.deterministic).toBe(true);
    expect(CHANGQI_TERMINAL_DEMO.requiresLlm).toBe(false);
    expect(
      CHANGQI_TERMINAL_DEMO.expectedFacts.map((fact) => fact.kind),
    ).toEqual([
      'stock.transferred',
      'npc.terminated',
      'cache.created',
      'population.transitioned',
      'cache.decayed',
    ]);
    const transfer = CHANGQI_TERMINAL_DEMO.expectedFacts.find(
      (fact) => fact.kind === 'stock.transferred',
    )!;
    expect(transfer.from.account.kind).toBe('location');
    expect(transfer.to.account.kind).toBe('actor');
    expect(transfer.amount).toBe(
      BAISHUI_PROVISIONAL_PROFILE.changqi.dailyHarvest,
    );
    expect(transfer.reason).toBe('harvest');
    expect(transfer.from.resourceId).toBe('herb.baijie-root');
    const terminal = CHANGQI_TERMINAL_DEMO.expectedFacts.find(
      (fact) => fact.kind === 'npc.terminated',
    )!;
    expect(terminal.npc).toEqual(WORLD_ACTOR_REFS.changqi);
    expect(terminal.evidenceRefs).toEqual(CHANGQI_TERMINAL_DEMO.evidenceRefs);
    const decay = CHANGQI_TERMINAL_DEMO.expectedFacts.find(
      (fact) => fact.kind === 'cache.decayed',
    )!;
    expect(decay).toEqual(CHANGQI_TERMINAL_DEMO.cacheDecayFact);
    const population = CHANGQI_TERMINAL_DEMO.expectedFacts.find(
      (fact) => fact.kind === 'population.transitioned',
    )!;
    expect(population.deaths).toBe(
      BAISHUI_PROVISIONAL_PROFILE.populationPolicy.deaths.amount,
    );
    expect(population.sizeAfter).toBe(
      BAISHUI_PROVISIONAL_PROFILE.changqi.townPopulationAfterDeath,
    );
    expect(CHANGQI_TERMINAL_DEMO.timeline.at(-1)?.atTick).toBe(
      BAISHUI_PROVISIONAL_PROFILE.cachePolicy.decayAfterTicks,
    );
    expect(CHANGQI_TERMINAL_DEMO.storyGuardRef).toBe(
      'story.protected.baishui-v1',
    );
  });

  it('resolves every cache item and expected transfer resource against seed catalogs', () => {
    const resourceIds = new Set(
      WORLD_SIMULATION_RESOURCES.map((seed) => seed.resource.resourceId),
    );
    for (const item of CHANGQI_CACHE_TEMPLATE.items) {
      expect(worldItemIds.has(item.itemId)).toBe(true);
    }
    for (const fact of CHANGQI_TERMINAL_DEMO.expectedFacts) {
      if (fact.kind === 'stock.transferred') {
        expect(resourceIds.has(fact.from.resourceId)).toBe(true);
        expect(resourceIds.has(fact.to.resourceId)).toBe(true);
      }
    }
  });
});

describe('日程、时间线与剧情保护', () => {
  it('derives every schedule cadence from the provisional schedule policy', () => {
    const profile = BAISHUI_PROVISIONAL_PROFILE;
    const ids = WORLD_SCHEDULE_SEEDS.map((schedule) => schedule.scheduleId);
    expect(new Set(ids).size).toBe(ids.length);
    const byId = new Map(
      WORLD_SCHEDULE_SEEDS.map((schedule) => [schedule.scheduleId, schedule]),
    );

    expect(byId.get('schedule.ahe.daily-ferry')).toMatchObject({
      dueTick: profile.schedulePolicy.aheFerry.firstDueTick,
      repeatEveryTicks: profile.schedulePolicy.aheFerry.everyTicks,
      storyProtected: true,
    });
    expect(byId.get('schedule.baishui-town.dawn-ferry')).toMatchObject({
      dueTick: profile.schedulePolicy.townFerry.firstDueTick,
      repeatEveryTicks: profile.schedulePolicy.townFerry.everyTicks,
      storyProtected: true,
    });
    expect(byId.get('schedule.huangfeng.patrol.foothill')).toMatchObject({
      dueTick: profile.schedulePolicy.patrol.foothillFirstDueTick,
      repeatEveryTicks: profile.schedulePolicy.patrol.everyTicks,
    });
    expect(byId.get('schedule.huangfeng.patrol.ferry')).toMatchObject({
      dueTick: profile.schedulePolicy.patrol.ferryFirstDueTick,
      repeatEveryTicks: profile.schedulePolicy.patrol.everyTicks,
    });
    expect(byId.get('schedule.wanqiao.herb-order')).toMatchObject({
      dueTick: profile.schedulePolicy.wanqiaoOrder.firstDueTick,
      repeatEveryTicks: profile.schedulePolicy.wanqiaoOrder.everyTicks,
    });
    expect(
      byId.get('schedule.baishui-town.pharmacy-consumption'),
    ).toMatchObject({
      dueTick: profile.schedulePolicy.pharmacyFlows.firstDueTick,
      repeatEveryTicks: profile.schedulePolicy.pharmacyFlows.everyTicks,
    });
    expect(byId.get('schedule.huangfeng.drug-tax')).toMatchObject({
      dueTick: profile.schedulePolicy.pharmacyFlows.firstDueTick,
      repeatEveryTicks: profile.schedulePolicy.pharmacyFlows.everyTicks,
    });
    expect(byId.get('schedule.baishui-town.population-check')).toMatchObject({
      dueTick: profile.schedulePolicy.populationCheck.firstDueTick,
      repeatEveryTicks: profile.schedulePolicy.populationCheck.everyTicks,
    });
    expect(byId.get('schedule.baishui-town.births')).toMatchObject({
      dueTick: profile.populationPolicy.births.everyTicks,
      repeatEveryTicks: profile.populationPolicy.births.everyTicks,
    });
    expect(byId.get('schedule.baishui-town.deaths')).toMatchObject({
      dueTick: profile.populationPolicy.deaths.everyTicks,
      repeatEveryTicks: profile.populationPolicy.deaths.everyTicks,
    });
    expect(byId.get('schedule.baishui-town.search-changqi')).toMatchObject({
      dueTick: profile.schedulePolicy.searchChangqi.dueTick,
    });
    expect(byId.get('schedule.changqi.terminal-demo')).toMatchObject({
      dueTick: profile.schedulePolicy.terminalDemo.dueTick,
      silentZoneAware: true,
    });
    expect(byId.get('schedule.cache.changqi.decay')).toMatchObject({
      dueTick: profile.schedulePolicy.cacheDecay.dueTick,
      silentZoneAware: true,
    });

    const order = byId.get('schedule.wanqiao.herb-order')!;
    expect(order.intent.summary).toContain(profile.pharmacy.wanqiaoOrderAmount);
    expect(order.intent.summary).toContain(
      String(profile.pharmacy.wanqiaoOrderEveryTicks),
    );
    expect(order.intent.summary).toContain(
      String(profile.pharmacy.orderPolicy.overdueTicks),
    );
    const consumption = byId.get('schedule.baishui-town.pharmacy-consumption')!;
    expect(consumption.intent.summary).toContain(
      profile.pharmacy.residentConsumptionPerTick,
    );
    expect(consumption.intent.summary).toContain(
      profile.pharmacy.spoilagePerTick,
    );
    const tax = byId.get('schedule.huangfeng.drug-tax')!;
    expect(tax.intent.summary).toContain(
      String(profile.pharmacy.huangfengTaxPercentOfHarvest),
    );
    expect(tax.intent.summary).toContain(profile.pharmacy.huangfengTaxPerTick);
    const patrol = byId.get('schedule.huangfeng.patrol.foothill')!;
    expect(patrol.intent.summary).toContain(
      String(profile.schedulePolicy.patrol.everyTicks),
    );
    const births = byId.get('schedule.baishui-town.births')!;
    expect(births.intent.summary).toContain(
      String(profile.populationPolicy.births.everyTicks),
    );
    expect(births.intent.summary).toContain(
      profile.populationPolicy.births.amount,
    );
    const deaths = byId.get('schedule.baishui-town.deaths')!;
    expect(deaths.intent.summary).toContain(
      String(profile.populationPolicy.deaths.everyTicks),
    );
    expect(deaths.intent.summary).toContain(
      profile.populationPolicy.deaths.amount,
    );
  });

  it('never targets the reed-berth facility and never schedules player actors', () => {
    for (const schedule of WORLD_SCHEDULE_SEEDS) {
      expect(schedule.actor.kind).not.toBe('player');
      if (schedule.location) {
        expect(schedule.location.placeId).not.toBe('reed-berth');
      }
    }
    expect(
      WORLD_SCHEDULE_SEEDS.find(
        (schedule) => schedule.scheduleId === 'schedule.changqi.terminal-demo',
      )!.location,
    ).toEqual(WORLD_LOCATION_REFS.foothillPavilion);
  });
});

describe('白水生活日程：路线、回收顺序与处理器映射', () => {
  it('keeps the canonical seed payload and hash unchanged', () => {
    expect(WORLD_SIMULATION_SEED_PAYLOAD).not.toHaveProperty('livingRoutines');
    expect(WORLD_SIMULATION_SEED_HASH).toBe(
      'sha256:8306c79e9a56a33891de356fa58600ac90b6c4672637bfd42da4f8135725194f',
    );
    expect(WORLD_SIMULATION_SEED_HASH_INPUT).toBe(
      canonicalizeWorldSimulationJson(WORLD_SIMULATION_SEED_PAYLOAD),
    );
  });

  it('re-validates the living profile and resolves every route place, facility and knowledge ref', () => {
    expect(
      WorldBaishuiLivingRoutinesV1Schema.parse(BAISHUI_LIVING_ROUTINES),
    ).toEqual(BAISHUI_LIVING_ROUTINES);
    expect(BAISHUI_LIVING_ROUTINES.worldId).toBe('world.baishui');
    for (const route of BAISHUI_LIVING_ROUTINES.routes) {
      for (const step of route.steps) {
        const area = areaContents.get(step.location.areaId);
        const place = area?.places.find(
          (candidate) => candidate.id === step.location.placeId,
        );
        expect(
          place,
          `unknown route place: ${step.location.areaId}/${step.location.placeId}`,
        ).toBeDefined();
        expect(placeIds.has(step.location.placeId)).toBe(true);
        if (step.facilityRefId) {
          expect(
            place?.scene?.facilities?.some(
              (facility) => facility.id === step.facilityRefId,
            ),
            `unknown route facility: ${step.facilityRefId}`,
          ).toBe(true);
          expect(facilityIds.has(step.facilityRefId)).toBe(true);
        }
      }
    }
    for (const ref of collectKnowledgeRefs(BAISHUI_LIVING_ROUTINES)) {
      assertKnowledgeRef(ref);
    }
  });

  it('keeps Ahe on the documented morning loop with story precedence', () => {
    const route = BAISHUI_LIVING_ROUTINES.routes.find(
      (candidate) =>
        candidate.routeId === BAISHUI_LIVING_ROUTE_IDS.aheMorningFerry,
    );
    expect(route).toBeDefined();
    expect(route!.actor).toEqual(WORLD_ACTOR_REFS.ahe);
    expect(route!.storyEncounterPrecedence).toBe(true);
    expect(
      route!.steps.map(
        (step) => `${step.location.areaId}/${step.location.placeId}`,
      ),
    ).toEqual([
      'TN_MINE_VALLEY/village-ferry',
      'TN_YUE_01/foothill-pavilion',
      'TN_YUE_01/baishui-ferry',
      'TN_MINE_VALLEY/village-ferry',
    ]);
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.aheDailyFerry],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.aheDailyFerry,
      routeId: BAISHUI_LIVING_ROUTE_IDS.aheMorningFerry,
      storyEncounterPrecedence: true,
      claimsCaches: false,
    });
  });

  it('keeps Huangfeng alternating between foothill and ferry without the reed-berth', () => {
    const route = BAISHUI_LIVING_ROUTINES.routes.find(
      (candidate) =>
        candidate.routeId === BAISHUI_LIVING_ROUTE_IDS.huangfengPatrol,
    );
    expect(route).toBeDefined();
    expect(route!.actor).toEqual(WORLD_ACTOR_REFS.huangfeng);
    expect(route!.steps.map((step) => step.location.placeId)).toEqual([
      'foothill-pavilion',
      'baishui-ferry',
    ]);
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.huangfengPatrolFoothill],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.huangfengPatrolFoothill,
      patrolLeg: 'foothill',
      silentZoneAware: true,
    });
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.huangfengPatrolFerry],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.huangfengPatrolFerry,
      patrolLeg: 'ferry',
      silentZoneAware: true,
    });
  });

  it('never lets a living route step enter the silent reed-berth', () => {
    for (const route of BAISHUI_LIVING_ROUTINES.routes) {
      expect(route.silentZoneAware).toBe(true);
      expect(route.forbiddenFacilityIds).toContain(
        BAISHUI_SILENT_ZONE_FACILITY_ID,
      );
      for (const step of route.steps) {
        expect(step.location.placeId).not.toBe(BAISHUI_SILENT_ZONE_FACILITY_ID);
        expect(step.facilityRefId).not.toBe(BAISHUI_SILENT_ZONE_FACILITY_ID);
      }
    }
  });

  it('binds every one of the thirteen schedules to one stable handler key', () => {
    const scheduleIds = WORLD_SCHEDULE_SEEDS.map(
      (schedule) => schedule.scheduleId,
    ).sort();
    const boundIds = BAISHUI_LIVING_ROUTINES.scheduleHandlers
      .map((binding) => binding.scheduleId)
      .sort();
    expect(boundIds).toEqual(scheduleIds);
    expect(Object.keys(BAISHUI_SCHEDULE_HANDLERS).sort()).toEqual(scheduleIds);
    expect(new Set(boundIds).size).toBe(13);
    const handlerKeys = BAISHUI_LIVING_ROUTINES.scheduleHandlers.map(
      (binding) => binding.handler.handlerKey,
    );
    expect(new Set(handlerKeys).size).toBe(13);
    for (const binding of BAISHUI_LIVING_ROUTINES.scheduleHandlers) {
      expect(
        BAISHUI_SCHEDULE_HANDLERS[
          binding.scheduleId as keyof typeof BAISHUI_SCHEDULE_HANDLERS
        ],
      ).toEqual(binding.handler);
      expect(binding.handler.handlerKey).toMatch(WORLD_STABLE_ID_PATTERN);
    }
  });

  it('states the deterministic pharmacy, population and cache numbers', () => {
    const profile = BAISHUI_PROVISIONAL_PROFILE;
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.pharmacyConsumption],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.pharmacyConsumption,
      location: WORLD_LOCATION_REFS.baishuiTown,
      resourceId: profile.pharmacy.resourceId,
      residentConsumptionPerTick: '6',
      spoilagePerTick: '1',
      priority: 'residents-first',
      ledger: 'location-stock',
    });
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.huangfengDrugTax],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.huangfengDrugTax,
      location: WORLD_LOCATION_REFS.baishuiTown,
      resourceId: profile.pharmacy.resourceId,
      taxPerTick: '1',
      taxPercentOfHarvest: 10,
      destination: 'external-account',
    });
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.wanqiaoHerbOrder],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.wanqiaoHerbOrder,
      destination: WORLD_LOCATION_REFS.baishuiTown,
      resourceId: profile.pharmacy.resourceId,
      orderAmount: '4',
      orderEveryTicks: 7,
      overdueTicks: 2,
      priority: 'residents-first',
      ledger: 'external-account',
    });
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.births],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.births,
      cohortId: 'baishui-town.residents',
      rate: { amount: '1', everyTicks: 60 },
    });
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.deaths],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.deaths,
      rate: { amount: '1', everyTicks: 45 },
    });
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.populationCheck],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.populationCheck,
      cohortId: 'baishui-town.residents',
      migrationPolicy: {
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
      gathererReplacement: {
        afterTicks: 7,
        minimumPopulation: '200',
        minimumTrustScore: 100000,
        supplyPerTick: '1',
      },
    });
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.searchChangqi],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.searchChangqi,
      missingNpc: WORLD_ACTOR_REFS.changqi,
      dueTick: 1,
      searchRoute: [
        WORLD_LOCATION_REFS.baishuiFerry,
        WORLD_LOCATION_REFS.foothillPavilion,
      ],
      silentZoneAware: true,
      claimsCache: false,
    });
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.changqiTerminalDemo],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.changqiTerminalDemo,
      demoId: CHANGQI_TERMINAL_DEMO.demoId,
      location: WORLD_LOCATION_REFS.foothillPavilion,
      cacheId: CHANGQI_CACHE_TEMPLATE.cacheId,
      harvestAmount: '3',
      populationDeaths: '1',
      silentZoneAware: true,
    });
    expect(
      BAISHUI_SCHEDULE_HANDLERS[BAISHUI_SCHEDULE_IDS.cacheChangqiDecay],
    ).toMatchObject({
      handlerKey: BAISHUI_SCHEDULE_HANDLER_KEYS.cacheChangqiDecay,
      cacheId: CHANGQI_CACHE_TEMPLATE.cacheId,
      location: WORLD_LOCATION_REFS.foothillPavilion,
      decayAfterTicks: 5,
      claimOrder: [
        'player-when-present',
        'baishui-town-populace',
        'huangfeng',
        'wanqiao',
      ],
      thirdPartyClaimOrder: [
        WORLD_ACTOR_REFS.townPopulace,
        WORLD_ACTOR_REFS.huangfeng,
        WORLD_ACTOR_REFS.wanqiao,
      ],
      thirdPartyClaimBeforeDecayTicks: 5,
      aheNeverClaims: true,
      silentZoneAware: true,
    });
  });

  it('keeps the standing gatherer inflow and Changqi harvest deterministic', () => {
    const gatherer = BAISHUI_LIVING_ROUTINES.standingFlows.find(
      (flow) => flow.flowId === 'routine.baishui-town.ferry-harvest',
    );
    expect(gatherer).toMatchObject({
      handlerKey: BAISHUI_STANDING_FLOW_HANDLER_KEYS.townGathererInflow,
      actor: WORLD_ACTOR_REFS.townPopulace,
      location: WORLD_LOCATION_REFS.baishuiFerry,
      resourceId: BAISHUI_PROVISIONAL_PROFILE.pharmacy.resourceId,
      rate: { amount: '7', everyTicks: 1 },
      startsAtTick: 0,
    });
    const changqi = BAISHUI_LIVING_ROUTINES.standingFlows.find(
      (flow) => flow.flowId === 'routine.changqi.foothill-harvest',
    );
    expect(changqi).toMatchObject({
      handlerKey: BAISHUI_STANDING_FLOW_HANDLER_KEYS.changqiHarvest,
      actor: WORLD_ACTOR_REFS.changqi,
      location: WORLD_LOCATION_REFS.foothillPavilion,
      resourceId: BAISHUI_PROVISIONAL_PROFILE.pharmacy.resourceId,
      rate: { amount: '3', everyTicks: 2 },
      startsAtTick: 0,
      stopsAfterNpcTerminal: WORLD_ACTOR_REFS.changqi,
      supersededByTerminalDemoId: CHANGQI_TERMINAL_DEMO.demoId,
    });
  });

  it('rejects silent-zone route steps, duplicate bindings and duplicate handler keys', () => {
    const reedStep = structuredClone(BAISHUI_LIVING_ROUTINES);
    reedStep.routes[0].steps[1].facilityRefId = BAISHUI_SILENT_ZONE_FACILITY_ID;
    expect(() => WorldBaishuiLivingRoutinesV1Schema.parse(reedStep)).toThrow();

    const misordered = structuredClone(BAISHUI_LIVING_ROUTINES);
    misordered.routes[0].steps[1].order = 0;
    expect(() =>
      WorldBaishuiLivingRoutinesV1Schema.parse(misordered),
    ).toThrow();

    const duplicateSchedule = structuredClone(BAISHUI_LIVING_ROUTINES);
    duplicateSchedule.scheduleHandlers[1].scheduleId =
      duplicateSchedule.scheduleHandlers[0].scheduleId;
    expect(() =>
      WorldBaishuiLivingRoutinesV1Schema.parse(duplicateSchedule),
    ).toThrow();

    const duplicateHandler = structuredClone(BAISHUI_LIVING_ROUTINES);
    duplicateHandler.scheduleHandlers[1].handler =
      duplicateHandler.scheduleHandlers[0].handler;
    expect(() =>
      WorldBaishuiLivingRoutinesV1Schema.parse(duplicateHandler),
    ).toThrow();
  });
});

describe('暂定数值显式且与验收简案一致', () => {
  it('matches the accepted provisional seed table', () => {
    expect(BAISHUI_PROVISIONAL_PROFILE.herb.stocks.foothill).toEqual({
      amount: '18',
      capacity: '40',
    });
    expect(BAISHUI_PROVISIONAL_PROFILE.herb.stocks.ferry).toEqual({
      amount: '72',
      capacity: '150',
    });
    expect(BAISHUI_PROVISIONAL_PROFILE.herb.stocks.pharmacy).toEqual({
      amount: '18',
      capacity: '60',
    });
    expect(
      BAISHUI_PROVISIONAL_PROFILE.herb.harvestPolicy.singleHarvestMax,
    ).toBe('3');
    expect(
      BAISHUI_PROVISIONAL_PROFILE.herb.harvestPolicy.maxDailyGrowthPerTick,
    ).toBe('10');
    expect(BAISHUI_PROVISIONAL_PROFILE.herb.growth).toMatchObject({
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
      dormant: { durationTicks: 5, amountPerTick: '0' },
    });
    expect(BAISHUI_PROVISIONAL_PROFILE.populationPolicy.initialSize).toBe(
      '220',
    );
    expect(BAISHUI_PROVISIONAL_PROFILE.populationPolicy.capacity).toBe('260');
    expect(BAISHUI_PROVISIONAL_PROFILE.changqi.dailyHarvest).toBe('3');
    expect(BAISHUI_PROVISIONAL_PROFILE.cachePolicy.decayAfterTicks).toBe(5);
    expect(BAISHUI_PROVISIONAL_PROFILE.pharmacy.wanqiaoOrderAmount).toBe('4');
    expect(BAISHUI_PROVISIONAL_PROFILE.pharmacy.wanqiaoOrderEveryTicks).toBe(7);
    expect(
      BAISHUI_PROVISIONAL_PROFILE.pharmacy.huangfengTaxPercentOfHarvest,
    ).toBe(10);
    expect(
      BAISHUI_PROVISIONAL_PROFILE.pharmacy.baselineInflow.averagePerTick,
    ).toEqual({ numerator: '17', denominator: 2 });
    expect(BAISHUI_PROVISIONAL_PROFILE.pharmacy.outflowAveragePerTick).toEqual({
      numerator: '60',
      denominator: 7,
    });
    expect(BAISHUI_PROVISIONAL_PROFILE.pharmacy.baselineDeficitPerTick).toEqual(
      { numerator: '1', denominator: 14 },
    );
    expect(
      BAISHUI_PROVISIONAL_PROFILE.pharmacy.deficitPolicy.afterChangqiTerminal,
    ).toMatchObject({
      inflowPerTick: { numerator: '7', denominator: 1 },
      deficitPerTick: { numerator: '11', denominator: 7 },
      daysToZeroAtInitialStock: { numerator: '126', denominator: 11 },
    });
    expect(
      BAISHUI_PROVISIONAL_PROFILE.pharmacy.deficitPolicy.afterPatrolTightening,
    ).toMatchObject({
      inflowPerTick: { numerator: '6', denominator: 1 },
      deficitPerTick: { numerator: '18', denominator: 7 },
      daysToZeroAtInitialStock: { numerator: '7', denominator: 1 },
    });
    expect(BAISHUI_PROVISIONAL_PROFILE.schedulePolicy.wanqiaoOrder).toEqual({
      firstDueTick: 0,
      everyTicks: 7,
    });
    expect(BAISHUI_PROVISIONAL_PROFILE.populationPolicy.births).toEqual({
      amount: '1',
      everyTicks: 60,
    });
    expect(BAISHUI_PROVISIONAL_PROFILE.populationPolicy.deaths).toEqual({
      amount: '1',
      everyTicks: 45,
    });
    expect(BAISHUI_PROVISIONAL_PROFILE.cachePolicy.claimOrder).toEqual([
      'player-when-present',
      'baishui-town-populace',
      'huangfeng',
      'wanqiao',
    ]);
  });
});
