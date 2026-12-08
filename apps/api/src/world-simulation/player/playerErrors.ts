import type { WorldPlayerErrorCode } from '@daoyou/contracts/world-simulation';

/** A bounded, player-facing world-simulation failure with a stable code. */
export class WorldPlayerError extends Error {
  constructor(
    readonly code: WorldPlayerErrorCode,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'WorldPlayerError';
  }
}
