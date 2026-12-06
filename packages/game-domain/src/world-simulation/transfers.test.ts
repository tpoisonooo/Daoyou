import { describe, expect, it } from 'vitest';

import { WorldStockTransferredFactSchema } from './facts.js';
import { WorldMutationProgramV1Schema } from './program.js';
import {
  WorldResourceLedgerAccountRefSchema,
  sameWorldResourceLedgerAccount,
  worldResourceLedgerAccountKey,
} from './resources.js';

const ferry = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-ferry',
} as const;
const town = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-town',
} as const;
const playerId = '2f0c4b7a-0d1e-4a6f-8b2c-9d3e5f607182';

const herb = 'herb.baishui';
const population = 'population.baishui-town';

const ferryHerb = {
  resourceId: herb,
  account: { kind: 'location', location: ferry },
} as const;
const townHerb = {
  resourceId: herb,
  account: { kind: 'location', location: town },
} as const;
const townPopulation = {
  resourceId: population,
  account: { kind: 'location', location: town },
} as const;
const playerHerb = {
  resourceId: herb,
  account: { kind: 'actor', actor: { kind: 'player', id: playerId } },
} as const;
const factionHerb = {
  resourceId: herb,
  account: { kind: 'actor', actor: { kind: 'faction', id: 'wanqiao' } },
} as const;
const escrowHerb = {
  resourceId: herb,
  account: { kind: 'escrow', escrowId: 'escrow.baishui-ferry' },
} as const;
const mintHerb = {
  resourceId: herb,
  account: { kind: 'mint' },
} as const;
const burnHerb = {
  resourceId: herb,
  account: { kind: 'burn' },
} as const;

function parseTransfer(
  from: unknown,
  to: unknown,
  overrides: Record<string, unknown> = {},
) {
  return WorldMutationProgramV1Schema.parse({
    version: 1,
    kind: 'world.mutation.program',
    ops: [
      {
        op: 'stock.transfer',
        from,
        to,
        amount: '5',
        reason: 'harvest',
        ...overrides,
      },
    ],
  });
}

function parseTransferFact(
  from: unknown,
  to: unknown,
  overrides: Record<string, unknown> = {},
) {
  return WorldStockTransferredFactSchema.parse({
    kind: 'stock.transferred',
    from,
    to,
    amount: '5',
    reason: 'harvest',
    ...overrides,
  });
}

describe('resource-scoped stock transfer endpoints', () => {
  it('represents a location-to-actor harvest explicitly', () => {
    const program = parseTransfer(ferryHerb, playerHerb);
    const op = program.ops[0];
    expect(op.op).toBe('stock.transfer');
    if (op.op !== 'stock.transfer') throw new Error('unreachable');
    expect(op.from).toEqual(ferryHerb);
    expect(op.to).toEqual(playerHerb);

    const fact = parseTransferFact(ferryHerb, playerHerb);
    expect(fact.from).toEqual(ferryHerb);
    expect(fact.to).toEqual(playerHerb);
  });

  it('represents actor and faction transfers in both directions', () => {
    for (const [from, to] of [
      [playerHerb, factionHerb],
      [factionHerb, playerHerb],
      [factionHerb, escrowHerb],
      [escrowHerb, factionHerb],
    ]) {
      const program = parseTransfer(from, to, { reason: 'transport' });
      const op = program.ops[0];
      if (op.op !== 'stock.transfer') throw new Error('unreachable');
      expect(op.from).toEqual(from);
      expect(op.to).toEqual(to);
      expect(parseTransferFact(from, to, { reason: 'transport' }).to).toEqual(
        to,
      );
    }
  });

  it('represents actor-to-burn and location-to-burn upkeep', () => {
    for (const from of [playerHerb, factionHerb, ferryHerb]) {
      const program = parseTransfer(from, burnHerb, { reason: 'upkeep' });
      const op = program.ops[0];
      if (op.op !== 'stock.transfer') throw new Error('unreachable');
      expect(op.from).toEqual(from);
      expect(op.to).toEqual(burnHerb);
      expect(
        parseTransferFact(from, burnHerb, { reason: 'upkeep' }).to,
      ).toEqual(burnHerb);
    }
  });

  it('represents an explicit mint source and a location destination', () => {
    const program = parseTransfer(mintHerb, townHerb, { reason: 'other' });
    const op = program.ops[0];
    if (op.op !== 'stock.transfer') throw new Error('unreachable');
    expect(op.from).toEqual(mintHerb);
    expect(op.to).toEqual(townHerb);
  });

  it('keys endpoints by resource and closed ledger account identity', () => {
    expect(WorldResourceLedgerAccountRefSchema.parse(ferryHerb)).toEqual(
      ferryHerb,
    );
    expect(sameWorldResourceLedgerAccount(ferryHerb, { ...ferryHerb })).toBe(
      true,
    );
    expect(worldResourceLedgerAccountKey(ferryHerb)).toBe(
      'herb.baishui#location:area/TN_YUE_01/baishui-ferry',
    );
    expect(worldResourceLedgerAccountKey(ferryHerb)).not.toBe(
      worldResourceLedgerAccountKey(townHerb),
    );
    expect(worldResourceLedgerAccountKey(ferryHerb)).not.toBe(
      worldResourceLedgerAccountKey(playerHerb),
    );
    expect(worldResourceLedgerAccountKey(townHerb)).not.toBe(
      worldResourceLedgerAccountKey(townPopulation),
    );
    expect(worldResourceLedgerAccountKey(burnHerb)).toBe('herb.baishui#burn');
  });

  it('rejects transfers outside the bounded mutation amount', () => {
    for (const amount of ['0', '1000000000000000']) {
      expect(() => parseTransfer(ferryHerb, playerHerb, { amount })).toThrow();
      expect(() =>
        parseTransferFact(ferryHerb, playerHerb, { amount }),
      ).toThrow();
    }
  });

  it('rejects ambiguous, exotic or non-conserving endpoint pairs in both schemas', () => {
    const invalidPairs: Array<readonly [unknown, unknown]> = [
      [ferryHerb, townPopulation],
      [ferryHerb, ferryHerb],
      [playerHerb, playerHerb],
      [burnHerb, townHerb],
      [ferryHerb, mintHerb],
      [mintHerb, burnHerb],
      [ferryHerb, { resourceId: herb, account: { kind: 'vault' } }],
      [
        ferryHerb,
        {
          resourceId: herb,
          account: { kind: 'location', location: town, extra: true },
        },
      ],
    ];
    for (const [from, to] of invalidPairs) {
      expect(() => parseTransfer(from, to)).toThrow();
      expect(() => parseTransferFact(from, to)).toThrow();
    }
  });
});
