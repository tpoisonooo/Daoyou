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
import { BAISHUI_PROVISIONAL_PROFILE as NUMBERS } from './provisional.js';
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
    size: NUMBERS.populationPolicy.initialSize,
    capacity: NUMBERS.populationPolicy.capacity,
    revision: WORLD_SIMULATION_INITIAL_REVISION,
  });

export const BAISHUI_POPULATION_DYNAMICS: WorldPopulationDynamicsV1 =
  WorldPopulationDynamicsV1Schema.parse({
    version: 1,
    cohort: BAISHUI_TOWN_POPULATION_COHORT.cohort,
    baselineBirthEveryTicks: NUMBERS.populationPolicy.births.everyTicks,
    baselineDeathEveryTicks: NUMBERS.populationPolicy.deaths.everyTicks,
    migrationCheckEveryTicks:
      NUMBERS.populationPolicy.migrationPolicy.checkEveryTicks,
    migrationPolicy: NUMBERS.populationPolicy.migrationPolicy,
    zeroStockCrisisTicks: NUMBERS.populationPolicy.zeroStockCrisisTicks,
    crisisDepartures: NUMBERS.populationPolicy.crisisDepartures,
    crisisDeaths: NUMBERS.populationPolicy.crisisDeaths,
    changqiTerminalDeaths: NUMBERS.populationPolicy.deaths.amount,
    gathererRole: {
      roleId: 'role.baishui-town.gatherers',
      delta: NUMBERS.populationPolicy.gathererTerminalRoleDelta,
      countsTowardCohort: false,
    },
    gathererReplacement: {
      afterTicks: NUMBERS.populationPolicy.gathererReplacement.afterTicks,
      minimumPopulation:
        NUMBERS.populationPolicy.gathererReplacement.minimumPopulation,
      minimumTrustScore:
        NUMBERS.populationPolicy.gathererReplacement.minimumTrustScore,
      supplyPerTick: NUMBERS.populationPolicy.gathererReplacement.supplyPerTick,
    },
  });
