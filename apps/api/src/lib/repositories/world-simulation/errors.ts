export class WorldSimulationNotFoundError extends Error {
  constructor(
    readonly entity: string,
    readonly key: string,
  ) {
    super(`${entity} not found: ${key}`);
    this.name = 'WorldSimulationNotFoundError';
  }
}

export class WorldSimulationConflictError extends Error {
  constructor(
    readonly entity: string,
    readonly key: string,
    readonly detail: string,
  ) {
    super(`${entity} conflict: ${key} (${detail})`);
    this.name = 'WorldSimulationConflictError';
  }
}

/** Stored rows cannot be assembled into an unambiguous world state. */
export class WorldSimulationIntegrityError extends Error {
  constructor(
    readonly entity: string,
    readonly key: string,
    readonly detail: string,
  ) {
    super(`${entity} integrity error: ${key} (${detail})`);
    this.name = 'WorldSimulationIntegrityError';
  }
}

export function isWorldSimulationUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23505'
  );
}
