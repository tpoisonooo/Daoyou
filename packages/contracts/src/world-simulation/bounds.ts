/**
 * Wire-level bounds for world simulation contracts. PostgreSQL remains the
 * authority for complete programs, verdicts and application receipts; NATS
 * publications carry bounded identity and compact reference data only.
 */
export const WORLD_SIMULATION_MAX_PROGRAM_WIRE_BYTES = 256 * 1024;
export const WORLD_SIMULATION_MAX_PUBLISHED_PAYLOAD_BYTES = 24 * 1024;
export const WORLD_SIMULATION_MAX_WAKE_PAYLOAD_BYTES = 4 * 1024;

export const WORLD_SIMULATION_MAX_APPLIED_FACTS = 256;
export const WORLD_SIMULATION_MAX_LEDGER_ENTRIES = 256;
export const WORLD_SIMULATION_MAX_COMPACT_FACT_REFS = 64;
export const WORLD_APPLIED_FACT_REF_MAX_LENGTH = 192;
export const WORLD_APPLIED_FACT_REF_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9._:/>#-]{0,191}$/;

export const WORLD_SIMULATION_MAX_SNAPSHOT_STOCKS = 256;
export const WORLD_SIMULATION_MAX_SNAPSHOT_POPULATIONS = 64;
export const WORLD_SIMULATION_MAX_SNAPSHOT_CACHES = 256;
export const WORLD_SIMULATION_MAX_SNAPSHOT_NPCS = 256;

export function worldSimulationPayloadByteLength(value: unknown): number {
  const json = JSON.stringify(value);
  if (json === undefined) {
    throw new Error('World simulation payload is not JSON serializable');
  }
  return new TextEncoder().encode(json).byteLength;
}

export function assertWorldSimulationPayloadSize(
  value: unknown,
  maxBytes: number,
  label: string,
): void {
  if (worldSimulationPayloadByteLength(value) > maxBytes) {
    throw new Error(`${label} exceeds the ${maxBytes} byte limit`);
  }
}
