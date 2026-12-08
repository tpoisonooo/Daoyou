import {
  WORLD_SIMULATION_SEED_PAYLOAD,
  type WorldHerbGrowthProfileV1,
} from '@daoyou/game-content/world-simulation';
import {
  WorldFactV1Schema,
  formatWorldAmount,
  worldLocationKey,
  worldResourceLedgerAccountKey,
  worldStockKey,
  type WorldLocationRef,
  type WorldLocationStockV1,
  type WorldMutationProgramV1,
  type WorldResourceKindV1,
  type WorldResourceLedgerAccountRef,
  type WorldTick,
} from '@daoyou/game-domain/world-simulation';
import {
  resolveWorldStockGrowthMode,
  worldStockGrowthMode,
  type WorldGrowthRuleV1,
  type WorldSimulationCatalogV1,
  type WorldSimulationRejectionCode,
  type WorldSimulationStateV1,
  type WorldStockGrowthMode,
  type WorldStockGrowthModePolicyV1,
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
  mode: WorldStockGrowthMode;
  days: number;
  authority: bigint;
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

function registeredGrowthRule(
  catalog: WorldSimulationCatalogV1,
  stock: WorldLocationStockV1,
  growthRuleId: string,
): WorldGrowthRuleV1 | null {
  return (
    catalog.growthRules.find(
      (candidate) =>
        candidate.growthRuleId === growthRuleId &&
        candidate.resourceId === stock.stock.resourceId &&
        worldLocationKey(candidate.location) ===
          worldLocationKey(stock.stock.location),
    ) ?? null
  );
}

function endpointDescription(endpoint: WorldResourceLedgerAccountRef): string {
  if (endpoint.account.kind !== 'location') {
    return worldResourceLedgerAccountKey(endpoint);
  }
  return worldStockKey({
    location: endpoint.account.location,
    resourceId: endpoint.resourceId,
  });
}

function readWorkingAmount(
  endpoint: WorldResourceLedgerAccountRef,
  stocks: ReadonlyMap<string, WorkingStock>,
  ledger: ReadonlyMap<string, bigint>,
): bigint | null {
  const account = endpoint.account;
  if (account.kind === 'location') {
    const stock = stocks.get(
      worldStockKey({
        location: account.location,
        resourceId: endpoint.resourceId,
      }),
    );
    return stock ? stock.amount : null;
  }
  if (
    account.kind === 'actor' ||
    account.kind === 'escrow' ||
    account.kind === 'external'
  ) {
    return ledger.get(worldResourceLedgerAccountKey(endpoint)) ?? 0n;
  }
  return null;
}

function writeWorkingAmount(
  endpoint: WorldResourceLedgerAccountRef,
  amount: bigint,
  opIndex: number,
  stocks: ReadonlyMap<string, WorkingStock>,
  ledger: Map<string, bigint>,
  resources: ReadonlyMap<string, WorldResourceKindV1>,
): GrowthSettlementFailure | null {
  const resource = resources.get(endpoint.resourceId);
  if (!resource) {
    return fail(
      'unknown_resource',
      `Transfer op ${opIndex} references an unknown resource ${endpoint.resourceId}`,
      'stock.transfer',
      opIndex,
    );
  }
  const account = endpoint.account;
  if (account.kind === 'burn' || account.kind === 'mint') return null;
  if (account.kind === 'location') {
    const stockKey = worldStockKey({
      location: account.location,
      resourceId: endpoint.resourceId,
    });
    const stock = stocks.get(stockKey);
    if (!stock) {
      return fail(
        'unknown_stock',
        `Transfer op ${opIndex} references an unknown stock ${stockKey}`,
        'stock.transfer',
        opIndex,
      );
    }
    if (amount > stock.capacity || amount > BigInt(resource.maxAmount)) {
      return fail(
        'capacity_exceeded',
        `Transfer op ${opIndex} would push ${stockKey} above its capacity`,
        'stock.transfer',
        opIndex,
      );
    }
    stock.amount = amount;
    return null;
  }
  if (amount > BigInt(resource.maxAmount)) {
    return fail(
      'capacity_exceeded',
      `Transfer op ${opIndex} would push ${endpointDescription(endpoint)} above the resource maximum ${resource.maxAmount}`,
      'stock.transfer',
      opIndex,
    );
  }
  ledger.set(worldResourceLedgerAccountKey(endpoint), amount);
  return null;
}

/**
 * Mirrors the reducer's ordered stock and ledger effects for transfers so a
 * later `stock.grow` sees the working amount (including preceding transfers and
 * growth) rather than the program-entry snapshot. Actor, escrow and external
 * accounts use the same working ledger balances and maxima as the reducer.
 */
function applyTransferToWorking(
  op: TransferOp,
  opIndex: number,
  working: ReadonlyMap<string, WorkingStock>,
  ledger: Map<string, bigint>,
  resources: ReadonlyMap<string, WorldResourceKindV1>,
): GrowthSettlementCheck | null {
  const amount = BigInt(op.amount);
  if (op.from.account.kind === 'mint') {
    return fail(
      'mint_source_forbidden',
      `Transfer op ${opIndex} cannot source from mint`,
      'stock.transfer',
      opIndex,
    );
  }
  if (op.from.account.kind === 'burn') {
    return fail(
      'unknown_ledger_account',
      `Transfer op ${opIndex} cannot source from burn`,
      'stock.transfer',
      opIndex,
    );
  }
  if (op.to.account.kind === 'mint') {
    return fail(
      'unknown_ledger_account',
      `Transfer op ${opIndex} cannot credit mint`,
      'stock.transfer',
      opIndex,
    );
  }

  const sourceAmount = readWorkingAmount(op.from, working, ledger);
  if (sourceAmount === null) {
    return op.from.account.kind === 'location'
      ? fail(
          'unknown_stock',
          `Transfer op ${opIndex} references an unknown source stock ${endpointDescription(op.from)}`,
          'stock.transfer',
          opIndex,
        )
      : fail(
          'unknown_ledger_account',
          `Transfer op ${opIndex} references an unknown source account ${endpointDescription(op.from)}`,
          'stock.transfer',
          opIndex,
        );
  }
  if (sourceAmount < amount) {
    return op.from.account.kind === 'location'
      ? fail(
          'insufficient_stock',
          `Transfer op ${opIndex} cannot debit ${endpointDescription(op.from)}: holds ${sourceAmount}, needs ${amount}`,
          'stock.transfer',
          opIndex,
        )
      : fail(
          'insufficient_balance',
          `Transfer op ${opIndex} cannot debit ${endpointDescription(op.from)}: holds ${sourceAmount}, needs ${amount}`,
          'stock.transfer',
          opIndex,
        );
  }
  const destinationAmount = readWorkingAmount(op.to, working, ledger);
  if (destinationAmount === null && op.to.account.kind === 'location') {
    return fail(
      'unknown_stock',
      `Transfer op ${opIndex} references an unknown destination stock ${endpointDescription(op.to)}`,
      'stock.transfer',
      opIndex,
    );
  }

  const debit = writeWorkingAmount(
    op.from,
    sourceAmount - amount,
    opIndex,
    working,
    ledger,
    resources,
  );
  if (debit) return debit;
  const credit = writeWorkingAmount(
    op.to,
    (destinationAmount ?? 0n) + amount,
    opIndex,
    working,
    ledger,
    resources,
  );
  if (credit) return credit;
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
 * Enforces content daily growth authority and the recovering/dormant modifiers
 * against the ordered working stock state produced by earlier program
 * operations. A transfer that empties a stock before a grow therefore makes
 * that grow dormant, while a transfer that lifts a recovering stock to the
 * threshold before a grow makes it normal. Aggregate growth per stock is still
 * bounded by whole unsettled days × the content daily rate, reduced by the
 * recovering/dormant windows, and a durable stock.grown fact at
 * `lastSettledTick` blocks a second same-tick settlement. Recovering and
 * dormant stocks therefore settle again instead of being refused forever.
 */
export function evaluateGrowthSettlement(input: {
  program: WorldMutationProgramV1;
  state: WorldSimulationStateV1;
  catalog: WorldSimulationCatalogV1;
  tick: WorldTick;
  settledGrowthTicksByStock: ReadonlyMap<string, ReadonlySet<number>>;
}): GrowthSettlementCheck {
  const profile = WORLD_SIMULATION_SEED_PAYLOAD.growthProfile;
  // V1 content fixes one world tick per world day, so profile durations are
  // already whole settlement days.
  const growthModePolicy: WorldStockGrowthModePolicyV1 = {
    thresholdPercentOfCapacity: profile.recovering.thresholdPercentOfCapacity,
    recoveringDurationDays: profile.recovering.durationTicks,
    recoveringMultiplierNumerator: profile.recovering.multiplierNumerator,
    recoveringMultiplierDenominator: profile.recovering.multiplierDenominator,
    dormantDurationDays: profile.dormant.durationTicks,
  };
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
  const ledger = new Map<string, bigint>();
  for (const balance of input.state.ledger) {
    ledger.set(
      worldResourceLedgerAccountKey(balance.endpoint),
      BigInt(balance.amount),
    );
  }
  const windows = new Map<string, GrowthWindow>();

  for (const [opIndex, op] of input.program.ops.entries()) {
    if (op.op === 'stock.transfer') {
      const failure = applyTransferToWorking(
        op,
        opIndex,
        working,
        ledger,
        resources,
      );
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
      const location = stock.entry.stock.location;
      const currentSeasonRuleId = seasonRuleId(profile, location);
      const seasonRule = registeredGrowthRule(
        input.catalog,
        stock.entry,
        currentSeasonRuleId,
      );
      if (!seasonRule) {
        return fail(
          'growth_rule_mismatch',
          `The current ${WORLD_SIMULATION_SEED_PAYLOAD.metadata.startSeason} growth rule is not registered for ${stockKey}`,
          'stock.grow',
          opIndex,
        );
      }
      const declaredRule = registeredGrowthRule(
        input.catalog,
        stock.entry,
        op.growthRuleId,
      );
      if (!declaredRule) {
        return fail(
          'growth_rule_mismatch',
          `Growth rule ${op.growthRuleId} is not registered for ${stockKey}`,
          'stock.grow',
          opIndex,
        );
      }
      const workingAmount = formatWorldAmount(stock.amount);
      const mode = worldStockGrowthMode({
        amount: workingAmount,
        capacity: stock.entry.capacity,
        thresholdPercentOfCapacity:
          profile.recovering.thresholdPercentOfCapacity,
      });
      const modeRuleId =
        mode === 'dormant'
          ? locationGrowthRuleId(profile.dormant.ruleId, location)
          : mode === 'recovering'
            ? locationGrowthRuleId(profile.recovering.ruleId, location)
            : currentSeasonRuleId;
      if (
        op.growthRuleId !== currentSeasonRuleId &&
        op.growthRuleId !== modeRuleId
      ) {
        return fail(
          'growth_rule_mismatch',
          `Growth rule ${op.growthRuleId} does not match the ${mode} mode of ${stockKey} at ${workingAmount}/${stock.entry.capacity}`,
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
      const resolution = resolveWorldStockGrowthMode({
        amount: workingAmount,
        capacity: stock.entry.capacity,
        daysElapsed: days.days,
        seasonalAmountPerWorldDay: seasonRule.amountPerWorldDay,
        policy: growthModePolicy,
      });
      window = {
        ruleId: op.growthRuleId,
        rule: declaredRule,
        mode,
        days: days.days,
        authority: BigInt(resolution.authority),
        total: 0n,
      };
      windows.set(stockKey, window);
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
    if (nextTotal > window.authority) {
      const message =
        window.authority === 0n
          ? `No growth is authorized for ${stockKey}: its ${window.mode} window covers ${window.days} world day(s) with a zero rate`
          : `Aggregate growth ${nextTotal} for ${stockKey} exceeds the ${window.mode} authority ${window.authority} over ${window.days} world day(s)`;
      return fail('budget_exceeded', message, 'stock.grow', opIndex);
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
 * Loads durable stock.grown and stock.settled facts at the settlement ticks
 * relevant to the program. A fact at `lastSettledTick` proves that day window
 * already settled, and a fact at the current tick blocks another same-tick
 * settlement.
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
        inArray(worldSimulationAppliedFacts.kind, [
          'stock.grown',
          'stock.settled',
        ]),
        inArray(
          worldSimulationAppliedFacts.tick,
          [...ticks].map((tick) => worldTickToDb(tick)),
        ),
      ),
    );
  const result = new Map<string, Set<number>>();
  for (const row of rows) {
    const fact = WorldFactV1Schema.parse(row.fact);
    if (fact.kind !== 'stock.grown' && fact.kind !== 'stock.settled') continue;
    const key = worldStockKey(fact.stock);
    if (!stockKeys.has(key)) continue;
    const factTick = worldTickFromDb(row.tick);
    const set = result.get(key) ?? new Set<number>();
    set.add(factTick);
    result.set(key, set);
  }
  return result;
}
