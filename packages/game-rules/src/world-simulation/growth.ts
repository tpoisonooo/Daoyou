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

export type WorldStockGrowthMode = 'normal' | 'recovering' | 'dormant';

/**
 * Content growth modifiers resolved by the host from the herb growth profile.
 * Durations are whole world days because V1 fixes one world tick per world day.
 */
export type WorldStockGrowthModePolicyV1 = {
  /** Amounts strictly below this percentage of capacity are recovering. */
  thresholdPercentOfCapacity: number;
  /** Days the halved recovering rate applies before seasonal growth resumes. */
  recoveringDurationDays: number;
  recoveringMultiplierNumerator: number;
  recoveringMultiplierDenominator: number;
  /** Days a zero stock stays dormant before seasonal growth resumes. */
  dormantDurationDays: number;
};

export type WorldStockGrowthModeResolution = {
  mode: WorldStockGrowthMode;
  daysElapsed: number;
  /** Days charged at the modified rate before seasonal growth resumes. */
  reducedDays: number;
  /** Total whole growth authorized across the elapsed settlement window. */
  authority: WorldAmount;
};

export type WorldStockGrowthModeSettlement = {
  stock: WorldLocationStockV1;
  mode: WorldStockGrowthMode;
  daysElapsed: number;
  grown: WorldAmount;
  atCapacity: boolean;
  settled: boolean;
};

export type WorldStockGrowthModeSettlementResult =
  | { ok: true; settlement: WorldStockGrowthModeSettlement }
  | { ok: false; rejection: WorldSimulationRejection };

type PreparedStockSettlement = {
  ticksPerWorldDay: number;
  daysElapsed: number;
  atCapacity: boolean;
};

function prepareStockSettlement(input: {
  stock: WorldLocationStockV1;
  resource: WorldResourceKindV1;
  growthRule: WorldGrowthRuleV1;
  currentTick: WorldTick;
  ticksPerWorldDay?: number;
}):
  | { ok: true; prepared: PreparedStockSettlement }
  | { ok: false; rejection: WorldSimulationRejection } {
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
  return {
    ok: true,
    prepared: {
      ticksPerWorldDay,
      daysElapsed: Math.floor(
        (currentTick - stock.lastSettledTick) / ticksPerWorldDay,
      ),
      atCapacity: stock.amount === stock.capacity,
    },
  };
}

/**
 * Classifies the stock by its working amount. A zero stock is dormant, a
 * positive stock strictly below the capacity threshold is recovering, and
 * everything else grows at the seasonal rate.
 */
export function worldStockGrowthMode(input: {
  amount: WorldAmount;
  capacity: WorldAmount;
  thresholdPercentOfCapacity: number;
}): WorldStockGrowthMode {
  const amount = BigInt(input.amount);
  if (amount === 0n) return 'dormant';
  const threshold =
    (BigInt(input.capacity) * BigInt(input.thresholdPercentOfCapacity)) / 100n;
  return amount < threshold ? 'recovering' : 'normal';
}

/**
 * Resolves the mode and the whole growth authorized across an elapsed
 * settlement window. Recovering windows charge the halved rate for the first
 * configured days; dormant windows charge nothing until the dormant period
 * passes. Both then resume the seasonal rate.
 */
export function resolveWorldStockGrowthMode(input: {
  amount: WorldAmount;
  capacity: WorldAmount;
  daysElapsed: number;
  seasonalAmountPerWorldDay: WorldAmount;
  policy: WorldStockGrowthModePolicyV1;
}): WorldStockGrowthModeResolution {
  if (!Number.isSafeInteger(input.daysElapsed) || input.daysElapsed < 0) {
    throw new Error(
      'Growth settlement days must be a non-negative safe integer',
    );
  }
  const mode = worldStockGrowthMode({
    amount: input.amount,
    capacity: input.capacity,
    thresholdPercentOfCapacity: input.policy.thresholdPercentOfCapacity,
  });
  const days = input.daysElapsed;
  const seasonal = BigInt(input.seasonalAmountPerWorldDay);
  if (mode === 'normal') {
    return {
      mode,
      daysElapsed: days,
      reducedDays: 0,
      authority: formatWorldAmount(BigInt(days) * seasonal),
    };
  }
  if (mode === 'recovering') {
    const recovering =
      (seasonal * BigInt(input.policy.recoveringMultiplierNumerator)) /
      BigInt(input.policy.recoveringMultiplierDenominator);
    const reducedDays = Math.min(days, input.policy.recoveringDurationDays);
    return {
      mode,
      daysElapsed: days,
      reducedDays,
      authority: formatWorldAmount(
        BigInt(reducedDays) * recovering +
          BigInt(days - reducedDays) * seasonal,
      ),
    };
  }
  const reducedDays = Math.min(days, input.policy.dormantDurationDays);
  return {
    mode,
    daysElapsed: days,
    reducedDays,
    authority: formatWorldAmount(BigInt(days - reducedDays) * seasonal),
  };
}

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
  const prepared = prepareStockSettlement(input);
  if (!prepared.ok) return prepared;
  const { stock } = input;
  const { daysElapsed, ticksPerWorldDay, atCapacity } = prepared.prepared;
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

  const requested =
    BigInt(daysElapsed) * BigInt(input.growthRule.amountPerWorldDay);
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

/**
 * Settles the stock through the content recovering/dormant modifiers instead
 * of a caller-chosen rule. A window that authorizes no growth leaves the stock
 * and its settlement cursor untouched so a later catch-up can still reach the
 * end of the dormant or recovering period.
 */
export function settleWorldStockGrowthWithModes(input: {
  stock: WorldLocationStockV1;
  resource: WorldResourceKindV1;
  seasonalRule: WorldGrowthRuleV1;
  policy: WorldStockGrowthModePolicyV1;
  currentTick: WorldTick;
  /** Defaults to the V1 shared rule: one world tick per world day. */
  ticksPerWorldDay?: number;
}): WorldStockGrowthModeSettlementResult {
  const prepared = prepareStockSettlement({
    stock: input.stock,
    resource: input.resource,
    growthRule: input.seasonalRule,
    currentTick: input.currentTick,
    ticksPerWorldDay: input.ticksPerWorldDay,
  });
  if (!prepared.ok) return prepared;
  const { stock } = input;
  const { daysElapsed, ticksPerWorldDay, atCapacity } = prepared.prepared;
  const resolution = resolveWorldStockGrowthMode({
    amount: stock.amount,
    capacity: stock.capacity,
    daysElapsed,
    seasonalAmountPerWorldDay: input.seasonalRule.amountPerWorldDay,
    policy: input.policy,
  });
  if (daysElapsed === 0 || resolution.authority === '0') {
    return {
      ok: true,
      settlement: {
        stock,
        mode: resolution.mode,
        daysElapsed,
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

  const requested = BigInt(resolution.authority);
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
      mode: resolution.mode,
      daysElapsed,
      grown: formatWorldAmount(grown),
      atCapacity: amountAfter === BigInt(stock.capacity),
      settled: true,
    },
  };
}
