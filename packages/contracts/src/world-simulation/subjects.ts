export const WORLD_SIMULATION_CONTRACT_VERSION = 1 as const;

export const WORLD_SIMULATION_STREAM = 'DAOYOU_WORLD_SIMULATION';
export const WORLD_SIMULATION_SUBJECT_PREFIX = 'daoyou.world-simulation';

export const WORLD_SIMULATION_APPLIED_FACT_SUBJECT = `${WORLD_SIMULATION_SUBJECT_PREFIX}.applied-fact.v1`;
export const WORLD_SIMULATION_WAKE_SUBJECT = `${WORLD_SIMULATION_SUBJECT_PREFIX}.wake.v1`;

export const WORLD_SIMULATION_DESTINATIONS = {
  appliedFact: WORLD_SIMULATION_APPLIED_FACT_SUBJECT,
  wake: WORLD_SIMULATION_WAKE_SUBJECT,
} as const;

export const WORLD_SIMULATION_PUBLISHED_KINDS = [
  'world.transition.applied-fact.published',
  'world.simulation.wake',
] as const;

export type WorldSimulationPublishedKind =
  (typeof WORLD_SIMULATION_PUBLISHED_KINDS)[number];

export interface WorldSimulationMessageDefinition {
  version: number;
  subject: string;
}

export const WORLD_SIMULATION_MESSAGE_DEFINITIONS = {
  'world.transition.applied-fact.published': {
    version: WORLD_SIMULATION_CONTRACT_VERSION,
    subject: WORLD_SIMULATION_APPLIED_FACT_SUBJECT,
  },
  'world.simulation.wake': {
    version: WORLD_SIMULATION_CONTRACT_VERSION,
    subject: WORLD_SIMULATION_WAKE_SUBJECT,
  },
} as const satisfies Record<
  WorldSimulationPublishedKind,
  WorldSimulationMessageDefinition
>;
