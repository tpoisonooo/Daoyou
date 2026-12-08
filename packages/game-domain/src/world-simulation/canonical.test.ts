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

const moveProgramA = {
  version: 1,
  kind: 'world.mutation.program',
  ops: [
    {
      op: 'npc.move',
      npc: { kind: 'npc', id: 'ahe' },
      expectedRevision: 7,
      fromLocation: {
        kind: 'area',
        areaId: 'TN_YUE_01',
        placeId: 'foothill-pavilion',
      },
      toLocation: { kind: 'node', nodeId: 'node.baishui-ferry' },
      reason: 'morning-ferry-route',
      evidenceRefs: [
        { source: 'content', refId: 'schedule.ahe.morning-ferry' },
      ],
    },
  ],
} satisfies WorldMutationProgramV1;

const moveProgramB = {
  kind: 'world.mutation.program',
  ops: [
    {
      toLocation: { nodeId: 'node.baishui-ferry', kind: 'node' },
      reason: 'morning-ferry-route',
      op: 'npc.move',
      npc: { id: 'ahe', kind: 'npc' },
      fromLocation: {
        placeId: 'foothill-pavilion',
        kind: 'area',
        areaId: 'TN_YUE_01',
      },
      expectedRevision: 7,
      evidenceRefs: [
        { refId: 'schedule.ahe.morning-ferry', source: 'content' },
      ],
    },
  ],
  version: 1,
} satisfies WorldMutationProgramV1;

const activityProgramA = {
  version: 1,
  kind: 'world.mutation.program',
  ops: [
    {
      op: 'activity.observe',
      activityId: 'activity.baishui-town.dawn-ferry',
      location: {
        kind: 'area',
        areaId: 'TN_YUE_01',
        placeId: 'baishui-ferry',
      },
      category: 'ferry',
      summary: '镇渡天亮开船。',
      evidenceRefs: [{ source: 'content', refId: 'town-ferry' }],
    },
  ],
} satisfies WorldMutationProgramV1;

const activityProgramB = {
  ops: [
    {
      evidenceRefs: [{ refId: 'town-ferry', source: 'content' }],
      summary: '镇渡天亮开船。',
      category: 'ferry',
      location: { placeId: 'baishui-ferry', areaId: 'TN_YUE_01', kind: 'area' },
      activityId: 'activity.baishui-town.dawn-ferry',
      op: 'activity.observe',
    },
  ],
  kind: 'world.mutation.program',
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

  it('canonicalizes NPC movement without changing existing program hashes', () => {
    const expected =
      '{"kind":"world.mutation.program","ops":[{"evidenceRefs":[{"refId":"schedule.ahe.morning-ferry","source":"content"}],"expectedRevision":7,"fromLocation":{"areaId":"TN_YUE_01","kind":"area","placeId":"foothill-pavilion"},"npc":{"id":"ahe","kind":"npc"},"op":"npc.move","reason":"morning-ferry-route","toLocation":{"kind":"node","nodeId":"node.baishui-ferry"}}],"version":1}';
    expect(worldMutationProgramHashInput(moveProgramA)).toBe(expected);
    expect(worldMutationProgramHashInput(moveProgramB)).toBe(expected);
    expect(worldMutationProgramsEqual(moveProgramA, moveProgramB)).toBe(true);
    expect(
      worldMutationProgramHashInput({
        version: 1,
        kind: 'world.mutation.program',
        ops: [{ op: 'assert.worldRevision', expectedRevision: 3 }],
      }),
    ).toBe(
      '{"kind":"world.mutation.program","ops":[{"expectedRevision":3,"op":"assert.worldRevision"}],"version":1}',
    );
    const reversed = {
      ...moveProgramA,
      ops: [
        {
          ...moveProgramA.ops[0],
          fromLocation: moveProgramA.ops[0].toLocation,
          toLocation: moveProgramA.ops[0].fromLocation,
        },
      ],
    };
    expect(worldMutationProgramHashInput(reversed)).not.toBe(expected);
    expect(() =>
      worldMutationProgramHashInput({
        ...moveProgramA,
        ops: [
          {
            ...moveProgramA.ops[0],
            toLocation: moveProgramA.ops[0].fromLocation,
          },
        ],
      }),
    ).toThrow();
  });

  it('canonicalizes a world activity observation by stable key order', () => {
    const expected =
      '{"kind":"world.mutation.program","ops":[{"activityId":"activity.baishui-town.dawn-ferry","category":"ferry","evidenceRefs":[{"refId":"town-ferry","source":"content"}],"location":{"areaId":"TN_YUE_01","kind":"area","placeId":"baishui-ferry"},"op":"activity.observe","summary":"镇渡天亮开船。"}],"version":1}';
    expect(worldMutationProgramHashInput(activityProgramA)).toBe(expected);
    expect(worldMutationProgramHashInput(activityProgramB)).toBe(expected);
    expect(worldMutationProgramsEqual(activityProgramA, activityProgramB)).toBe(
      true,
    );
    expect(
      worldMutationProgramsEqual(activityProgramA, {
        ...activityProgramA,
        ops: [{ ...activityProgramA.ops[0], category: 'patrol' }],
      }),
    ).toBe(false);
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
