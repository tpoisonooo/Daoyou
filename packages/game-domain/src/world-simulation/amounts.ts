import { z } from 'zod';

/**
 * Quantities are canonical decimal strings because PostgreSQL bigint values and
 * world totals exceed the JSON-safe integer range. Arithmetic stays outside
 * Zod so parsing never rounds.
 */
export const WORLD_AMOUNT_MAX_DIGITS = 18;
export const WORLD_MUTATION_MAX_AMOUNT_DIGITS = 15;
export const WORLD_MUTATION_MAX_AMOUNT = '999999999999999';

const WORLD_AMOUNT_PATTERN = /^(?:0|[1-9][0-9]{0,17})$/;
const WORLD_POSITIVE_AMOUNT_PATTERN = /^[1-9][0-9]{0,17}$/;

export const WorldAmountSchema = z
  .string()
  .regex(
    WORLD_AMOUNT_PATTERN,
    'Expected a canonical non-negative decimal integer string',
  );

export const WorldPositiveAmountSchema = z
  .string()
  .regex(
    WORLD_POSITIVE_AMOUNT_PATTERN,
    'Expected a canonical positive decimal integer string',
  );

export const WorldMutationAmountSchema = WorldPositiveAmountSchema.refine(
  (value) => value.length <= WORLD_MUTATION_MAX_AMOUNT_DIGITS,
  `Mutation amounts must not exceed ${WORLD_MUTATION_MAX_AMOUNT}`,
);

export const WorldMutationDeltaSchema = WorldAmountSchema.refine(
  (value) => value.length <= WORLD_MUTATION_MAX_AMOUNT_DIGITS,
  `Mutation deltas must not exceed ${WORLD_MUTATION_MAX_AMOUNT}`,
);

export type WorldAmount = z.infer<typeof WorldAmountSchema>;
export type WorldMutationAmount = z.infer<typeof WorldMutationAmountSchema>;

export function isWorldAmount(value: unknown): value is WorldAmount {
  return typeof value === 'string' && WORLD_AMOUNT_PATTERN.test(value);
}

export function parseWorldAmount(value: string): bigint {
  if (!isWorldAmount(value)) {
    throw new Error(`Invalid world amount: ${JSON.stringify(value)}`);
  }
  return BigInt(value);
}

export function formatWorldAmount(value: bigint): WorldAmount {
  if (value < 0n) {
    throw new Error('World amounts cannot be negative');
  }
  const text = value.toString();
  if (text.length > WORLD_AMOUNT_MAX_DIGITS) {
    throw new Error('World amount exceeds the supported digit limit');
  }
  return text;
}

export function compareWorldAmounts(left: string, right: string): number {
  const leftValue = parseWorldAmount(left);
  const rightValue = parseWorldAmount(right);
  if (leftValue === rightValue) return 0;
  return leftValue < rightValue ? -1 : 1;
}
