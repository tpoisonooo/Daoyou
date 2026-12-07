import {
  WORLD_SIMULATION_SEED_PAYLOAD,
  type WorldHerbGrowthProfileV1,
} from '@daoyou/game-content/world-simulation';
import {
  WorldFactV1Schema,
  worldLocationKey,
  worldStockKey,
  type WorldLocationRef,
  type WorldLocationStockV1,
  type WorldMutationProgramV1,
  type WorldResourceLedgerAccountRef,
  type WorldTick,
} from '@daoyou/game-domain/world-simulation';
import type {
  WorldGrowthRuleV1,
  WorldSimulationCatalogV1,
  WorldSimulationRejectionCode,
  WorldSimulationStateV1,
} from '@daoyou/game-rules/world-simulation';
import type { DbExecutor } from '@server/lib/drizzle/db.js';
import { worldSimulationAppliedFacts } from '@server/lib/drizzle/schema.js';
import {
  worldTickFromDb,
  worldTickToDb,
} from '@server/lib/repositories/world-simulation/codec.js';
import { and, eq, inArray } from 'drizzle-orm';
import { locationGrowthRuleId } from './catalogState.js';

type GrowthOpKind = 'stock.grow' | 'stock.transfer';

export type GrowthSettlementCheck =
  | { ok: true }
  | {
      ok: false;
      code: WorldSimulationRejectionCode;
      message: string;
      opIndex?: number;
      op?: GrowthOpKind;
    };

type GrowthSettlementFailure = Extract<GrowthSettlementCheck, { ok: false }>;

type TransferOp = Extract<
  WorldMutationProgramV1['ops'][number],
  { op: 'stock.transfer' }
>;

interface WorkingStock {
  entry: WorldLocationStockV1;
  amount: bigint;
  capacity: bigint;
}

interface GrowthWindow {
  ruleId: string;
  rule: WorldGrowthRuleV1;
  days: number;
  total: bigint;
}

function fail(
  code: WorldSimulationRejectionCode,
  message: string,
  op: GrowthOpKind,
  opIndex?: number,
): GrowthSettlementFailure {
  return {
    ok: false,
    code,
    message,
    ...(opIndex === undefined ? {} : { opIndex }),
    op,
  };
}

function seasonRuleId(
  profile: WorldHerbGrowthProfileV1,
  location: WorldLocationRef,
): string {
  const season = WORLD_SIMULATION_SEED_PAYLOAD.metadata.startSeason;
  const rule = profile.seasons.find((entry) => entry.season === season);
  if (!rule) {
    throw new Error(`Content growth profile has no ${season} season rule`);
  }
  return locationGrowthRuleId(rule.ruleId, location);
}

function endpointStockKey(
  endpoint: WorldResourceLedgerAccountRef,
): string | null {
  if (endpoint.account.kind !== 'location') return null;
  return worldStockKey({
    location: endpoint.account.location,
    resourceId: endpoint.resourceId,
  });
}

/**
 * Mirrors the reducer's ordered stock effects for transfers so a later
 * `stock.grow` sees the working amount (including preceding transfers and
 * growth) rather than the program-entry snapshot.
 */
function applyTransferToWorking(
  op: TransferOp,
  opIndex: number,
  working: ReadonlyMap<string, WorkingStock>,
): GrowthSettlementCheck | null {
  const amount = BigInt(op.amount);
  const fromKey = endpointStockKey(op.from);
  if (fromKey) {
    const source = working.get(fromKey);
    if (!source) {
      return fail(
        'unknown_stock',
        `Transfer op ${opIndex} references an unknown source stock ${fromKey}`,
        'stock.transfer',
        opIndex,
      );
    }
    if (source.amount < amount) {
      return fail(
        'insufficient_stock',
        `Transfer op ${opIndex} cannot debit ${fromKey}: holds ${source.amount}, needs ${amount}`,
        'stock.transfer',
        opIndex,
      );
    }
    source.amount -= amount;
  }
  const toKey = endpointStockKey(op.to);
  if (toKey) {
    const destination = working.get(toKey);
    if (!destination) {
      return fail(
        'unknown_stock',
        `Transfer op ${opIndex} references an unknown destination stock ${toKey}`,
        'stock.transfer',
        opIndex,
      );
    }
    if (destination.amount + amount > destination.capacity) {
      return fail(
        'capacity_exceeded',
        `Transfer op ${opIndex} would push ${toKey} above capacity ${destination.capacity}`,
        'stock.transfer',
        opIndex,
      );
    }
    destination.amount += amount;
  }
  return null;
}

function settlementDays(
  stock: WorkingStock,
  stockKey: string,
  tick: WorldTick,
  settledTicks: ReadonlySet<number>,
): { ok: true; days: number } | GrowthSettlementFailure {
  const lastSettledTick = stock.entry.lastSettledTick;
  if (tick < lastSettledTick) {
    return fail(
      'tick_regression',
      `Growth tick ${tick} precedes lastSettledTick ${lastSettledTick} for ${stockKey}`,
      'stock.grow',
    );
  }
  if (tick === lastSettledTick) {
    return { ok: true, days: settledTicks.has(tick) ? 0 : 1 };
  }
  const elapsed = tick - lastSettledTick;
  return {
    ok: true,
    days: elapsed + (settledTicks.has(lastSettledTick) ? 0 : 1),
  };
}

/**
 * Enforces content daily growth authority and recovering/dormant refusal
 * against the ordered working stock state produced by earlier program
 * operations. A transfer that empties a stock before a grow therefore makes
 * that grow dormant, while a transfer that lifts a recovering stock to the
 * threshold before a grow makes it eligible. Aggregate growth per stock is
 * still bounded by whole unsettled days × the content daily rate, and a
 * durable stock.grown fact at `lastSettledTick` blocks a second same-tick
 * settlement.
 */
export function evaluateGrowthSettlement(input: {
  program: WorldMutationProgramV1;
  state: WorldSimulationStateV1;
  catalog: WorldSimulationCatalogV1;
  tick: WorldTick;
  settledGrowthTicksByStock: ReadonlyMap<string, ReadonlySet<number>>;
}): GrowthSettlementCheck {
  const profile = WORLD_SIMULATION_SEED_PAYLOAD.growthProfile;
  const working = new Map<string, WorkingStock>();
  for (const stock of input.state.stocks) {
    working.set(worldStockKey(stock.stock), {
      entry: stock,
      amount: BigInt(stock.amount),
      capacity: BigInt(stock.capacity),
    });
  }
  const resources = new Map(
    input.catalog.resources.map((resource) => [resource.resourceId, resource]),
  );
  const windows = new Map<string, GrowthWindow>();

  for (const [opIndex, op] of input.program.ops.entries()) {
    if (op.op === 'stock.transfer') {
      const failure = applyTransferToWorking(op, opIndex, working);
      if (failure) return failure;
      continue;
    }
    if (op.op !== 'stock.grow') continue;

    const stockKey = worldStockKey(op.stock);
    const stock = working.get(stockKey);
    if (!stock) {
      return fail(
        'unknown_stock',
        `Growth references an unknown stock ${stockKey}`,
        'stock.grow',
        opIndex,
      );
    }
    const resource = resources.get(op.stock.resourceId);
    if (!resource) {
      return fail(
        'unknown_resource',
        `Growth references an unknown resource ${op.stock.resourceId}`,
        'stock.grow',
        opIndex,
      );
    }
    if (!resource.naturallyGrowing) {
      return fail(
        'resource_not_growth_capable',
        `Resource ${resource.resourceId} does not grow naturally`,
        'stock.grow',
        opIndex,
      );
    }

    let window = windows.get(stockKey);
    if (window) {
      if (window.ruleId !== op.growthRuleId) {
        return fail(
          'growth_rule_mismatch',
          `One program uses multiple growth rules for ${stockKey}`,
          'stock.grow',
          opIndex,
        );
      }
    } else {
      const expectedRuleId = seasonRuleId(profile, stock.entry.stock.location);
      const recoveringRuleId = locationGrowthRuleId(
        profile.recovering.ruleId,
        stock.entry.stock.location,
      );
      const dormantRuleId = locationGrowthRuleId(
        profile.dormant.ruleId,
        stock.entry.stock.location,
      );
      if (op.growthRuleId !== expectedRuleId) {
        if (op.growthRuleId === recoveringRuleId) {
          return fail(
            'growth_rule_mismatch',
            `Recovering growth is declared in the catalog but V1 refuses recovering-mode settlement for ${stockKey}`,
            'stock.grow',
            opIndex,
          );
        }
        if (op.growthRuleId === dormantRuleId) {
          return fail(
            'growth_rule_mismatch',
            `Dormant growth is declared in the catalog but V1 refuses dormant-mode settlement for ${stockKey}`,
            'stock.grow',
            opIndex,
          );
        }
        return fail(
          'growth_rule_mismatch',
          `Growth rule ${op.growthRuleId} is not the current ${WORLD_SIMULATION_SEED_PAYLOAD.metadata.startSeason} rule for ${stockKey}`,
          'stock.grow',
          opIndex,
        );
      }
      const rule = input.catalog.growthRules.find(
        (candidate) =>
          candidate.growthRuleId === op.growthRuleId &&
          candidate.resourceId === stock.entry.stock.resourceId &&
          worldLocationKey(candidate.location) ===
            worldLocationKey(stock.entry.stock.location),
      );
      if (!rule) {
        return fail(
          'growth_rule_mismatch',
          `Growth rule ${op.growthRuleId} is not registered for ${stockKey}`,
          'stock.grow',
          opIndex,
        );
      }
      if (rule.amountPerWorldDay === '0') {
        return fail(
          'growth_rule_empty',
          `Growth rule ${op.growthRuleId} produces nothing`,
          'stock.grow',
          opIndex,
        );
      }
      const days = settlementDays(
        stock,
        stockKey,
        input.tick,
        input.settledGrowthTicksByStock.get(stockKey) ?? new Set<number>(),
      );
      if (!days.ok) return days;
      if (days.days <= 0) {
        return fail(
          'budget_exceeded',
          `No unsettled world day is available for ${stockKey} at tick ${input.tick} (lastSettledTick ${stock.entry.lastSettledTick})`,
          'stock.grow',
          opIndex,
        );
      }
      window = {
        ruleId: op.growthRuleId,
        rule,
        days: days.days,
        total: 0n,
      };
      windows.set(stockKey, window);
    }

    const threshold =
      (stock.capacity * BigInt(profile.recovering.thresholdPercentOfCapacity)) /
      100n;
    if (stock.amount === 0n) {
      return fail(
        'growth_rule_mismatch',
        `Stock ${stockKey} is in dormant mode (0/${stock.capacity}) at ordered op ${opIndex}; V1 refuses dormant recovery until mode history is replayable`,
        'stock.grow',
        opIndex,
      );
    }
    if (stock.amount < threshold) {
      return fail(
        'growth_rule_mismatch',
        `Stock ${stockKey} is in recovering mode (${stock.amount}/${stock.capacity} below ${threshold}/${stock.capacity}) at ordered op ${opIndex}; V1 refuses recovering settlement until mode history is replayable`,
        'stock.grow',
        opIndex,
      );
    }

    const growAmount = BigInt(op.amount);
    if (growAmount > BigInt(window.rule.maxAmountPerApplication)) {
      return fail(
        'growth_rule_mismatch',
        `Growth op ${opIndex} exceeds the per-application cap ${window.rule.maxAmountPerApplication} of ${window.ruleId}`,
        'stock.grow',
        opIndex,
      );
    }
    const nextTotal = window.total + growAmount;
    const authority =
      BigInt(window.days) * BigInt(window.rule.amountPerWorldDay);
    if (nextTotal > authority) {
      return fail(
        'budget_exceeded',
        `Aggregate growth ${nextTotal} for ${stockKey} exceeds ${window.days} world day(s) x ${window.rule.amountPerWorldDay} = ${authority}`,
        'stock.grow',
        opIndex,
      );
    }
    if (stock.amount + growAmount > stock.capacity) {
      return fail(
        'capacity_exceeded',
        `Aggregate growth ${nextTotal} for ${stockKey} exceeds the remaining capacity ${stock.capacity - stock.amount}`,
        'stock.grow',
        opIndex,
      );
    }
    stock.amount += growAmount;
    window.total = nextTotal;
  }
  return { ok: true };
}

/**
 * Loads durable stock.grown facts at the settlement ticks relevant to the
 * program. A fact at `lastSettledTick` proves that day window already settled,
 * and a fact at the current tick blocks another same-tick settlement.
 */
export async function loadGrowthSettlementTicks(
  executor: DbExecutor,
  input: {
    worldId: string;
    tick: WorldTick;
    state: WorldSimulationStateV1;
    program: WorldMutationProgramV1;
  },
): Promise<Map<string, ReadonlySet<number>>> {
  const stockKeys = new Set<string>();
  const ticks = new Set<number>([input.tick]);
  const stocks = new Map(
    input.state.stocks.map((stock) => [worldStockKey(stock.stock), stock]),
  );
  for (const op of input.program.ops) {
    if (op.op !== 'stock.grow') continue;
    const key = worldStockKey(op.stock);
    stockKeys.add(key);
    const stock = stocks.get(key);
    if (stock) ticks.add(stock.lastSettledTick);
  }
  if (stockKeys.size === 0) return new Map();
  const rows = await executor
    .select({
      fact: worldSimulationAppliedFacts.fact,
      tick: worldSimulationAppliedFacts.tick,
    })
    .from(worldSimulationAppliedFacts)
    .where(
      and(
        eq(worldSimulationAppliedFacts.worldId, input.worldId),
        eq(worldSimulationAppliedFacts.kind, 'stock.grown'),
        inArray(
          worldSimulationAppliedFacts.tick,
          [...ticks].map((tick) => worldTickToDb(tick)),
        ),
      ),
    );
  const result = new Map<string, Set<number>>();
  for (const row of rows) {
    const fact = WorldFactV1Schema.parse(row.fact);
    if (fact.kind !== 'stock.grown') continue;
    const key = worldStockKey(fact.stock);
    if (!stockKeys.has(key)) continue;
    const factTick = worldTickFromDb(row.tick);
    const set = result.get(key) ?? new Set<number>();
    set.add(factTick);
    result.set(key, set);
  }
  return result;
}
