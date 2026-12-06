import {
  WorldStateV1Schema,
  canonicalizeWorldSimulationJson,
  type WorldStateV1,
} from '@daoyou/game-domain/world-simulation';
import { WORLD_FACTION_SEEDS, WORLD_NPC_SEEDS } from './actors.js';
import { CHANGQI_CACHE_TEMPLATE, CHANGQI_TERMINAL_DEMO } from './caches.js';
import { WORLD_ITEM_SEEDS } from './items.js';
import { WORLD_LOCATION_SEEDS, WORLD_SIMULATION_FLOWS } from './locations.js';
import {
  BAISHUI_POPULATION_DYNAMICS,
  BAISHUI_TOWN_POPULATION_COHORT,
} from './populations.js';
import { BAISHUI_PROVISIONAL_PROFILE } from './provisional.js';
import {
  BAISHUI_HERB_GROWTH_PROFILE,
  WORLD_SIMULATION_RESOURCES,
} from './resources.js';
import { WORLD_SCHEDULE_SEEDS } from './schedules.js';
import {
  WorldSimulationSeedPayloadV1Schema,
  type WorldSimulationSeedPayloadV1,
} from './schemas.js';
import { WORLD_STORY_GUARD } from './story-guard.js';
import { WORLD_SIMULATION_SEED_METADATA } from './world.js';

export const WORLD_SIMULATION_SEED_PAYLOAD: WorldSimulationSeedPayloadV1 =
  WorldSimulationSeedPayloadV1Schema.parse({
    version: 1,
    metadata: WORLD_SIMULATION_SEED_METADATA,
    resources: WORLD_SIMULATION_RESOURCES,
    growthProfile: BAISHUI_HERB_GROWTH_PROFILE,
    locations: WORLD_LOCATION_SEEDS,
    flows: WORLD_SIMULATION_FLOWS,
    population: BAISHUI_TOWN_POPULATION_COHORT,
    provisionalProfile: BAISHUI_PROVISIONAL_PROFILE,
    populationDynamics: BAISHUI_POPULATION_DYNAMICS,
    factionSeeds: WORLD_FACTION_SEEDS,
    npcSeeds: WORLD_NPC_SEEDS,
    items: WORLD_ITEM_SEEDS,
    cacheTemplate: CHANGQI_CACHE_TEMPLATE,
    terminalDemo: CHANGQI_TERMINAL_DEMO,
    schedules: WORLD_SCHEDULE_SEEDS,
    storyGuard: WORLD_STORY_GUARD,
  });

export const WORLD_SIMULATION_SEED_HASH_INPUT = canonicalizeWorldSimulationJson(
  WORLD_SIMULATION_SEED_PAYLOAD,
);

export const WORLD_SIMULATION_SEED_HASH =
  'sha256:b487eb5d0dc9d5af5b4fa91406bbcfa074db9bc7097c4eb6e011aeff7406e7ab';

export const WORLD_SIMULATION_SEED_STATE: WorldStateV1 =
  WorldStateV1Schema.parse({
    version: 1,
    worldId: WORLD_SIMULATION_SEED_METADATA.worldId,
    revision: WORLD_SIMULATION_SEED_METADATA.initialRevision,
    tick: WORLD_SIMULATION_SEED_METADATA.initialTick,
    seedVersion: WORLD_SIMULATION_SEED_METADATA.seedVersion,
    seedHash: WORLD_SIMULATION_SEED_HASH,
  });
