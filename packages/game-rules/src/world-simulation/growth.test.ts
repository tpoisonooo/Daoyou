import { describe, expect, it } from 'vitest';

import { WorldLocationStockV1Schema } from '@daoyou/game-domain/world-simulation';

import { WorldGrowthRuleV1Schema } from './catalog.js';
import { settleWorldStockGrowth } from './growth.js';
import {
  HERB,
  ferry,
  foothill,
  herbResource,
  makeState,
  parseState,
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
