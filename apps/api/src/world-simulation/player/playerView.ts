import type {
  WorldPlaceActionViewV1,
  WorldPlayerAheRouteViewV1,
  WorldPlayerAheStoryViewV1,
  WorldPlayerAheViewV1,
  WorldPlayerCacheViewV1,
  WorldPlayerClockViewV1,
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
import { getStoryChapter } from '@daoyou/game-content/story/catalog';
import {
  AHE_NPC_IDENTITY,
  BAISHUI_LIVING_ROUTE_IDS,
  BAISHUI_LIVING_ROUTINES,
  BAISHUI_RESOURCE_IDS,
  BAISHUI_SCHEDULE_IDS,
  WORLD_LOCATION_REFS,
  WORLD_SCHEDULE_SEEDS,
  WORLD_SIMULATION_SEED_PAYLOAD,
  WORLD_SIMULATION_WORLD_ID,
} from '@daoyou/game-content/world-simulation';
import type { StoryProgress } from '@daoyou/game-domain/story';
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
import { rewindToUnwatchedPerformance } from '@daoyou/game-rules/story';
import { worldStockGrowthMode } from '@daoyou/game-rules/world-simulation';
import {
  getRuntimeEnvironment,
  resolveWorldSimulationClockConfig,
} from '@server/lib/config/environment.js';
import type { DbClient, DbExecutor } from '@server/lib/drizzle/db.js';
import { runDbTasks } from '@server/lib/drizzle/db.js';
import { listCultivatorStories } from '@server/lib/repositories/storyRepository.js';
import { WorldSimulationIntegrityError } from '@server/lib/repositories/world-simulation/errors.js';
import type { WorldPlayerStateViewV1 } from '@server/lib/repositories/world-simulation/playerViewRepository.js';
import { readWorldPlayerStateView } from '@server/lib/repositories/world-simulation/playerViewRepository.js';
import { listAppliedFacts } from '@server/lib/repositories/world-simulation/transitionReceiptRepository.js';
import {
  getWorldClock,
  type WorldClockState,
} from '@server/lib/repositories/world-simulation/worldStateRepository.js';
import {
  assembleWorldSimulationState,
  withWorldSimulationStateSnapshot,
  type WorldStateAssembly,
} from '../application/catalogState.js';
import { buildWorldClockView } from '../application/clock.js';
import { worldCacheExteriorOf, worldItemDisplayName } from './playerItems.js';

const HERB_RESOURCE_ID = BAISHUI_RESOURCE_IDS.herb;
const HARVEST_MAX = Number(
  WORLD_SIMULATION_SEED_PAYLOAD.provisionalProfile.herb.harvestPolicy
    .singleHarvestMax,
);
const HERB_GROWTH =
  WORLD_SIMULATION_SEED_PAYLOAD.provisionalProfile.herb.growth;
const RECOVER_THRESHOLD_PERCENT =
  HERB_GROWTH.recovering.thresholdPercentOfCapacity;
const RECOVERING_DAYS = HERB_GROWTH.recovering.durationTicks;
const DORMANT_DAYS = HERB_GROWTH.dormant.durationTicks;
const CACHE_DECAY_DUE_WORLD_TICK = WORLD_SCHEDULE_SEEDS.find(
  (schedule) => schedule.scheduleId === BAISHUI_SCHEDULE_IDS.cacheChangqiDecay,
)?.dueTick;

const AHE_NPC = { kind: 'npc', id: AHE_NPC_IDENTITY.npcId } as const;
const AHE_PROTECTION =
  WORLD_SIMULATION_SEED_PAYLOAD.storyGuard.protectedNpcs.find(
    (protection) =>
      protection.worldNpc?.kind === 'npc' &&
      protection.worldNpc.id === AHE_NPC_IDENTITY.npcId,
  );
const AHE_CAST_SCRIPTS = new Set(
  AHE_PROTECTION?.performanceCasts.flatMap((cast) => cast.scriptIds) ?? [],
);
const SILENT_STORY_IDS = new Set(
  WORLD_SIMULATION_SEED_PAYLOAD.storyGuard.silentZones.flatMap((zone) =>
    zone.protectedStoryEntries.map((entry) => entry.refId),
  ),
);
const AHE_ROUTE = BAISHUI_LIVING_ROUTINES.routes.find(
  (route) => route.routeId === BAISHUI_LIVING_ROUTE_IDS.aheMorningFerry,
);

const LOCATION_BY_PLACE: Readonly<
  Record<WorldPlayerPlaceId, WorldLocationRef>
> = {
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

function cacheClaimantLabel(actor: WorldActorRef | undefined): string {
  if (!actor) return '别人';
  switch (actor.kind) {
    case 'aggregate':
      return '镇上人';
    case 'faction':
      return actor.id === 'huangfeng'
        ? '巡山弟子'
        : actor.id === 'wanqiao'
          ? '万窍山的人'
          : '外路人';
    case 'npc':
      return '山里人';
    case 'player':
      return '另一位修士';
    default:
      return '别人';
  }
}

export interface WorldPlayerAheStoryState {
  storyId: string;
  beatId: string;
  mode: 'pinned' | 'suppressed';
  location?: WorldLocationRef;
}

function storyLocationOf(
  location: { kind: string; areaId?: string; placeId?: string } | undefined,
): WorldLocationRef | undefined {
  if (!location || location.kind !== 'area') return undefined;
  if (!location.areaId || !location.placeId) return undefined;
  return {
    kind: 'area',
    areaId: location.areaId,
    placeId: location.placeId,
  };
}

/**
 * Player-scoped story precedence for Ahe (M22 §7): an active beat that casts
 * Ahe pins his location; an active silent-zone beat suppresses his
 * environmental presence. The world NPC state itself never moves for one
 * player, so other players keep the global route.
 */
export function worldPlayerAheStoryStateOf(
  progress: readonly StoryProgress[],
): WorldPlayerAheStoryState | undefined {
  const active = progress.filter((entry) => entry.status === 'active');
  for (const entry of active) {
    let chapter;
    try {
      chapter = getStoryChapter(entry.storyId);
    } catch {
      continue;
    }
    const normalized = rewindToUnwatchedPerformance(chapter, entry);
    const beat = chapter.beats.find(
      (candidate) => candidate.id === normalized.beatId,
    );
    if (!beat || !('script' in beat) || !beat.script) continue;
    if (!AHE_CAST_SCRIPTS.has(beat.script)) continue;
    const location = storyLocationOf(
      'location' in beat ? beat.location : undefined,
    );
    if (!location) continue;
    return {
      storyId: entry.storyId,
      beatId: normalized.beatId,
      mode: 'pinned',
      location,
    };
  }
  for (const entry of active) {
    if (SILENT_STORY_IDS.has(entry.storyId)) {
      return {
        storyId: entry.storyId,
        beatId: entry.beatId,
        mode: 'suppressed',
      };
    }
  }
  return undefined;
}

function aheStoryViewOf(
  story: WorldPlayerAheStoryState,
): WorldPlayerAheStoryViewV1 {
  return { storyId: story.storyId, beatId: story.beatId, mode: story.mode };
}

function aheRouteViewOf(
  location: WorldLocationRef,
): WorldPlayerAheRouteViewV1 | undefined {
  if (!AHE_ROUTE) return undefined;
  const matches = AHE_ROUTE.steps.filter((step) =>
    sameWorldLocation(step.location, location),
  );
  if (matches.length !== 1) return undefined;
  const step = matches[0];
  return { stepId: step.stepId, text: step.visibleEvidence.text };
}

function worldClockViewOf(
  clock: WorldClockState | null,
  world: WorldStateAssembly['world'],
): WorldPlayerClockViewV1 | undefined {
  const view = buildWorldClockView({
    world,
    clockSettledAt: clock?.clockSettledAt ?? null,
    config: resolveWorldSimulationClockConfig(getRuntimeEnvironment()),
  });
  if (!view.enabled) return undefined;
  return {
    tickIntervalMs: view.tickIntervalMs,
    ...(view.nextTickAt === null ? {} : { nextTickAt: view.nextTickAt }),
  };
}

async function readCacheStatusChangedTicks(
  executor: DbExecutor,
  caches: WorldPlayerStateViewV1['caches'],
): Promise<ReadonlyMap<string, number>> {
  const changed = caches.filter((entry) => entry.cache.status !== 'available');
  if (changed.length === 0) return new Map();
  const ticks = new Map<string, number>();
  const fromWorldRevision = Math.min(
    ...changed.map((entry) => entry.discovery.worldRevision),
  );
  const facts = await listAppliedFacts(executor, WORLD_SIMULATION_WORLD_ID, {
    fromWorldRevision,
    limit: 1000,
  });
  for (const row of facts) {
    if (row.kind !== 'cache.claimed' && row.kind !== 'cache.decayed') continue;
    const fact = row.fact;
    if (fact.kind !== 'cache.claimed' && fact.kind !== 'cache.decayed')
      continue;
    if (!changed.some((entry) => entry.cache.cacheId === fact.cacheId))
      continue;
    ticks.set(fact.cacheId, row.tick);
  }
  return ticks;
}

function aheStateOf(assembly: WorldStateAssembly): WorldNpcStateV1 {
  const state = assembly.state.npcStates.find((npc) =>
    sameWorldActor(npc.npc, AHE_NPC),
  );
  if (!state) {
    throw new WorldSimulationIntegrityError(
      'npc state',
      worldActorKey(AHE_NPC),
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
  storyProgress: readonly StoryProgress[],
  currentPlace: WorldLocationRef,
): WorldPlayerAheViewV1 {
  const state = aheStateOf(assembly);
  const relation = playerState.relations.find((candidate) =>
    sameWorldActor(candidate.npc, AHE_NPC),
  );
  const story = worldPlayerAheStoryStateOf(storyProgress);
  const suppressed = story?.mode === 'suppressed';
  const displayLocation =
    story?.mode === 'pinned' && story.location
      ? story.location
      : state.location;
  const route =
    story === undefined && state.status === 'active'
      ? aheRouteViewOf(state.location)
      : undefined;
  return {
    version: 1,
    npcId: AHE_NPC_IDENTITY.npcId,
    displayName: AHE_NPC_IDENTITY.displayName,
    status: state.status,
    location: anyPlaceRefOf(displayLocation),
    present:
      state.status === 'active' &&
      !suppressed &&
      sameWorldLocation(displayLocation, currentPlace),
    relation: worldPlayerRelationViewOf(relation ?? null),
    ...(story === undefined ? {} : { story: aheStoryViewOf(story) }),
    ...(route === undefined ? {} : { route }),
  };
}

function stockGrowthOf(
  assembly: WorldStateAssembly,
  stock: WorldStateAssembly['state']['stocks'][number],
): Pick<
  WorldPlayerStockViewV1,
  'recoverThresholdPercent' | 'growthMode' | 'recoveringDays' | 'dormantDays'
> | null {
  if (stock.stock.resourceId !== HERB_RESOURCE_ID) return null;
  const resource = assembly.catalog.resources.find(
    (candidate) => candidate.resourceId === stock.stock.resourceId,
  );
  const seed = locationSeeds.get(worldLocationKey(stock.stock.location));
  if (!resource?.naturallyGrowing || seed?.growth.naturallyGrows !== true) {
    return null;
  }
  return {
    recoverThresholdPercent: RECOVER_THRESHOLD_PERCENT,
    growthMode: worldStockGrowthMode({
      amount: stock.amount,
      capacity: stock.capacity,
      thresholdPercentOfCapacity: RECOVER_THRESHOLD_PERCENT,
    }),
    recoveringDays: RECOVERING_DAYS,
    dormantDays: DORMANT_DAYS,
  };
}

function stockViewOf(
  assembly: WorldStateAssembly,
  stock: WorldStateAssembly['state']['stocks'][number],
): WorldPlayerStockViewV1 {
  const resource = assembly.catalog.resources.find(
    (candidate) => candidate.resourceId === stock.stock.resourceId,
  );
  const growth = stockGrowthOf(assembly, stock);
  return {
    version: 1,
    resourceId: stock.stock.resourceId,
    displayName: resource?.displayName ?? stock.stock.resourceId,
    amount: stock.amount,
    capacity: stock.capacity,
    revision: stock.revision,
    ...(growth ?? {}),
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
  statusChangedWorldTick?: number,
): WorldPlayerCacheViewV1 {
  const claimedByCurrentPlayer =
    cache.claimedBy !== undefined &&
    cache.claimedBy.kind === 'player' &&
    cache.claimedBy.id === playerId;
  return {
    version: 1,
    cacheId: cache.cacheId,
    exterior: worldCacheExteriorOf(cache.cacheId),
    ...(claimedByCurrentPlayer
      ? {
          source: {
            actorId: cache.sourceActor.id,
            displayName: displayNameOfActor(cache.sourceActor),
          },
          items: cache.items.map((item) => ({
            itemId: item.itemId,
            displayName: worldItemDisplayName(item.itemId),
            quantity: Number(item.quantity),
          })),
        }
      : {}),
    status: cache.status,
    revision: cache.revision,
    discoveredAt,
    claimedByCurrentPlayer,
    ...(cache.status === 'available'
      ? CACHE_DECAY_DUE_WORLD_TICK === undefined
        ? {}
        : { decayDueWorldTick: CACHE_DECAY_DUE_WORLD_TICK }
      : statusChangedWorldTick === undefined
        ? {}
        : { statusChangedWorldTick }),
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

interface FactDraft {
  fact: WorldPlayerFactViewV1;
  /** Whether this fact may become the place's single change lead. */
  lead: boolean;
}

function factDraft(
  kind: WorldPlayerFactViewV1['kind'],
  source: WorldPlayerFactViewV1['source'],
  text: string,
  lead = false,
): FactDraft {
  return { fact: { version: 1, kind, source, text }, lead };
}

function worldDayLabel(tick: number): string {
  return `世界第 ${tick + 1} 日`;
}

function factsOf(input: {
  place: WorldPlayerPlaceRefV1;
  placeId: WorldPlayerPlaceId;
  stocks: WorldPlayerStockViewV1[];
  populations: WorldPlayerPopulationViewV1[];
  caches: WorldPlayerCacheViewV1[];
  ahe: WorldPlayerAheViewV1;
  cacheClaimLabels: ReadonlyMap<string, string>;
}): WorldPlayerFactViewV1[] {
  const drafts: FactDraft[] = [];
  const stock = input.stocks.find(
    (candidate) => candidate.resourceId === HERB_RESOURCE_ID,
  );

  for (const cache of input.caches) {
    if (cache.status === 'available') continue;
    if (cache.claimedByCurrentPlayer) continue;
    const when =
      cache.statusChangedWorldTick === undefined
        ? ''
        : `在${worldDayLabel(cache.statusChangedWorldTick)}`;
    const outcome =
      cache.status === 'decayed'
        ? `${when}已经朽坏散失`
        : `${when}被${input.cacheClaimLabels.get(cache.cacheId) ?? '别人'}取走`;
    drafts.push(
      factDraft(
        'own',
        'discovery',
        `你上次查看之后，${cache.exterior.title}${outcome}。`,
        true,
      ),
    );
  }

  if (input.ahe.story) {
    drafts.push(
      factDraft(
        'own',
        'story',
        input.ahe.story.mode === 'pinned'
          ? `剧情中：阿禾在${input.ahe.location.displayName}，主线过了才谈日常。`
          : '剧情中：阿禾的日常船期暂不显示。',
        true,
      ),
    );
  }

  for (const cache of input.caches) {
    if (cache.status !== 'available') continue;
    drafts.push(
      factDraft(
        'own',
        'discovery',
        `${cache.exterior.title}还在原处，你还没打开。`,
        true,
      ),
    );
  }

  if (stock?.growthMode === 'recovering') {
    drafts.push(
      factDraft(
        'public',
        'world',
        `${input.place.displayName}的${stock.displayName}只剩 ${stock.amount}/${stock.capacity}，正在恢复，${stock.recoveringDays} 日内再生减半。`,
        true,
      ),
    );
  } else if (stock?.growthMode === 'dormant') {
    drafts.push(
      factDraft(
        'public',
        'world',
        `${input.place.displayName}的${stock.displayName}已经采空，进入 ${stock.dormantDays} 日枯竭期，暂不再生。`,
        true,
      ),
    );
  } else if (stock) {
    drafts.push(
      factDraft(
        'public',
        'world',
        `${input.place.displayName}现有${stock.displayName} ${stock.amount}/${stock.capacity} 份。`,
      ),
    );
  }

  if (!input.ahe.story) {
    if (input.ahe.status === 'active') {
      drafts.push(
        factDraft(
          'public',
          'content',
          input.ahe.present
            ? `阿禾的船今日靠${input.place.displayName}。`
            : `阿禾今日在${input.ahe.location.displayName}。`,
          true,
        ),
      );
    } else {
      drafts.push(factDraft('public', 'world', '阿禾不在渡口。'));
    }
  }

  for (const cache of input.caches) {
    if (!cache.claimedByCurrentPlayer) continue;
    const { source, items } = cache;
    if (source === undefined || items === undefined) continue;
    drafts.push(
      factDraft(
        'own',
        'discovery',
        `你已打开${cache.exterior.title}，取走了${source.displayName}留下的${itemSummaryOfCache(items)}。`,
      ),
    );
  }

  const population = input.populations[0];
  if (population) {
    drafts.push(
      factDraft(
        'public',
        'world',
        `${input.place.displayName}居民 ${population.size}/${population.capacity} 人。`,
      ),
    );
  }

  const relation = input.ahe.relation;
  if (relation.persisted) {
    const text =
      relation.scores.trust >= 50000
        ? '阿禾信得过你。'
        : relation.scores.familiarity >= 150000
          ? '阿禾把你当成熟客。'
          : '阿禾记得你。';
    drafts.push(factDraft('own', 'relation', text));
  }

  drafts.push(factDraft('public', 'content', placeInsightOf(input.placeId)));

  const lead = drafts.find((draft) => draft.lead);
  const facts = drafts.slice(0, 5).map((draft) => draft.fact);
  if (lead && facts.includes(lead.fact)) {
    lead.fact.emphasis = 'change';
    facts.sort((left, right) =>
      left.emphasis === right.emphasis ? 0 : left.emphasis ? -1 : 1,
    );
  }
  return facts;
}

function itemSummaryOfCache(
  items: NonNullable<WorldPlayerCacheViewV1['items']>,
): string {
  return items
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
  if (ahe.story) {
    return {
      version: 1,
      key: 'relation',
      label: '回想与阿禾的交情',
      enabled: false,
      disabledReason:
        ahe.story.mode === 'pinned'
          ? '主线剧情中，阿禾暂不闲谈。'
          : '主线剧情中，阿禾的日常招呼暂不可用。',
      expectedWorldRevision: worldRevision,
    };
  }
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
  if (!ahe.present) {
    return {
      version: 1,
      key: 'relation',
      label: '回想与阿禾的交情',
      enabled: false,
      disabledReason: '阿禾不在此处，无法闲谈。',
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
  storyProgress?: readonly StoryProgress[];
  cacheStatusChangedTicks?: ReadonlyMap<string, number>;
  clock?: WorldPlayerClockViewV1;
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
    .map((stock) => stockViewOf(input.assembly, stock));
  const populations = input.assembly.state.cohorts
    .filter((cohort) => sameWorldLocation(cohort.cohort.location, location))
    .map((cohort) => populationViewOf(input.assembly, cohort));
  const ahe = aheViewOf(
    input.assembly,
    input.playerState,
    input.storyProgress ?? [],
    location,
  );
  const caches = input.playerState.caches
    .filter((entry) => sameWorldLocation(entry.cache.location, location))
    .map((entry) =>
      cacheViewOf(
        entry.cache,
        entry.discovery.discoveredAt,
        input.playerId,
        input.cacheStatusChangedTicks?.get(entry.cache.cacheId),
      ),
    );
  const cacheClaimLabels = new Map(
    input.playerState.caches
      .filter((entry) => entry.cache.claimedBy !== undefined)
      .map((entry) => [
        entry.cache.cacheId,
        cacheClaimantLabel(entry.cache.claimedBy),
      ]),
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
    ...(input.clock === undefined ? {} : { clock: input.clock }),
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
      cacheClaimLabels,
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
    const [assembly, playerState, storyProgress, clock] = await runDbTasks(tx, [
      () => assembleWorldSimulationState(tx),
      () => readWorldPlayerStateView(tx, WORLD_SIMULATION_WORLD_ID, playerId),
      () => listCultivatorStories(playerId, 'main', tx),
      () => getWorldClock(tx, WORLD_SIMULATION_WORLD_ID),
    ]);
    const cacheStatusChangedTicks = await readCacheStatusChangedTicks(
      tx,
      playerState.caches,
    );
    return WorldPlayerPlaceViewV1Schema.parse(
      buildWorldPlayerPlaceView({
        assembly,
        playerState,
        playerId,
        placeId,
        storyProgress,
        cacheStatusChangedTicks,
        clock: worldClockViewOf(clock, assembly.world),
      }),
    );
  });
}
