import type {
  WorldPlaceActionViewV1,
  WorldPlayerAheViewV1,
  WorldPlayerCacheViewV1,
  WorldPlayerFactViewV1,
  WorldPlayerPlaceId,
  WorldPlayerPlaceRefV1,
  WorldPlayerPlaceViewV1,
  WorldPlayerPopulationViewV1,
  WorldPlayerRelationViewV1,
  WorldPlayerStockViewV1,
} from '@daoyou/contracts/world-simulation';
import {
  WorldPlayerPlaceIdSchema,
  WorldPlayerPlaceViewV1Schema,
} from '@daoyou/contracts/world-simulation';
import {
  AHE_NPC_IDENTITY,
  BAISHUI_RESOURCE_IDS,
  WORLD_LOCATION_REFS,
  WORLD_SIMULATION_SEED_PAYLOAD,
  WORLD_SIMULATION_WORLD_ID,
} from '@daoyou/game-content/world-simulation';
import {
  sameWorldActor,
  sameWorldLocation,
  worldActorKey,
  worldLocationKey,
  type WorldActorRef,
  type WorldCacheV1,
  type WorldLocationRef,
  type WorldNpcPlayerRelationV1,
  type WorldNpcStateV1,
} from '@daoyou/game-domain/world-simulation';
import { runDbTasks } from '@server/lib/drizzle/db.js';
import type { DbClient } from '@server/lib/drizzle/db.js';
import { WorldSimulationIntegrityError } from '@server/lib/repositories/world-simulation/errors.js';
import type { WorldPlayerStateViewV1 } from '@server/lib/repositories/world-simulation/playerViewRepository.js';
import { readWorldPlayerStateView } from '@server/lib/repositories/world-simulation/playerViewRepository.js';
import {
  assembleWorldSimulationState,
  withWorldSimulationStateSnapshot,
  type WorldStateAssembly,
} from '../application/catalogState.js';
import { worldItemDisplayName } from './playerItems.js';

const HERB_RESOURCE_ID = BAISHUI_RESOURCE_IDS.herb;
const HARVEST_MAX = Number(
  WORLD_SIMULATION_SEED_PAYLOAD.provisionalProfile.herb.harvestPolicy
    .singleHarvestMax,
);
const RECOVER_THRESHOLD_PERCENT =
  WORLD_SIMULATION_SEED_PAYLOAD.provisionalProfile.herb.harvestPolicy
    .recoveringThresholdPercentOfCapacity;

const LOCATION_BY_PLACE: Readonly<Record<WorldPlayerPlaceId, WorldLocationRef>> =
  {
    'foothill-pavilion': WORLD_LOCATION_REFS.foothillPavilion,
    'baishui-ferry': WORLD_LOCATION_REFS.baishuiFerry,
    'baishui-town': WORLD_LOCATION_REFS.baishuiTown,
  };

const SILENT_LOCATION_KEYS = new Set(
  WORLD_SIMULATION_SEED_PAYLOAD.storyGuard.silentZones.map((zone) =>
    worldLocationKey(zone.location),
  ),
);

const locationSeeds = new Map(
  WORLD_SIMULATION_SEED_PAYLOAD.locations.map((seed) => [
    worldLocationKey(seed.location),
    seed,
  ]),
);

const npcDisplayNames = new Map(
  WORLD_SIMULATION_SEED_PAYLOAD.npcSeeds.map((seed) => [
    seed.identity.npcId,
    seed.identity.displayName,
  ]),
);

const OUTSIDE_PLACE_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  'village-ferry': '村口渡口',
};

export function playerPlaceLocation(
  placeId: WorldPlayerPlaceId,
): WorldLocationRef {
  return LOCATION_BY_PLACE[placeId];
}

export function isSilentPlayerLocation(location: WorldLocationRef): boolean {
  return SILENT_LOCATION_KEYS.has(worldLocationKey(location));
}

function anyPlaceRefOf(location: WorldLocationRef): WorldPlayerPlaceRefV1 {
  if (location.kind !== 'area') {
    throw new WorldSimulationIntegrityError(
      'player place',
      worldLocationKey(location),
      'an NPC place reference must be an area location',
    );
  }
  const seed = locationSeeds.get(worldLocationKey(location));
  return {
    placeId: location.placeId,
    displayName:
      seed?.displayName ??
      OUTSIDE_PLACE_DISPLAY_NAMES[location.placeId] ??
      location.placeId,
  };
}

function placeRefOf(location: WorldLocationRef): WorldPlayerPlaceRefV1 {
  const placeId = playerPlaceIdOfLocation(location);
  return {
    placeId,
    displayName: anyPlaceRefOf(location).displayName,
  };
}

export function playerPlaceIdOfLocation(
  location: WorldLocationRef,
): WorldPlayerPlaceId {
  if (location.kind !== 'area') {
    throw new WorldSimulationIntegrityError(
      'player place',
      worldLocationKey(location),
      'the player slice only knows area places',
    );
  }
  const parsed = WorldPlayerPlaceIdSchema.safeParse(location.placeId);
  if (!parsed.success) {
    throw new WorldSimulationIntegrityError(
      'player place',
      worldLocationKey(location),
      `place ${location.placeId} is outside the three-place player slice`,
    );
  }
  return parsed.data;
}

function placeDescriptionOf(location: WorldLocationRef): string {
  const seed = locationSeeds.get(worldLocationKey(location));
  return seed?.role.text ?? '';
}

function displayNameOfActor(actor: WorldActorRef): string {
  switch (actor.kind) {
    case 'npc':
      return npcDisplayNames.get(actor.id) ?? actor.id;
    case 'player':
      return '同行修士';
    default:
      return actor.id;
  }
}

function aheStateOf(assembly: WorldStateAssembly): WorldNpcStateV1 {
  const state = assembly.state.npcStates.find((npc) =>
    sameWorldActor(npc.npc, {
      kind: 'npc',
      id: AHE_NPC_IDENTITY.npcId,
    }),
  );
  if (!state) {
    throw new WorldSimulationIntegrityError(
      'npc state',
      worldActorKey({ kind: 'npc', id: AHE_NPC_IDENTITY.npcId }),
      'the Ahe NPC state is missing',
    );
  }
  return state;
}

export function worldPlayerRelationViewOf(
  relation: WorldNpcPlayerRelationV1 | null,
): WorldPlayerRelationViewV1 {
  if (!relation) {
    return {
      version: 1,
      persisted: false,
      scores: { familiarity: 0, trust: 0, debt: 0, fear: 0 },
      revision: 0,
    };
  }
  return {
    version: 1,
    persisted: true,
    scores: relation.scores,
    revision: relation.revision,
  };
}

function aheViewOf(
  assembly: WorldStateAssembly,
  playerState: WorldPlayerStateViewV1,
  currentPlace: WorldLocationRef,
): WorldPlayerAheViewV1 {
  const state = aheStateOf(assembly);
  const location = anyPlaceRefOf(state.location);
  const relation = playerState.relations.find((candidate) =>
    sameWorldActor(candidate.npc, {
      kind: 'npc',
      id: AHE_NPC_IDENTITY.npcId,
    }),
  );
  return {
    version: 1,
    npcId: AHE_NPC_IDENTITY.npcId,
    displayName: AHE_NPC_IDENTITY.displayName,
    status: state.status,
    location,
    present:
      state.status === 'active' && sameWorldLocation(state.location, currentPlace),
    relation: worldPlayerRelationViewOf(relation ?? null),
  };
}

function stockViewOf(
  assembly: WorldStateAssembly,
  placeId: WorldPlayerPlaceId,
  stock: WorldStateAssembly['state']['stocks'][number],
): WorldPlayerStockViewV1 {
  const resource = assembly.catalog.resources.find(
    (candidate) => candidate.resourceId === stock.stock.resourceId,
  );
  return {
    version: 1,
    resourceId: stock.stock.resourceId,
    displayName: resource?.displayName ?? stock.stock.resourceId,
    amount: stock.amount,
    capacity: stock.capacity,
    revision: stock.revision,
    ...(placeId === 'foothill-pavilion' &&
    stock.stock.resourceId === HERB_RESOURCE_ID
      ? { recoverThresholdPercent: RECOVER_THRESHOLD_PERCENT }
      : {}),
  };
}

function populationViewOf(
  assembly: WorldStateAssembly,
  cohort: WorldStateAssembly['state']['cohorts'][number],
): WorldPlayerPopulationViewV1 {
  const resource = assembly.catalog.resources.find(
    (candidate) => candidate.resourceId === cohort.resourceId,
  );
  return {
    version: 1,
    cohortId: cohort.cohort.cohortId,
    displayName: resource?.displayName ?? cohort.cohort.cohortId,
    size: cohort.size,
    capacity: cohort.capacity,
    revision: cohort.revision,
  };
}

function cacheViewOf(
  cache: WorldCacheV1,
  discoveredAt: string,
  playerId: string,
): WorldPlayerCacheViewV1 {
  return {
    version: 1,
    cacheId: cache.cacheId,
    source: {
      actorId: cache.sourceActor.id,
      displayName: displayNameOfActor(cache.sourceActor),
    },
    items: cache.items.map((item) => ({
      itemId: item.itemId,
      displayName: worldItemDisplayName(item.itemId),
      quantity: Number(item.quantity),
    })),
    status: cache.status,
    revision: cache.revision,
    discoveredAt,
    claimedByCurrentPlayer:
      cache.claimedBy !== undefined &&
      cache.claimedBy.kind === 'player' &&
      cache.claimedBy.id === playerId,
  };
}

function placeInsightOf(placeId: WorldPlayerPlaceId): string {
  switch (placeId) {
    case 'foothill-pavilion':
      return `单次最多采 ${HARVEST_MAX} 份；低于容量的 ${RECOVER_THRESHOLD_PERCENT}% 会转薄。`;
    case 'baishui-ferry':
      return '白水渡的货和阿禾的船期都从这里过。';
    case 'baishui-town':
      return '白水镇的药铺靠每日进货周转。';
  }
}

function factsOf(input: {
  place: WorldPlayerPlaceRefV1;
  placeId: WorldPlayerPlaceId;
  stocks: WorldPlayerStockViewV1[];
  populations: WorldPlayerPopulationViewV1[];
  caches: WorldPlayerCacheViewV1[];
  ahe: WorldPlayerAheViewV1;
}): WorldPlayerFactViewV1[] {
  const facts: WorldPlayerFactViewV1[] = [];
  const stock = input.stocks.find(
    (candidate) => candidate.resourceId === HERB_RESOURCE_ID,
  );
  if (stock) {
    facts.push({
      version: 1,
      kind: 'public',
      source: 'world',
      text: `${input.place.displayName}现有${stock.displayName} ${stock.amount}/${stock.capacity} 份。`,
    });
  }
  const population = input.populations[0];
  if (population) {
    facts.push({
      version: 1,
      kind: 'public',
      source: 'world',
      text: `${input.place.displayName}居民 ${population.size}/${population.capacity} 人。`,
    });
  }
  if (input.ahe.status === 'active') {
    facts.push({
      version: 1,
      kind: 'public',
      source: 'content',
      text: `阿禾在${input.ahe.location.displayName}摆渡。`,
    });
  } else {
    facts.push({
      version: 1,
      kind: 'public',
      source: 'world',
      text: '阿禾不在渡口。',
    });
  }
  for (const cache of input.caches) {
    if (cache.status === 'available') {
      facts.push({
        version: 1,
        kind: 'own',
        source: 'discovery',
        text: `${cache.source.displayName}留下的${itemSummaryOfCache(cache)}还在。`,
      });
    } else if (cache.claimedByCurrentPlayer) {
      facts.push({
        version: 1,
        kind: 'own',
        source: 'discovery',
        text: `你已取走${cache.source.displayName}留下的东西。`,
      });
    } else if (cache.status === 'decayed') {
      facts.push({
        version: 1,
        kind: 'own',
        source: 'discovery',
        text: `${cache.source.displayName}留下的东西已经朽坏散失。`,
      });
    } else {
      facts.push({
        version: 1,
        kind: 'own',
        source: 'discovery',
        text: `${cache.source.displayName}留下的东西已经不见了。`,
      });
    }
  }
  const relation = input.ahe.relation;
  if (relation.persisted) {
    const text =
      relation.scores.trust >= 50000
        ? '阿禾信得过你。'
        : relation.scores.familiarity >= 150000
          ? '阿禾把你当成熟客。'
          : '阿禾记得你。';
    facts.push({ version: 1, kind: 'own', source: 'relation', text });
  }
  facts.push({
    version: 1,
    kind: 'public',
    source: 'content',
    text: placeInsightOf(input.placeId),
  });
  return facts.slice(0, 5);
}

function itemSummaryOfCache(cache: WorldPlayerCacheViewV1): string {
  return cache.items
    .slice(0, 4)
    .map((item) => `${item.displayName}×${item.quantity}`)
    .join('、');
}

function harvestActionOf(input: {
  placeId: WorldPlayerPlaceId;
  stock: WorldPlayerStockViewV1 | undefined;
  worldRevision: number;
}): WorldPlaceActionViewV1 | null {
  if (input.placeId !== 'foothill-pavilion') return null;
  if (!input.stock) {
    return {
      version: 1,
      key: 'harvest',
      label: '采白节根',
      enabled: false,
      disabledReason: '这里没有可采的白节根。',
      expectedWorldRevision: input.worldRevision,
      expectedStockRevision: 0,
      harvestMaxAmount: 1,
    };
  }
  const available = Math.min(HARVEST_MAX, Number(input.stock.amount));
  if (available < 1) {
    return {
      version: 1,
      key: 'harvest',
      label: '采白节根',
      enabled: false,
      disabledReason: '柳坡的白节根已经被采空了。',
      expectedWorldRevision: input.worldRevision,
      expectedStockRevision: input.stock.revision,
      harvestMaxAmount: 1,
    };
  }
  return {
    version: 1,
    key: 'harvest',
    label: '采白节根',
    enabled: true,
    expectedWorldRevision: input.worldRevision,
    expectedStockRevision: input.stock.revision,
    harvestMaxAmount: available,
  };
}

function searchActionOf(
  placeId: WorldPlayerPlaceId,
  worldRevision: number,
): WorldPlaceActionViewV1 {
  const label =
    placeId === 'foothill-pavilion'
      ? '在柳坡搜寻'
      : placeId === 'baishui-ferry'
        ? '在渡口搜寻'
        : '在镇上打听';
  return {
    version: 1,
    key: 'search',
    label,
    enabled: true,
    expectedWorldRevision: worldRevision,
  };
}

function claimActionOf(input: {
  caches: WorldPlayerCacheViewV1[];
  worldRevision: number;
}): WorldPlaceActionViewV1 | null {
  const cache = input.caches[0];
  if (!cache) return null;
  if (cache.status === 'available') {
    return {
      version: 1,
      key: 'claim',
      label: '认领遗藏',
      enabled: true,
      expectedWorldRevision: input.worldRevision,
      expectedCacheRevision: cache.revision,
      cacheId: cache.cacheId,
    };
  }
  const disabledReason = cache.claimedByCurrentPlayer
    ? '你已经取走了遗藏。'
    : cache.status === 'decayed'
      ? '遗藏已经朽坏散失。'
      : '遗藏已经被人取走。';
  return {
    version: 1,
    key: 'claim',
    label: '认领遗藏',
    enabled: false,
    disabledReason,
    expectedWorldRevision: input.worldRevision,
  };
}

function relationActionOf(
  ahe: WorldPlayerAheViewV1,
  worldRevision: number,
): WorldPlaceActionViewV1 {
  if (ahe.status !== 'active') {
    return {
      version: 1,
      key: 'relation',
      label: '回想与阿禾的交情',
      enabled: false,
      disabledReason: '阿禾现在已经不在渡口了。',
      expectedWorldRevision: worldRevision,
    };
  }
  return {
    version: 1,
    key: 'relation',
    label: '回想与阿禾的交情',
    enabled: true,
    expectedWorldRevision: worldRevision,
  };
}

export function buildWorldPlayerPlaceView(input: {
  assembly: WorldStateAssembly;
  playerState: WorldPlayerStateViewV1;
  playerId: string;
  placeId: WorldPlayerPlaceId;
}): WorldPlayerPlaceViewV1 {
  const placeId = WorldPlayerPlaceIdSchema.parse(input.placeId);
  const location = LOCATION_BY_PLACE[placeId];
  const place = {
    placeId,
    displayName: placeRefOf(location).displayName,
    description: placeDescriptionOf(location),
  };
  const stocks = input.assembly.state.stocks
    .filter((stock) => sameWorldLocation(stock.stock.location, location))
    .map((stock) => stockViewOf(input.assembly, placeId, stock));
  const populations = input.assembly.state.cohorts
    .filter((cohort) => sameWorldLocation(cohort.cohort.location, location))
    .map((cohort) => populationViewOf(input.assembly, cohort));
  const ahe = aheViewOf(input.assembly, input.playerState, location);
  const caches = input.playerState.caches
    .filter((entry) => sameWorldLocation(entry.cache.location, location))
    .map((entry) =>
      cacheViewOf(entry.cache, entry.discovery.discoveredAt, input.playerId),
    );
  const actions = [
    harvestActionOf({
      placeId,
      stock: stocks.find((stock) => stock.resourceId === HERB_RESOURCE_ID),
      worldRevision: input.assembly.world.revision,
    }),
    searchActionOf(placeId, input.assembly.world.revision),
    claimActionOf({ caches, worldRevision: input.assembly.world.revision }),
    relationActionOf(ahe, input.assembly.world.revision),
  ].filter((action): action is WorldPlaceActionViewV1 => action !== null);
  return {
    version: 1,
    worldId: WORLD_SIMULATION_WORLD_ID,
    worldRevision: input.assembly.world.revision,
    worldTick: input.assembly.world.tick,
    place,
    stocks,
    populations,
    ahe,
    caches,
    facts: factsOf({
      place,
      placeId,
      stocks,
      populations,
      caches,
      ahe,
    }),
    actions,
  };
}

export async function readWorldPlayerPlaceView(
  db: DbClient,
  playerId: string,
  placeId: WorldPlayerPlaceId,
): Promise<WorldPlayerPlaceViewV1> {
  return withWorldSimulationStateSnapshot(db, async (tx) => {
    const [assembly, playerState] = await runDbTasks(tx, [
      () => assembleWorldSimulationState(tx),
      () =>
        readWorldPlayerStateView(tx, WORLD_SIMULATION_WORLD_ID, playerId),
    ]);
    return WorldPlayerPlaceViewV1Schema.parse(
      buildWorldPlayerPlaceView({
        assembly,
        playerState,
        playerId,
        placeId,
      }),
    );
  });
}


