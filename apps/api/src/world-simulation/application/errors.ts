import type { WorldSimulationRejection } from '@daoyou/game-rules/world-simulation';

/** The submitted proposal or program is not valid for the current world. */
export class WorldSimulationValidationError extends Error {
  constructor(
    readonly rejection: WorldSimulationRejection,
    message = `${rejection.code}: ${rejection.message}`,
  ) {
    super(message);
    this.name = 'WorldSimulationValidationError';
  }
}

/** An adjudicated program failed deterministically while applying. */
export class WorldSimulationExecutionError extends Error {
  constructor(
    readonly rejection: WorldSimulationRejection,
    message = `${rejection.code}: ${rejection.message}`,
  ) {
    super(message);
    this.name = 'WorldSimulationExecutionError';
  }
}
