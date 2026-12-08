import { describe, expect, it } from 'vitest';

import { WorldLocationStockV1Schema } from '@daoyou/game-domain/world-simulation';

import { WorldGrowthRuleV1Schema } from './catalog.js';
import {
  resolveWorldStockGrowthMode,
  settleWorldStockGrowth,
  settleWorldStockGrowthWithModes,
  worldStockGrowthMode,
  type WorldStockGrowthModePolicyV1,
} from './growth.js';
import {
  HERB,
  actors,
  ferry,
  foothill,
  herbResource,
  makeProgram,
  makeState,
  parseState,
  runTransition,
  sandResource,
} from './test-helpers.js';

function foothillHerbStock() {
  const state = parseState(makeState());
  const stock = state.stocks.find(
    (entry) =>
      entry.stock.resourceId === HERB &&
      entry.stock.location.kind === 'area' &&
      entry.stock.location.placeId === 'foothill-pavilion',
  );
  if (!stock) throw new Error('Fixture stock missing');
  return stock;
}

const springRule = WorldGrowthRuleV1Schema.parse({
  version: 1,
  growthRuleId: 'growth.baijie-root.spring.foothill',
  resourceId: HERB,
  location: foothill,
  amountPerWorldDay: '2',
  maxAmountPerApplication: '30',
});

describe('deterministic stock growth settlement', () => {
  it('does not change a stock before a whole world day elapses', () => {
    const stock = foothillHerbStock();
    const result = settleWorldStockGrowth({
      stock,
      resource: herbResource,
      growthRule: springRule,
      currentTick: 95,
      ticksPerWorldDay: 10,
    });
    if (!result.ok) throw new Error(result.rejection.message);
    expect(result.settlement.daysElapsed).toBe(0);
    expect(result.settlement.grown).toBe('0');
    expect(result.settlement.stock).toBe(stock);
    expect(result.settlement.settled).toBe(false);
  });

  it('defaults to the shared one-tick world day', () => {
    const stock = foothillHerbStock();
    const result = settleWorldStockGrowth({
      stock,
      resource: herbResource,
      growthRule: springRule,
      currentTick: 91,
    });
    if (!result.ok) throw new Error(result.rejection.message);
    expect(result.settlement.daysElapsed).toBe(1);
    expect(result.settlement.grown).toBe('2');
    expect(result.settlement.stock.lastSettledTick).toBe(91);
  });

  it('does not settle an already advanced day again', () => {
    const stock = foothillHerbStock();
    const first = settleWorldStockGrowth({
      stock,
      resource: herbResource,
      growthRule: springRule,
      currentTick: 91,
    });
    if (!first.ok || !first.settlement.settled) {
      throw new Error('Expected the first settlement to advance the clock');
    }
    const replay = settleWorldStockGrowth({
      stock: first.settlement.stock,
      resource: herbResource,
      growthRule: springRule,
      currentTick: 91,
    });
    if (!replay.ok) throw new Error(replay.rejection.message);
    expect(replay.settlement.daysElapsed).toBe(0);
    expect(replay.settlement.settled).toBe(false);
    expect(replay.settlement.grown).toBe('0');
  });

  it('settles whole elapsed days and advances the settlement cursor', () => {
    const stock = foothillHerbStock();
    const result = settleWorldStockGrowth({
      stock,
      resource: herbResource,
      growthRule: springRule,
      currentTick: 130,
      ticksPerWorldDay: 10,
    });
    if (!result.ok) throw new Error(result.rejection.message);
    expect(result.settlement.daysElapsed).toBe(4);
    expect(result.settlement.grown).toBe('8');
    expect(result.settlement.stock.amount).toBe('26');
    expect(result.settlement.stock.lastSettledTick).toBe(130);
    expect(result.settlement.stock.revision).toBe(stock.revision + 1);
    expect(result.settlement.atCapacity).toBe(false);
    expect(result.settlement.settled).toBe(true);
  });

  it('caps growth at capacity and reports the actual grown amount', () => {
    const stock = {
      ...foothillHerbStock(),
      amount: '38',
      capacity: '40',
    };
    const result = settleWorldStockGrowth({
      stock,
      resource: herbResource,
      growthRule: springRule,
      currentTick: 200,
      ticksPerWorldDay: 10,
    });
    if (!result.ok) throw new Error(result.rejection.message);
    expect(result.settlement.daysElapsed).toBe(11);
    expect(result.settlement.grown).toBe('2');
    expect(result.settlement.stock.amount).toBe('40');
    expect(result.settlement.atCapacity).toBe(true);
  });

  it('advances time through a dormant rule without growing', () => {
    const stock = foothillHerbStock();
    const dormant = WorldGrowthRuleV1Schema.parse({
      ...springRule,
      growthRuleId: 'growth.baijie-root.dormant.foothill',
      amountPerWorldDay: '0',
    });
    const result = settleWorldStockGrowth({
      stock,
      resource: herbResource,
      growthRule: dormant,
      currentTick: 120,
      ticksPerWorldDay: 10,
    });
    if (!result.ok) throw new Error(result.rejection.message);
    expect(result.settlement.daysElapsed).toBe(3);
    expect(result.settlement.grown).toBe('0');
    expect(result.settlement.stock.amount).toBe(stock.amount);
    expect(result.settlement.stock.lastSettledTick).toBe(120);
    expect(result.settlement.stock.revision).toBe(stock.revision + 1);
  });

  it('keeps the remainder of a partial day for the next settlement', () => {
    const stock = foothillHerbStock();
    const result = settleWorldStockGrowth({
      stock,
      resource: herbResource,
      growthRule: springRule,
      currentTick: 125,
      ticksPerWorldDay: 10,
    });
    if (!result.ok) throw new Error(result.rejection.message);
    expect(result.settlement.daysElapsed).toBe(3);
    expect(result.settlement.stock.lastSettledTick).toBe(120);
    expect(result.settlement.grown).toBe('6');
  });

  it('rejects clock regression and invalid world-day lengths', () => {
    const stock = foothillHerbStock();
    for (const ticksPerWorldDay of [0, -1, 1.5, Number.NaN]) {
      const result = settleWorldStockGrowth({
        stock,
        resource: herbResource,
        growthRule: springRule,
        currentTick: 110,
        ticksPerWorldDay,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.rejection.code).toBe('invalid_world_day_length');
      }
    }
    const regression = settleWorldStockGrowth({
      stock,
      resource: herbResource,
      growthRule: springRule,
      currentTick: 89,
      ticksPerWorldDay: 10,
    });
    expect(regression.ok).toBe(false);
    if (!regression.ok) {
      expect(regression.rejection.code).toBe('tick_regression');
    }
  });

  it('rejects a rule for another location or resource', () => {
    const stock = foothillHerbStock();
    const ferryRule = WorldGrowthRuleV1Schema.parse({
      ...springRule,
      growthRuleId: 'growth.baijie-root.spring.ferry',
      location: ferry,
      amountPerWorldDay: '10',
      maxAmountPerApplication: '60',
    });
    const result = settleWorldStockGrowth({
      stock,
      resource: herbResource,
      growthRule: ferryRule,
      currentTick: 110,
      ticksPerWorldDay: 10,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.rejection.code).toBe('growth_rule_mismatch');
    }
  });

  it('rejects non-growing resources', () => {
    const stock = WorldLocationStockV1Schema.parse({
      version: 1,
      worldId: 'world.baishui',
      stock: { location: foothill, resourceId: 'material.river-sand' },
      amount: '10',
      capacity: '100',
      revision: 1,
      lastSettledTick: 90,
    });
    const sandRule = WorldGrowthRuleV1Schema.parse({
      ...springRule,
      resourceId: 'material.river-sand',
    });
    const result = settleWorldStockGrowth({
      stock,
      resource: sandResource,
      growthRule: sandRule,
      currentTick: 110,
      ticksPerWorldDay: 10,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.rejection.code).toBe('resource_not_growth_capable');
    }
  });

  it('is deterministic for identical inputs', () => {
    const stock = foothillHerbStock();
    const input = {
      stock,
      resource: herbResource,
      growthRule: springRule,
      currentTick: 123,
      ticksPerWorldDay: 10,
    } as const;
    expect(settleWorldStockGrowth(input)).toEqual(
      settleWorldStockGrowth(input),
    );
  });
});

const foothillModePolicy: WorldStockGrowthModePolicyV1 = {
  thresholdPercentOfCapacity: 20,
  recoveringDurationDays: 3,
  recoveringMultiplierNumerator: 1,
  recoveringMultiplierDenominator: 2,
  dormantDurationDays: 5,
};

function settleWithModes(
  stock: ReturnType<typeof foothillHerbStock>,
  currentTick: number,
) {
  return settleWorldStockGrowthWithModes({
    stock,
    resource: herbResource,
    seasonalRule: springRule,
    policy: foothillModePolicy,
    currentTick,
  });
}

describe('recovering and dormant growth settlement', () => {
  it('classifies stocks at the capacity threshold boundaries', () => {
    const classify = (amount: string, capacity: string) =>
      worldStockGrowthMode({
        amount,
        capacity,
        thresholdPercentOfCapacity: 20,
      });
    expect(classify('0', '40')).toBe('dormant');
    expect(classify('7', '40')).toBe('recovering');
    expect(classify('8', '40')).toBe('normal');
    expect(classify('29', '150')).toBe('recovering');
    expect(classify('30', '150')).toBe('normal');
  });

  it('authorizes half seasonal growth for the recovering window', () => {
    const resolution = resolveWorldStockGrowthMode({
      amount: '6',
      capacity: '40',
      daysElapsed: 4,
      seasonalAmountPerWorldDay: '2',
      policy: foothillModePolicy,
    });
    expect(resolution).toEqual({
      mode: 'recovering',
      daysElapsed: 4,
      reducedDays: 3,
      authority: '5',
    });
  });

  it('authorizes no growth during the dormant window and resumes afterwards', () => {
    const policy = foothillModePolicy;
    expect(
      resolveWorldStockGrowthMode({
        amount: '0',
        capacity: '40',
        daysElapsed: 5,
        seasonalAmountPerWorldDay: '2',
        policy,
      }),
    ).toMatchObject({ mode: 'dormant', reducedDays: 5, authority: '0' });
    expect(
      resolveWorldStockGrowthMode({
        amount: '0',
        capacity: '40',
        daysElapsed: 10,
        seasonalAmountPerWorldDay: '2',
        policy,
      }),
    ).toMatchObject({ mode: 'dormant', reducedDays: 5, authority: '10' });
  });

  it('returns a recovering stock to normal growth across the threshold', () => {
    const first = settleWithModes({ ...foothillHerbStock(), amount: '6' }, 91);
    if (!first.ok) throw new Error(first.rejection.message);
    expect(first.settlement).toMatchObject({
      mode: 'recovering',
      daysElapsed: 1,
      grown: '1',
      settled: true,
    });
    expect(first.settlement.stock.amount).toBe('7');

    const second = settleWithModes(first.settlement.stock, 92);
    if (!second.ok) throw new Error(second.rejection.message);
    expect(second.settlement.mode).toBe('recovering');
    expect(second.settlement.stock.amount).toBe('8');

    const third = settleWithModes(second.settlement.stock, 93);
    if (!third.ok) throw new Error(third.rejection.message);
    expect(third.settlement.mode).toBe('normal');
    expect(third.settlement.grown).toBe('2');
    expect(third.settlement.stock.amount).toBe('10');
  });

  it('keeps a dormant stock inside its window and regrows afterwards', () => {
    const dormant = { ...foothillHerbStock(), amount: '0' };

    const within = settleWithModes(dormant, 94);
    if (!within.ok) throw new Error(within.rejection.message);
    expect(within.settlement).toMatchObject({
      mode: 'dormant',
      daysElapsed: 4,
      grown: '0',
      settled: false,
    });
    expect(within.settlement.stock).toBe(dormant);

    const boundary = settleWithModes(dormant, 95);
    if (!boundary.ok) throw new Error(boundary.rejection.message);
    expect(boundary.settlement).toMatchObject({
      mode: 'dormant',
      daysElapsed: 5,
      grown: '0',
      settled: false,
    });

    const regrown = settleWithModes(dormant, 96);
    if (!regrown.ok) throw new Error(regrown.rejection.message);
    expect(regrown.settlement).toMatchObject({
      mode: 'dormant',
      daysElapsed: 6,
      grown: '2',
      settled: true,
    });
    expect(regrown.settlement.stock.amount).toBe('2');
    expect(regrown.settlement.stock.lastSettledTick).toBe(96);

    const recovering = settleWithModes(regrown.settlement.stock, 97);
    if (!recovering.ok) throw new Error(recovering.rejection.message);
    expect(recovering.settlement.mode).toBe('recovering');
    expect(recovering.settlement.grown).toBe('1');
    expect(recovering.settlement.stock.amount).toBe('3');
  });

  it('settles a multi-day recovering catch-up through the whole window', () => {
    const result = settleWithModes(
      { ...foothillHerbStock(), amount: '6' },
      100,
    );
    if (!result.ok) throw new Error(result.rejection.message);
    expect(result.settlement).toMatchObject({
      mode: 'recovering',
      daysElapsed: 10,
      grown: '17',
      settled: true,
    });
    expect(result.settlement.stock.amount).toBe('23');
    expect(result.settlement.stock.lastSettledTick).toBe(100);
    expect(result.settlement.stock.revision).toBe(
      foothillHerbStock().revision + 1,
    );
  });

  it('caps mode-aware growth at the remaining capacity', () => {
    const result = settleWithModes(
      { ...foothillHerbStock(), amount: '37' },
      100,
    );
    if (!result.ok) throw new Error(result.rejection.message);
    expect(result.settlement).toMatchObject({
      mode: 'normal',
      daysElapsed: 10,
      grown: '3',
      atCapacity: true,
    });
    expect(result.settlement.stock.amount).toBe('40');
  });

  it('does not settle a mode-aware stock twice at the same tick', () => {
    const first = settleWithModes(foothillHerbStock(), 91);
    if (!first.ok) throw new Error(first.rejection.message);
    const replay = settleWithModes(first.settlement.stock, 91);
    if (!replay.ok) throw new Error(replay.rejection.message);
    expect(replay.settlement).toMatchObject({
      daysElapsed: 0,
      grown: '0',
      settled: false,
    });
  });

  it('rejects clock regression with the mode policy', () => {
    const result = settleWithModes(foothillHerbStock(), 89);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.rejection.code).toBe('tick_regression');
    }
  });

  it('applies ordered transfers before mode-aware growth', () => {
    const program = makeProgram([
      {
        op: 'stock.transfer',
        from: {
          resourceId: HERB,
          account: { kind: 'location', location: foothill },
        },
        to: {
          resourceId: HERB,
          account: { kind: 'actor', actor: actors.wanqiao },
        },
        amount: '17',
        reason: 'harvest',
      },
      {
        op: 'stock.grow',
        stock: { location: foothill, resourceId: HERB },
        growthRuleId: 'growth.baijie-root.spring.foothill',
        amount: '1',
      },
    ]);
    const applied = runTransition({
      actor: actors.world,
      program,
      tick: 100,
    });
    if (!applied.ok) throw new Error(applied.message);
    const grown = applied.stateDeltas.stocks.find(
      (entry) =>
        entry.stock.resourceId === HERB &&
        entry.stock.location.kind === 'area' &&
        entry.stock.location.placeId === 'foothill-pavilion',
    );
    expect(grown?.amount).toBe('2');
    expect(grown?.lastSettledTick).toBe(100);
    expect(applied.facts.map((fact) => fact.kind)).toEqual([
      'stock.transferred',
      'stock.grown',
    ]);
    expect(
      worldStockGrowthMode({
        amount: '1',
        capacity: '40',
        thresholdPercentOfCapacity: 20,
      }),
    ).toBe('recovering');
    expect(
      resolveWorldStockGrowthMode({
        amount: '1',
        capacity: '40',
        daysElapsed: 1,
        seasonalAmountPerWorldDay: '2',
        policy: foothillModePolicy,
      }).authority,
    ).toBe('1');
  });
});
