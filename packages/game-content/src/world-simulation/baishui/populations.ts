import {
  WorldPopulationCohortV1Schema,
  type WorldPopulationCohortV1,
} from '@daoyou/game-domain/world-simulation';
import {
  BAISHUI_COHORT_ID,
  BAISHUI_RESOURCE_IDS,
  WORLD_SIMULATION_INITIAL_REVISION,
  WORLD_SIMULATION_WORLD_ID,
} from './ids.js';
import { BAISHUI_PROVISIONAL_NUMBERS as NUMBERS } from './provisional.js';
import { WORLD_ACTOR_REFS, WORLD_LOCATION_REFS } from './refs.js';
import {
  WorldPopulationDynamicsV1Schema,
  type WorldPopulationDynamicsV1,
} from './schemas.js';

export const BAISHUI_TOWN_POPULATION_COHORT: WorldPopulationCohortV1 =
  WorldPopulationCohortV1Schema.parse({
    version: 1,
    worldId: WORLD_SIMULATION_WORLD_ID,
    cohort: {
      cohortId: BAISHUI_COHORT_ID,
      actor: WORLD_ACTOR_REFS.townPopulace,
      location: WORLD_LOCATION_REFS.baishuiTown,
    },
    resourceId: BAISHUI_RESOURCE_IDS.population,
    size: NUMBERS.population.initialSize,
    capacity: NUMBERS.population.capacity,
    revision: WORLD_SIMULATION_INITIAL_REVISION,
  });

export const BAISHUI_POPULATION_DYNAMICS: WorldPopulationDynamicsV1 =
  WorldPopulationDynamicsV1Schema.parse({
    version: 1,
    cohort: BAISHUI_TOWN_POPULATION_COHORT.cohort,
    baselineBirthEveryTicks: NUMBERS.population.baselineBirthEveryTicks,
    baselineDeathEveryTicks: NUMBERS.population.baselineDeathEveryTicks,
    migrationCheckEveryTicks: NUMBERS.population.migrationCheckEveryTicks,
    zeroStockCrisisTicks: NUMBERS.population.zeroStockCrisisTicks,
    crisisDepartures: NUMBERS.population.crisisDepartures,
    crisisDeaths: NUMBERS.population.crisisDeaths,
    changqiTerminalDeaths: '1',
    gathererRole: {
      roleId: 'role.baishui-town.gatherers',
      delta: -1,
      countsTowardCohort: false,
    },
    gathererReplacement: {
      afterTicks: NUMBERS.population.gathererReplacementAfterTicks,
      minimumPopulation:
        NUMBERS.population.gathererReplacementMinimumPopulation,
      supplyPerTick: NUMBERS.population.gathererSupplyPerTickAfterReplacement,
    },
  });
