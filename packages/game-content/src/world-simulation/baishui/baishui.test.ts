import {
  WORLD_STABLE_ID_PATTERN,
  WorldStateV1Schema,
  canonicalizeWorldSimulationJson,
  compareWorldAmounts,
  parseWorldAmount,
  sameWorldLocation,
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
  BAISHUI_POPULATION_DYNAMICS,
  BAISHUI_PROVISIONAL_NUMBERS,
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

  it('hashes the canonical seed payload and covers stock and doctrine changes', () => {
    expect(WORLD_SIMULATION_SEED_HASH_INPUT).toBe(
      canonicalizeWorldSimulationJson(WORLD_SIMULATION_SEED_PAYLOAD),
    );
    expect(sha256(WORLD_SIMULATION_SEED_HASH_INPUT)).toBe(
      WORLD_SIMULATION_SEED_HASH,
    );
    expect(WORLD_SIMULATION_SEED_STATE.seedHash).toBe(
      WORLD_SIMULATION_SEED_HASH,
    );

    const changedStock = structuredClone(WORLD_SIMULATION_SEED_PAYLOAD);
    changedStock.locations[0].stocks[0].amount = '19';
    expect(sha256(canonicalizeWorldSimulationJson(changedStock))).not.toBe(
      WORLD_SIMULATION_SEED_HASH,
    );

    const changedDoctrine = structuredClone(WORLD_SIMULATION_SEED_PAYLOAD);
    changedDoctrine.factionSeeds[0].doctrine.publicClaim.text += '（改）';
    expect(sha256(canonicalizeWorldSimulationJson(changedDoctrine))).not.toBe(
      WORLD_SIMULATION_SEED_HASH,
    );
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

  it('uses the accepted provisional stocks and capacities', () => {
    expect(findStock('foothill-pavilion')).toMatchObject({
      amount: '18',
      capacity: '40',
    });
    expect(findStock('baishui-ferry')).toMatchObject({
      amount: '72',
      capacity: '150',
    });
    expect(findStock('baishui-town')).toMatchObject({
      amount: '18',
      capacity: '60',
    });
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

    expect(rateFor('spring', 'foothill-pavilion')).toBe('2');
    expect(rateFor('spring', 'baishui-ferry')).toBe('10');
    expect(rateFor('summer', 'foothill-pavilion')).toBe('1');
    expect(rateFor('summer', 'baishui-ferry')).toBe('6');
    expect(rateFor('autumn', 'foothill-pavilion')).toBe('2');
    expect(rateFor('autumn', 'baishui-ferry')).toBe('8');
    expect(rateFor('winter', 'foothill-pavilion')).toBe('0');
    expect(rateFor('winter', 'baishui-ferry')).toBe('2');
    expect(BAISHUI_HERB_GROWTH_PROFILE.recovering).toMatchObject({
      thresholdPercentOfCapacity: 20,
      durationTicks: 3,
      multiplierNumerator: 1,
      multiplierDenominator: 2,
    });
    expect(BAISHUI_HERB_GROWTH_PROFILE.dormant).toMatchObject({
      durationTicks: 5,
      amountPerTick: '0',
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
            BAISHUI_PROVISIONAL_NUMBERS.herb.maxDailyGrowthPerTick,
          ),
        ).toBeLessThanOrEqual(0);
      }
    }
    expect(BAISHUI_PROVISIONAL_NUMBERS.herb.singleHarvestMax).toBe('3');
    expect(
      compareWorldAmounts(
        CHANGQI_TERMINAL_DEMO.preTerminalHarvest.amount,
        BAISHUI_PROVISIONAL_NUMBERS.herb.singleHarvestMax,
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
    expect(total).toBe(108n);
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

describe('聚合人口与角色分项', () => {
  it('seeds one cohort at 220/260 and no population location stock', () => {
    expect(BAISHUI_TOWN_POPULATION_COHORT).toMatchObject({
      size: '220',
      capacity: '260',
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
  it('registers the herb material identity and leaves new world items pending', () => {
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
    for (const itemId of [
      'world.item.pharmacy-tally',
      'world.item.gatherer-knife',
    ]) {
      const item = WORLD_ITEM_SEEDS.find((entry) => entry.itemId === itemId)!;
      expect(item.inventoryGrant).toBe('pending-inventory-registration');
      expect(ITEM_DEFINITIONS.some((entry) => entry.id === itemId)).toBe(false);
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
      ['story.herb.ningxi-root', '3'],
      ['world.item.pharmacy-tally', '1'],
      ['world.item.gatherer-knife', '1'],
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
      amount: '3',
      reason: 'harvest',
      expectedAmountAfter: '15',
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
    expect(parseWorldAmount('18') - parseWorldAmount('3')).toBe(15n);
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

  it('emits stock, population and cache facts with a deterministic terminal gap', () => {
    expect(CHANGQI_TERMINAL_DEMO.expectedNpcStatus).toBe('dead');
    expect(CHANGQI_TERMINAL_DEMO.terminalFactDraft).toMatchObject({
      kind: 'npc.terminated',
      npc: WORLD_ACTOR_REFS.changqi,
      fromStatus: 'active',
      toStatus: 'dead',
      location: WORLD_LOCATION_REFS.foothillPavilion,
      cause: 'patrol-disturbance-slope-fall',
    });
    expect(CHANGQI_TERMINAL_DEMO.deterministic).toBe(true);
    expect(CHANGQI_TERMINAL_DEMO.requiresLlm).toBe(false);
    expect(
      CHANGQI_TERMINAL_DEMO.expectedFacts.map((fact) => fact.kind),
    ).toEqual([
      'stock.transferred',
      'cache.created',
      'population.transitioned',
    ]);
    const transfer = CHANGQI_TERMINAL_DEMO.expectedFacts.find(
      (fact) => fact.kind === 'stock.transferred',
    )!;
    expect(transfer.from.account.kind).toBe('location');
    expect(transfer.to.account.kind).toBe('actor');
    expect(transfer.amount).toBe('3');
    expect(transfer.reason).toBe('harvest');
    expect(transfer.from.resourceId).toBe('herb.baijie-root');
    const population = CHANGQI_TERMINAL_DEMO.expectedFacts.find(
      (fact) => fact.kind === 'population.transitioned',
    )!;
    expect(population.deaths).toBe('1');
    expect(population.sizeAfter).toBe('219');
    expect(
      CHANGQI_TERMINAL_DEMO.executorGaps.map((gap) => gap.factKind).sort(),
    ).toEqual(['cache.decayed', 'npc.terminated']);
    expect(CHANGQI_TERMINAL_DEMO.timeline.at(-1)?.atTick).toBe(5);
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
  it('keeps schedule ids unique and uses the accepted cadences', () => {
    const ids = WORLD_SCHEDULE_SEEDS.map((schedule) => schedule.scheduleId);
    expect(new Set(ids).size).toBe(ids.length);
    const byId = new Map(
      WORLD_SCHEDULE_SEEDS.map((schedule) => [schedule.scheduleId, schedule]),
    );
    expect(byId.get('schedule.ahe.daily-ferry')).toMatchObject({
      dueTick: 0,
      repeatEveryTicks: 1,
      storyProtected: true,
    });
    expect(byId.get('schedule.baishui-town.dawn-ferry')).toMatchObject({
      dueTick: 0,
      repeatEveryTicks: 1,
      storyProtected: true,
    });
    expect(byId.get('schedule.huangfeng.patrol.foothill')).toMatchObject({
      dueTick: 1,
      repeatEveryTicks: 2,
    });
    expect(byId.get('schedule.huangfeng.patrol.ferry')).toMatchObject({
      dueTick: 2,
      repeatEveryTicks: 2,
    });
    expect(byId.get('schedule.wanqiao.herb-order')).toMatchObject({
      dueTick: 0,
      repeatEveryTicks: 7,
    });
    expect(byId.get('schedule.baishui-town.population-check')).toMatchObject({
      dueTick: 7,
      repeatEveryTicks: 7,
    });
    expect(byId.get('schedule.baishui-town.births')).toMatchObject({
      dueTick: 60,
      repeatEveryTicks: 60,
    });
    expect(byId.get('schedule.baishui-town.deaths')).toMatchObject({
      dueTick: 45,
      repeatEveryTicks: 45,
    });
    expect(byId.get('schedule.baishui-town.search-changqi')).toMatchObject({
      dueTick: 1,
    });
    expect(byId.get('schedule.changqi.terminal-demo')).toMatchObject({
      dueTick: 0,
      silentZoneAware: true,
    });
    expect(byId.get('schedule.cache.changqi.decay')).toMatchObject({
      dueTick: 5,
      silentZoneAware: true,
    });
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

describe('暂定数值显式且与验收简案一致', () => {
  it('matches the accepted provisional seed table', () => {
    expect(BAISHUI_PROVISIONAL_NUMBERS.herb.foothillPatch).toEqual({
      amount: '18',
      capacity: '40',
    });
    expect(BAISHUI_PROVISIONAL_NUMBERS.herb.ferryReeds).toEqual({
      amount: '72',
      capacity: '150',
    });
    expect(BAISHUI_PROVISIONAL_NUMBERS.herb.townPharmacy).toEqual({
      amount: '18',
      capacity: '60',
    });
    expect(BAISHUI_PROVISIONAL_NUMBERS.population.initialSize).toBe('220');
    expect(BAISHUI_PROVISIONAL_NUMBERS.population.capacity).toBe('260');
    expect(BAISHUI_PROVISIONAL_NUMBERS.changqi.dailyHarvest).toBe('3');
    expect(BAISHUI_PROVISIONAL_NUMBERS.changqi.decayAfterTicks).toBe(5);
    expect(BAISHUI_PROVISIONAL_NUMBERS.routes.wanqiaoOrderAmount).toBe('4');
    expect(BAISHUI_PROVISIONAL_NUMBERS.routes.wanqiaoOrderEveryTicks).toBe(7);
    expect(
      BAISHUI_PROVISIONAL_NUMBERS.pharmacy.huangfengTaxPercentOfHarvest,
    ).toBe(10);
  });
});
