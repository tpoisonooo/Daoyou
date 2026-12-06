import { describe, expect, it } from 'vitest';

import {
  canonicalizeWorldSimulationJson,
  worldMutationProgramHashInput,
  worldMutationProgramsEqual,
} from './canonical.js';
import type { WorldMutationProgramV1 } from './program.js';

const programA = {
  version: 1,
  kind: 'world.mutation.program',
  ops: [
    { op: 'assert.worldRevision', expectedRevision: 3 },
    {
      op: 'stock.grow',
      stock: {
        location: {
          kind: 'area',
          areaId: 'TN_YUE_01',
          placeId: 'baishui-ferry',
        },
        resourceId: 'herb.baishui',
      },
      growthRuleId: 'growth.baishui-reed',
      amount: '999999999999999',
    },
    {
      op: 'cache.create',
      cacheId: 'cache.reed-boat',
      location: {
        kind: 'area',
        areaId: 'TN_YUE_01',
        placeId: 'baishui-ferry',
      },
      sourceActor: { kind: 'npc', id: 'sim-npc.baishui' },
      items: [{ itemId: 'item.herb.baishui', quantity: '3' }],
    },
  ],
} satisfies WorldMutationProgramV1;

const programB = {
  kind: 'world.mutation.program',
  ops: [
    { expectedRevision: 3, op: 'assert.worldRevision' },
    {
      growthRuleId: 'growth.baishui-reed',
      amount: '999999999999999',
      stock: {
        resourceId: 'herb.baishui',
        location: {
          placeId: 'baishui-ferry',
          areaId: 'TN_YUE_01',
          kind: 'area',
        },
      },
      op: 'stock.grow',
    },
    {
      items: [{ quantity: '3', itemId: 'item.herb.baishui' }],
      sourceActor: { id: 'sim-npc.baishui', kind: 'npc' },
      location: {
        areaId: 'TN_YUE_01',
        kind: 'area',
        placeId: 'baishui-ferry',
      },
      cacheId: 'cache.reed-boat',
      op: 'cache.create',
    },
  ],
  version: 1,
} satisfies WorldMutationProgramV1;

describe('canonical world simulation JSON', () => {
  it('sorts object keys so property insertion order cannot change the hash input', () => {
    expect(worldMutationProgramHashInput(programA)).toBe(
      worldMutationProgramHashInput(programB),
    );
    expect(worldMutationProgramsEqual(programA, programB)).toBe(true);
    expect(canonicalizeWorldSimulationJson({ b: 1, a: [2, 3] })).toBe(
      '{"a":[2,3],"b":1}',
    );
    expect(canonicalizeWorldSimulationJson({ a: 1, Z: 2 })).toBe(
      '{"Z":2,"a":1}',
    );
  });

  it('preserves operation and array order and amount strings', () => {
    const reordered = {
      ...programA,
      ops: [programA.ops[1], programA.ops[0], programA.ops[2]],
    };
    expect(worldMutationProgramHashInput(reordered)).not.toBe(
      worldMutationProgramHashInput(programA),
    );
    expect(worldMutationProgramHashInput(programA)).toContain(
      '"amount":"999999999999999"',
    );
    expect(worldMutationProgramsEqual(programA, reordered)).toBe(false);
  });

  it('rejects unknown program fields instead of hashing them', () => {
    expect(() =>
      worldMutationProgramHashInput({ ...programA, extra: true }),
    ).toThrow();
    expect(() =>
      worldMutationProgramHashInput({
        ...programA,
        ops: [{ ...programA.ops[0], sourceCode: 'return true' }],
      }),
    ).toThrow();
  });

  it('rejects values that have no canonical JSON representation', () => {
    const sparse = [1];
    sparse.length = 3;
    const symbolKeyed = { [Symbol('hidden')]: 1 };
    for (const invalid of [
      1n,
      undefined,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      new Date('2026-12-06T00:00:00.000Z'),
      () => 1,
      sparse,
      symbolKeyed,
      Object.create({ inherited: true }),
    ]) {
      expect(() => canonicalizeWorldSimulationJson(invalid)).toThrow();
    }
    expect(canonicalizeWorldSimulationJson(-0)).toBe('0');
    expect(canonicalizeWorldSimulationJson(null)).toBe('null');
  });
});
