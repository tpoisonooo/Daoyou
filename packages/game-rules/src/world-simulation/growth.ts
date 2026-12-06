import {
  WORLD_SIMULATION_TICKS_PER_DAY,
  formatWorldAmount,
  sameWorldStock,
  type WorldAmount,
  type WorldLocationStockV1,
  type WorldResourceKindV1,
  type WorldTick,
} from '@daoyou/game-domain/world-simulation';

import type { WorldGrowthRuleV1 } from './catalog.js';
import {
  createWorldSimulationRejection,
  type WorldSimulationRejection,
} from './rejections.js';

export type WorldStockGrowthSettlement = {
  stock: WorldLocationStockV1;
  daysElapsed: number;
  grown: WorldAmount;
  atCapacity: boolean;
  settled: boolean;
};

export type WorldStockGrowthSettlementResult =
  | { ok: true; settlement: WorldStockGrowthSettlement }
  | { ok: false; rejection: WorldSimulationRejection };

/**
 * Lazily settles a resolved growth rule over elapsed whole world days.
 * The caller chooses the rule (season, recovering, dormant); this function
 * only owns elapsed-day arithmetic, the capacity cap and the stock revision.
 */
export function settleWorldStockGrowth(input: {
  stock: WorldLocationStockV1;
  resource: WorldResourceKindV1;
  growthRule: WorldGrowthRuleV1;
  currentTick: WorldTick;
  /** Defaults to the V1 shared rule: one world tick per world day. */
  ticksPerWorldDay?: number;
}): WorldStockGrowthSettlementResult {
  const { stock, resource, growthRule, currentTick } = input;
  const ticksPerWorldDay =
    input.ticksPerWorldDay ?? WORLD_SIMULATION_TICKS_PER_DAY;
  if (!Number.isSafeInteger(ticksPerWorldDay) || ticksPerWorldDay <= 0) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'apply',
        'invalid_world_day_length',
        'A world day must span a positive whole number of ticks',
      ),
    };
  }
  if (
    resource.resourceId !== growthRule.resourceId ||
    !sameWorldStock(stock.stock, {
      location: growthRule.location,
      resourceId: growthRule.resourceId,
    })
  ) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'apply',
        'growth_rule_mismatch',
        'The growth rule does not target this stock',
      ),
    };
  }
  if (!resource.naturallyGrowing) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'apply',
        'resource_not_growth_capable',
        `Resource ${resource.resourceId} does not grow naturally`,
      ),
    };
  }
  if (
    !Number.isSafeInteger(currentTick) ||
    !Number.isSafeInteger(stock.lastSettledTick)
  ) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'apply',
        'invalid_validation_input',
        'Settlement ticks must be safe integers',
      ),
    };
  }
  if (currentTick < stock.lastSettledTick) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'apply',
        'tick_regression',
        'Stock settlement cannot move the world clock backwards',
      ),
    };
  }
  if (
    BigInt(stock.capacity) > BigInt(resource.maxAmount) ||
    BigInt(stock.amount) > BigInt(stock.capacity)
  ) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'apply',
        'invalid_validation_input',
        'Stock capacity must fit the registered resource maximum',
      ),
    };
  }

  const daysElapsed = Math.floor(
    (currentTick - stock.lastSettledTick) / ticksPerWorldDay,
  );
  const atCapacity = stock.amount === stock.capacity;
  if (daysElapsed === 0) {
    return {
      ok: true,
      settlement: {
        stock,
        daysElapsed: 0,
        grown: '0',
        atCapacity,
        settled: false,
      },
    };
  }
  if (stock.revision >= Number.MAX_SAFE_INTEGER) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'apply',
        'stock_revision_overflow',
        'Stock revision cannot advance further',
      ),
    };
  }

  const requested = BigInt(daysElapsed) * BigInt(growthRule.amountPerWorldDay);
  const remaining = BigInt(stock.capacity) - BigInt(stock.amount);
  const grown = requested < remaining ? requested : remaining;
  const amountAfter = BigInt(stock.amount) + grown;
  const lastSettledTick =
    stock.lastSettledTick + daysElapsed * ticksPerWorldDay;

  return {
    ok: true,
    settlement: {
      stock: {
        ...stock,
        amount: formatWorldAmount(amountAfter),
        lastSettledTick,
        revision: stock.revision + 1,
      },
      daysElapsed,
      grown: formatWorldAmount(grown),
      atCapacity: amountAfter === BigInt(stock.capacity),
      settled: true,
    },
  };
}
