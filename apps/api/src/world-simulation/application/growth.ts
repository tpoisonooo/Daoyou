import {
  WORLD_SIMULATION_SEED_PAYLOAD,
  type WorldHerbGrowthProfileV1,
} from '@daoyou/game-content/world-simulation';
import {
  WorldFactV1Schema,
  worldLocationKey,
  worldStockKey,
  type WorldMutationProgramV1,
  type WorldStockRef,
  type WorldTick,
} from '@daoyou/game-domain/world-simulation';
import type {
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

export type GrowthSettlementCheck =
  | { ok: true }
  | {
      ok: false;
      code: WorldSimulationRejectionCode;
      message: string;
      opIndex?: number;
      op?: 'stock.grow';
    };

type GrowthOp = Extract<
  WorldMutationProgramV1['ops'][number],
  { op: 'stock.grow' }
>;

interface GrowthGroup {
  stock: WorldStockRef;
  ops: Array<{ index: number; op: GrowthOp }>;
}

function growthGroups(program: WorldMutationProgramV1): GrowthGroup[] {
  const groups = new Map<string, GrowthGroup>();
  program.ops.forEach((op, index) => {
    if (op.op !== 'stock.grow') return;
    const key = worldStockKey(op.stock);
    const group = groups.get(key) ?? { stock: op.stock, ops: [] };
    group.ops.push({ index, op });
    groups.set(key, group);
  });
  return [...groups.values()];
}

function fail(
  code: WorldSimulationRejectionCode,
  message: string,
  opIndex?: number,
): GrowthSettlementCheck {
  return {
    ok: false,
    code,
    message,
    ...(opIndex === undefined ? {} : { opIndex }),
    op: 'stock.grow',
  };
}

function seasonRuleId(
  profile: WorldHerbGrowthProfileV1,
  location: GrowthOp['stock']['location'],
): string {
  const season = WORLD_SIMULATION_SEED_PAYLOAD.metadata.startSeason;
  const rule = profile.seasons.find((entry) => entry.season === season);
  if (!rule) {
    throw new Error(`Content growth profile has no ${season} season rule`);
  }
  return locationGrowthRuleId(rule.ruleId, location);
}

/**
 * Enforces content daily growth authority for every stock.grow op in one
 * program. `lastSettledTick` is the last day settlement window; an applied
 * stock.grown fact at that tick proves the window already settled. This makes
 * the seeded tick-0 day settleable exactly once and blocks a second program at
 * the same tick while keeping lastSettledTick within the world clock.
 */
export function evaluateGrowthSettlement(input: {
  program: WorldMutationProgramV1;
  state: WorldSimulationStateV1;
  catalog: WorldSimulationCatalogV1;
  tick: WorldTick;
  settledGrowthTicksByStock: ReadonlyMap<string, ReadonlySet<number>>;
}): GrowthSettlementCheck {
  const profile = WORLD_SIMULATION_SEED_PAYLOAD.growthProfile;
  const stocks = new Map(
    input.state.stocks.map((stock) => [worldStockKey(stock.stock), stock]),
  );
  const resources = new Map(
    input.catalog.resources.map((resource) => [resource.resourceId, resource]),
  );

  for (const group of growthGroups(input.program)) {
    const stockKey = worldStockKey(group.stock);
    const stock = stocks.get(stockKey);
    const first = group.ops[0];
    if (!stock) {
      return fail(
        'unknown_stock',
        `Growth references an unknown stock ${stockKey}`,
        first?.index,
      );
    }
    const resource = resources.get(group.stock.resourceId);
    if (!resource) {
      return fail(
        'unknown_resource',
        `Growth references an unknown resource ${group.stock.resourceId}`,
        first?.index,
      );
    }
    if (!resource.naturallyGrowing) {
      return fail(
        'resource_not_growth_capable',
        `Resource ${resource.resourceId} does not grow naturally`,
        first?.index,
      );
    }
    if (stock.stock.resourceId !== group.stock.resourceId) {
      return fail(
        'unknown_stock',
        `Growth stock ${stockKey} does not match the registered resource`,
        first?.index,
      );
    }

    const ruleIds = new Set(group.ops.map(({ op }) => op.growthRuleId));
    if (ruleIds.size !== 1) {
      return fail(
        'growth_rule_mismatch',
        `One program uses multiple growth rules for ${stockKey}`,
        first?.index,
      );
    }
    const ruleId = [...ruleIds][0]!;
    const expectedRuleId = seasonRuleId(profile, stock.stock.location);
    const recoveringRuleId = locationGrowthRuleId(
      profile.recovering.ruleId,
      stock.stock.location,
    );
    const dormantRuleId = locationGrowthRuleId(
      profile.dormant.ruleId,
      stock.stock.location,
    );
    if (ruleId !== expectedRuleId) {
      if (ruleId === recoveringRuleId) {
        return fail(
          'growth_rule_mismatch',
          `Recovering growth is declared in the catalog but V1 refuses recovering-mode settlement for ${stockKey}`,
          first?.index,
        );
      }
      if (ruleId === dormantRuleId) {
        return fail(
          'growth_rule_mismatch',
          `Dormant growth is declared in the catalog but V1 refuses dormant-mode settlement for ${stockKey}`,
          first?.index,
        );
      }
      return fail(
        'growth_rule_mismatch',
        `Growth rule ${ruleId} is not the current ${WORLD_SIMULATION_SEED_PAYLOAD.metadata.startSeason} rule for ${stockKey}`,
        first?.index,
      );
    }

    const rule = input.catalog.growthRules.find(
      (candidate) =>
        candidate.growthRuleId === ruleId &&
        candidate.resourceId === stock.stock.resourceId &&
        worldLocationKey(candidate.location) ===
          worldLocationKey(stock.stock.location),
    );
    if (!rule) {
      return fail(
        'growth_rule_mismatch',
        `Growth rule ${ruleId} is not registered for ${stockKey}`,
        first?.index,
      );
    }
    if (rule.amountPerWorldDay === '0') {
      return fail(
        'growth_rule_empty',
        `Growth rule ${ruleId} produces nothing`,
        first?.index,
      );
    }

    const amount = BigInt(stock.amount);
    const capacity = BigInt(stock.capacity);
    const threshold =
      (capacity * BigInt(profile.recovering.thresholdPercentOfCapacity)) / 100n;
    if (amount === 0n) {
      return fail(
        'growth_rule_mismatch',
        `Stock ${stockKey} is in dormant mode (0/${stock.capacity}); V1 refuses dormant recovery until mode history is replayable`,
        first?.index,
      );
    }
    if (amount < threshold) {
      return fail(
        'growth_rule_mismatch',
        `Stock ${stockKey} is in recovering mode (${stock.amount}/${stock.capacity} below ${threshold}/${capacity}); V1 refuses recovering settlement until mode history is replayable`,
        first?.index,
      );
    }

    const lastSettledTick = stock.lastSettledTick;
    if (input.tick < lastSettledTick) {
      return fail(
        'tick_regression',
        `Growth tick ${input.tick} precedes lastSettledTick ${lastSettledTick} for ${stockKey}`,
        first?.index,
      );
    }
    const settledTicks =
      input.settledGrowthTicksByStock.get(stockKey) ?? new Set<number>();
    let days: number;
    if (input.tick === lastSettledTick) {
      days = settledTicks.has(input.tick) ? 0 : 1;
    } else {
      const elapsed = input.tick - lastSettledTick;
      days = elapsed + (settledTicks.has(lastSettledTick) ? 0 : 1);
    }
    if (days <= 0) {
      return fail(
        'budget_exceeded',
        `No unsettled world day is available for ${stockKey} at tick ${input.tick} (lastSettledTick ${lastSettledTick})`,
        first?.index,
      );
    }

    let total = 0n;
    for (const { index, op } of group.ops) {
      if (BigInt(op.amount) > BigInt(rule.maxAmountPerApplication)) {
        return fail(
          'growth_rule_mismatch',
          `Growth op ${index} exceeds the per-application cap ${rule.maxAmountPerApplication} of ${ruleId}`,
          index,
        );
      }
      total += BigInt(op.amount);
    }
    const authority = BigInt(days) * BigInt(rule.amountPerWorldDay);
    if (total > authority) {
      return fail(
        'budget_exceeded',
        `Aggregate growth ${total} for ${stockKey} exceeds ${days} world day(s) x ${rule.amountPerWorldDay} = ${authority}`,
        first?.index,
      );
    }
    const remaining = capacity - amount;
    if (total > remaining) {
      return fail(
        'capacity_exceeded',
        `Aggregate growth ${total} for ${stockKey} exceeds the remaining capacity ${remaining}`,
        first?.index,
      );
    }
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
