import { describe, expect, it } from 'vitest';

import {
  WorldAmountSchema,
  WorldMutationAmountSchema,
  compareWorldAmounts,
  formatWorldAmount,
  parseWorldAmount,
} from './amounts.js';

describe('world amounts', () => {
  it('keeps values beyond the JSON-safe integer range as canonical strings', () => {
    expect(WorldAmountSchema.parse('9007199254740993')).toBe(
      '9007199254740993',
    );
    expect(parseWorldAmount('9007199254740993')).toBe(9007199254740993n);
    expect(formatWorldAmount(9007199254740993n)).toBe('9007199254740993');
    expect(compareWorldAmounts('999', '1000')).toBe(-1);
    expect(compareWorldAmounts('1000', '1000')).toBe(0);
    expect(compareWorldAmounts('1001', '1000')).toBe(1);
    expect(formatWorldAmount(0n)).toBe('0');
  });

  it('rejects JSON numbers, leading zeros, signs and fractions', () => {
    for (const invalid of [
      '',
      '00',
      '01',
      '-1',
      '1.5',
      '1e3',
      ' 1',
      '1 ',
      '0x10',
      '1234567890123456789',
    ]) {
      expect(() => WorldAmountSchema.parse(invalid)).toThrow();
    }
    expect(() =>
      WorldAmountSchema.parse(Number.MAX_SAFE_INTEGER + 2),
    ).toThrow();
  });

  it('bounds mutation amounts independently of the stock representation', () => {
    expect(WorldMutationAmountSchema.parse('999999999999999')).toBe(
      '999999999999999',
    );
    expect(() => WorldMutationAmountSchema.parse('1000000000000000')).toThrow();
    expect(() => WorldMutationAmountSchema.parse('0')).toThrow();
  });

  it('rejects negative formatting and invalid parsing', () => {
    expect(() => formatWorldAmount(-1n)).toThrow();
    expect(() => parseWorldAmount('01')).toThrow();
  });
});
