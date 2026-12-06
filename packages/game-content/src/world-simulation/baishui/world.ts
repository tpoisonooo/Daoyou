import { WORLD_SIMULATION_TICKS_PER_DAY } from '@daoyou/game-domain/world-simulation';
import {
  WORLD_SIMULATION_INITIAL_REVISION,
  WORLD_SIMULATION_INITIAL_TICK,
  WORLD_SIMULATION_SEED_VERSION,
  WORLD_SIMULATION_WORLD_ID,
} from './ids.js';
import { WORLD_SIMULATION_SOURCE_REFS } from './refs.js';
import {
  WorldSimulationSeedMetadataV1Schema,
  type WorldSimulationSeedMetadataV1,
} from './schemas.js';

export const WORLD_SIMULATION_START_SEASON = 'spring' as const;

export const WORLD_SIMULATION_SEED_METADATA: WorldSimulationSeedMetadataV1 =
  WorldSimulationSeedMetadataV1Schema.parse({
    version: 1,
    worldId: WORLD_SIMULATION_WORLD_ID,
    seedVersion: WORLD_SIMULATION_SEED_VERSION,
    initialRevision: WORLD_SIMULATION_INITIAL_REVISION,
    initialTick: WORLD_SIMULATION_INITIAL_TICK,
    ticksPerWorldDay: WORLD_SIMULATION_TICKS_PER_DAY,
    startSeason: WORLD_SIMULATION_START_SEASON,
    sourceRefs: WORLD_SIMULATION_SOURCE_REFS,
    seedHashAlgorithm: 'sha256',
    canonicalization: 'world.simulation.canonical-json.v1',
  });
