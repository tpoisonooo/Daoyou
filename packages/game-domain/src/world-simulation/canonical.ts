import type { WorldMutationProgramV1 } from './program.js';
import { WorldMutationProgramV1Schema } from './program.js';

const MAX_WORLD_CANONICAL_DEPTH = 32;

function compareCodeUnits(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function stringifyWorldSimulationValue(value: unknown, depth: number): string {
  if (depth > MAX_WORLD_CANONICAL_DEPTH) {
    throw new Error('World simulation JSON exceeds the canonical depth limit');
  }
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isSafeInteger(value)) {
        throw new Error('World simulation JSON numbers must be safe integers');
      }
      return value === 0 ? '0' : String(value);
    case 'object':
      break;
    default:
      throw new Error(
        `Unsupported world simulation JSON value type: ${typeof value}`,
      );
  }
  if (Array.isArray(value)) {
    const items: string[] = [];
    for (let index = 0; index < value.length; index += 1) {
      if (!(index in value)) {
        throw new Error('Sparse arrays are not valid world simulation JSON');
      }
      items.push(stringifyWorldSimulationValue(value[index], depth + 1));
    }
    return `[${items.join(',')}]`;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new Error('Only plain objects are valid world simulation JSON');
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    throw new Error('Symbol keys are not valid world simulation JSON');
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort(compareCodeUnits);
  return `{${keys
    .map(
      (key) =>
        `${JSON.stringify(key)}:${stringifyWorldSimulationValue(
          record[key],
          depth + 1,
        )}`,
    )
    .join(',')}}`;
}

/**
 * Deterministic JSON representation for hash inputs. Cryptography stays
 * outside this package; callers hash the returned string with a stable
 * algorithm and store the prefixed digest.
 */
export function canonicalizeWorldSimulationJson(value: unknown): string {
  return stringifyWorldSimulationValue(value, 0);
}

export function worldMutationProgramHashInput(input: unknown): string {
  return canonicalizeWorldSimulationJson(
    WorldMutationProgramV1Schema.parse(input),
  );
}

export function worldMutationProgramsEqual(
  left: WorldMutationProgramV1,
  right: WorldMutationProgramV1,
): boolean {
  return (
    worldMutationProgramHashInput(left) === worldMutationProgramHashInput(right)
  );
}
