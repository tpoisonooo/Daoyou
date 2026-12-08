import {
  WORLD_STOCK_TRANSFER_REASONS,
  WorldLedgerAccountRefSchema,
  WorldLedgerRefSchema,
  WorldResourceLedgerAccountRefSchema,
  formatWorldAmount,
  worldLedgerAccountKey,
  worldResourceLedgerAccountKey,
  type WorldActorRef,
  type WorldCacheItem,
  type WorldLedgerAccountRef,
  type WorldResourceLedgerAccountRef,
} from '@daoyou/game-domain/world-simulation';
import {
  WorldSimulationLedgerBalanceV1Schema,
  type WorldSimulationLedgerBalanceV1,
} from '@daoyou/game-rules/world-simulation';
import type { DbExecutor, DbTransaction } from '@server/lib/drizzle/db.js';
import { worldSimulationLedgerEntries } from '@server/lib/drizzle/schema.js';
import { randomUUID } from 'crypto';
import { and, asc, eq, or, sql } from 'drizzle-orm';
import {
  compareWorldSimulationKeys,
  worldAmountFromDb,
  worldAmountToDb,
  worldLedgerAccountKeyOf,
  worldRevisionFromDb,
  worldRevisionToDb,
} from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationIntegrityError,
  WorldSimulationNotFoundError,
} from './errors.js';

export type WorldStockTransferReason =
  (typeof WORLD_STOCK_TRANSFER_REASONS)[number];
export type WorldLedgerReason = WorldStockTransferReason | 'growth';

/**
 * Runtime catalog externals used by the Baishui living slice. They are added by
 * catalog assembly rather than the hashed seed payload, so their identities can
 * grow without rewriting seed hashes. game-rules rejects ledger entries whose
 * external id is not registered in the catalog.
 */
export const WORLD_LEDGER_EXTERNAL_IDS = {
  cacheStorage: 'asset.world.cache-storage',
  playerBags: 'asset.world.player-bags',
} as const;

export interface WorldLedgerItemResource {
  resourceId: string;
  itemIds: readonly string[];
}

/** Maps content item ids to the single world resource that accounts for them. */
export function worldLedgerItemResourceIndex(
  resources: readonly WorldLedgerItemResource[],
): ReadonlyMap<string, string> {
  const index = new Map<string, string>();
  for (const resource of resources) {
    for (const itemId of resource.itemIds) {
      index.set(itemId, resource.resourceId);
    }
  }
  return index;
}

/**
 * Cache items that also exist in the world ledger. Items absent from the index
 * (the pharmacy tally and gatherer knife) are fixed, non-ledger props.
 */
export function worldLedgerCacheQuantities(
  items: readonly WorldCacheItem[],
  itemResourceIndex: ReadonlyMap<string, string>,
): Array<{ resourceId: string; quantity: string }> {
  return items.flatMap((item) => {
    const resourceId = itemResourceIndex.get(item.itemId);
    return resourceId === undefined
      ? []
      : [{ resourceId, quantity: item.quantity }];
  });
}

export function worldExternalLedgerAccount(
  resourceId: string,
  externalId: string,
): WorldResourceLedgerAccountRef {
  return WorldResourceLedgerAccountRefSchema.parse({
    resourceId,
    account: { kind: 'external', externalId },
  });
}

export interface WorldLedgerMovement {
  entryId?: string;
  worldId: string;
  applicationId: string | null;
  factIndex: number | null;
  worldRevision: number;
  resourceId: string;
  from: WorldResourceLedgerAccountRef;
  to: WorldResourceLedgerAccountRef;
  amount: string;
  reason: WorldLedgerReason;
}

export interface WorldLedgerEntryRow {
  entryId: string;
  worldId: string;
  applicationId: string | null;
  factIndex: number | null;
  worldRevision: number;
  resourceId: string;
  fromAccountKind: WorldLedgerAccountRef['kind'];
  fromAccountKey: string;
  fromAccount: WorldLedgerAccountRef;
  toAccountKind: WorldLedgerAccountRef['kind'];
  toAccountKey: string;
  toAccount: WorldLedgerAccountRef;
  amount: string;
  reason: WorldLedgerReason;
}

type LedgerRow = typeof worldSimulationLedgerEntries.$inferSelect;

function validateMovement(movement: WorldLedgerMovement) {
  const from = WorldResourceLedgerAccountRefSchema.parse(movement.from);
  const to = WorldResourceLedgerAccountRefSchema.parse(movement.to);
  if (
    movement.resourceId !== from.resourceId ||
    from.resourceId !== to.resourceId
  ) {
    throw new Error('Ledger endpoints must share the resource id');
  }
  if (
    worldResourceLedgerAccountKey(from) === worldResourceLedgerAccountKey(to)
  ) {
    throw new Error('Ledger endpoints must be distinct accounts');
  }
  if (from.account.kind === 'burn') {
    throw new Error('A burn account cannot source a ledger entry');
  }
  if (to.account.kind === 'mint') {
    throw new Error('A mint account cannot receive a ledger entry');
  }
  if (from.account.kind === 'mint' && to.account.kind === 'burn') {
    throw new Error('A ledger entry cannot mint directly into burn');
  }
  if (movement.reason === 'growth') {
    if (from.account.kind !== 'mint' || to.account.kind !== 'location') {
      throw new Error('A growth ledger entry must mint into a location stock');
    }
  } else if (!WORLD_STOCK_TRANSFER_REASONS.includes(movement.reason)) {
    throw new Error('Unsupported ledger transfer reason');
  }
  if (movement.applicationId === null) {
    if (movement.factIndex !== null) {
      throw new Error(
        'A ledger entry without an application cannot hold a fact index',
      );
    }
  } else if (
    !Number.isInteger(movement.factIndex) ||
    movement.factIndex === null ||
    movement.factIndex < 0 ||
    movement.factIndex > 255
  ) {
    throw new Error('Ledger factIndex must be between 0 and 255');
  }
  return { from, to, amount: worldAmountToDb(movement.amount) };
}

function toLedgerEntry(row: LedgerRow): WorldLedgerEntryRow {
  return {
    entryId: row.entryId,
    worldId: row.worldId,
    applicationId: row.applicationId ?? null,
    factIndex: row.factIndex ?? null,
    worldRevision: worldRevisionFromDb(row.worldRevision),
    resourceId: row.resourceId,
    fromAccountKind: row.fromAccountKind,
    fromAccountKey: row.fromAccountKey,
    fromAccount: WorldLedgerAccountRefSchema.parse(row.fromAccountRef),
    toAccountKind: row.toAccountKind,
    toAccountKey: row.toAccountKey,
    toAccount: WorldLedgerAccountRefSchema.parse(row.toAccountRef),
    amount: worldAmountFromDb(row.amount),
    reason: row.reason as WorldLedgerReason,
  };
}

function sameMovement(
  row: LedgerRow,
  movement: WorldLedgerMovement,
  validated: ReturnType<typeof validateMovement>,
  entryId: string,
  worldRevision: bigint,
): boolean {
  return (
    row.entryId === entryId &&
    row.worldId === movement.worldId &&
    row.applicationId === movement.applicationId &&
    row.factIndex === movement.factIndex &&
    row.worldRevision === worldRevision &&
    row.resourceId === movement.resourceId &&
    row.fromAccountKey === worldLedgerAccountKeyOf(validated.from.account) &&
    row.toAccountKey === worldLedgerAccountKeyOf(validated.to.account) &&
    row.amount === validated.amount &&
    row.reason === movement.reason
  );
}

/**
 * Append one permanent resource movement. A fact can produce at most one
 * ledger entry; retries must reuse the same entryId and factIndex.
 */
export async function insertLedgerEntry(
  tx: DbTransaction,
  movement: WorldLedgerMovement,
): Promise<string> {
  const validated = validateMovement(movement);
  const entryId = WorldLedgerRefSchema.parse({
    entryId: movement.entryId ?? randomUUID(),
  }).entryId;
  const worldRevision = worldRevisionToDb(movement.worldRevision);
  const [inserted] = await tx
    .insert(worldSimulationLedgerEntries)
    .values({
      entryId,
      worldId: movement.worldId,
      applicationId: movement.applicationId,
      factIndex: movement.factIndex,
      worldRevision,
      resourceId: movement.resourceId,
      fromAccountKind: validated.from.account.kind,
      fromAccountKey: worldLedgerAccountKeyOf(validated.from.account),
      fromAccountRef: validated.from.account,
      toAccountKind: validated.to.account.kind,
      toAccountKey: worldLedgerAccountKeyOf(validated.to.account),
      toAccountRef: validated.to.account,
      amount: validated.amount,
      reason: movement.reason,
    })
    .onConflictDoNothing()
    .returning();
  if (inserted) return inserted.entryId;

  const [existingById] = await tx
    .select()
    .from(worldSimulationLedgerEntries)
    .where(eq(worldSimulationLedgerEntries.entryId, entryId))
    .limit(1);
  if (existingById) {
    if (
      !sameMovement(existingById, movement, validated, entryId, worldRevision)
    ) {
      throw new WorldSimulationConflictError(
        'ledger entry',
        entryId,
        'stored entry differs from the requested movement',
      );
    }
    return existingById.entryId;
  }

  const [existingByFact] =
    movement.applicationId !== null && movement.factIndex !== null
      ? await tx
          .select()
          .from(worldSimulationLedgerEntries)
          .where(
            and(
              eq(
                worldSimulationLedgerEntries.applicationId,
                movement.applicationId,
              ),
              eq(worldSimulationLedgerEntries.factIndex, movement.factIndex),
            ),
          )
          .limit(1)
      : [];
  if (existingByFact) {
    throw new WorldSimulationConflictError(
      'ledger entry',
      `${movement.applicationId}/${movement.factIndex}`,
      'the fact is already bound to a different ledger entry',
    );
  }
  throw new Error('Ledger entry insert was ignored without an existing row');
}

export interface WorldCacheEscrowBackingInput {
  worldId: string;
  worldRevision: number;
  /** Cache id used in integrity errors. */
  backingRef: string;
  sourceActor: WorldActorRef;
  items: readonly { resourceId: string; quantity: string }[];
}

/**
 * Ensures `asset.world.cache-storage` holds the ledger quantity of an available
 * cache. A cache created before escrow existed is backfilled from its source
 * actor only; this helper never mints. The caller must hold the world row lock
 * (and the cache row lock) so the balance check, backfill and later claim or
 * decay stay serialized. Repeating it after a successful backfill is a no-op.
 */
export async function ensureWorldCacheEscrowBacking(
  tx: DbTransaction,
  input: WorldCacheEscrowBackingInput,
): Promise<string[]> {
  const entryIds: string[] = [];
  for (const item of input.items) {
    const escrow = worldExternalLedgerAccount(
      item.resourceId,
      WORLD_LEDGER_EXTERNAL_IDS.cacheStorage,
    );
    const needed = BigInt(item.quantity);
    const escrowed = await getWorldLedgerEndpointBalance(tx, {
      worldId: input.worldId,
      endpoint: escrow,
    });
    if (escrowed >= needed) continue;
    const shortfall = needed - escrowed;
    const source = {
      resourceId: item.resourceId,
      account: { kind: 'actor' as const, actor: input.sourceActor },
    };
    const sourceBalance = await getWorldLedgerEndpointBalance(tx, {
      worldId: input.worldId,
      endpoint: source,
    });
    if (sourceBalance < shortfall) {
      throw new WorldSimulationIntegrityError(
        'cache escrow',
        input.backingRef,
        `the cache is short ${formatWorldAmount(shortfall)} ${item.resourceId} in escrow and its source actor holds ${formatWorldAmount(sourceBalance)}; reset the local world-simulation demo rows and bootstrap again instead of minting`,
      );
    }
    entryIds.push(
      await insertLedgerEntry(tx, {
        worldId: input.worldId,
        applicationId: null,
        factIndex: null,
        worldRevision: input.worldRevision,
        resourceId: item.resourceId,
        from: source,
        to: escrow,
        amount: formatWorldAmount(shortfall),
        reason: 'other',
      }),
    );
  }
  return entryIds;
}

export async function listLedgerEntries(
  executor: DbExecutor,
  worldId: string,
  filter: {
    applicationId?: string;
    resourceId?: string;
    accountKey?: string;
    limit?: number;
  } = {},
): Promise<WorldLedgerEntryRow[]> {
  const limit = Math.min(Math.max(filter.limit ?? 100, 1), 1000);
  const rows = await executor
    .select()
    .from(worldSimulationLedgerEntries)
    .where(
      and(
        eq(worldSimulationLedgerEntries.worldId, worldId),
        filter.applicationId
          ? eq(worldSimulationLedgerEntries.applicationId, filter.applicationId)
          : undefined,
        filter.resourceId
          ? eq(worldSimulationLedgerEntries.resourceId, filter.resourceId)
          : undefined,
        filter.accountKey
          ? or(
              eq(
                worldSimulationLedgerEntries.fromAccountKey,
                filter.accountKey,
              ),
              eq(worldSimulationLedgerEntries.toAccountKey, filter.accountKey),
            )
          : undefined,
      ),
    )
    .orderBy(
      asc(worldSimulationLedgerEntries.worldRevision),
      asc(worldSimulationLedgerEntries.factIndex),
      asc(worldSimulationLedgerEntries.entryId),
    )
    .limit(limit);
  return rows.map(toLedgerEntry);
}

/**
 * Folds one resource's movements for an account. `accountKey` is the
 * `worldLedgerAccountKey` form (for example `external:asset.world.player-bags`)
 * and deliberately excludes the resource id stored in `resourceId`.
 */
export async function getLedgerAccountBalance(
  executor: DbExecutor,
  input: {
    worldId: string;
    resourceId: string;
    accountKey: string;
  },
): Promise<string> {
  const [row] = await executor
    .select({
      balance:
        sql<string>`COALESCE(SUM(CASE WHEN ${worldSimulationLedgerEntries.fromAccountKey} = ${input.accountKey} THEN -${worldSimulationLedgerEntries.amount} WHEN ${worldSimulationLedgerEntries.toAccountKey} = ${input.accountKey} THEN ${worldSimulationLedgerEntries.amount} ELSE 0 END), 0)`.mapWith(
          String,
        ),
    })
    .from(worldSimulationLedgerEntries)
    .where(
      and(
        eq(worldSimulationLedgerEntries.worldId, input.worldId),
        eq(worldSimulationLedgerEntries.resourceId, input.resourceId),
        or(
          eq(worldSimulationLedgerEntries.fromAccountKey, input.accountKey),
          eq(worldSimulationLedgerEntries.toAccountKey, input.accountKey),
        ),
      ),
    );
  return row?.balance ?? '0';
}

/** Folded balance of one registered endpoint (resource + account). */
export async function getWorldLedgerEndpointBalance(
  executor: DbExecutor,
  input: { worldId: string; endpoint: WorldResourceLedgerAccountRef },
): Promise<bigint> {
  const balance = await getLedgerAccountBalance(executor, {
    worldId: input.worldId,
    resourceId: input.endpoint.resourceId,
    accountKey: worldLedgerAccountKey(input.endpoint.account),
  });
  return BigInt(balance);
}

export async function readLedgerEntryOrThrow(
  executor: DbExecutor,
  entryId: string,
): Promise<WorldLedgerEntryRow> {
  const [row] = await executor
    .select()
    .from(worldSimulationLedgerEntries)
    .where(eq(worldSimulationLedgerEntries.entryId, entryId))
    .limit(1);
  if (!row) {
    throw new WorldSimulationNotFoundError('ledger entry', entryId);
  }
  return toLedgerEntry(row);
}

function accountHoldsBalance(account: WorldLedgerAccountRef): boolean {
  return (
    account.kind === 'actor' ||
    account.kind === 'escrow' ||
    account.kind === 'external'
  );
}

/**
 * Reconstructs every resource account balance from permanent ledger entries.
 * Location stocks are read from their stock rows; mint and burn are not
 * balances. Accounts with a zero net balance still appear when they have
 * history, so the result is stable across replays.
 */
export async function listLedgerBalances(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldSimulationLedgerBalanceV1[]> {
  const rows = await executor
    .select()
    .from(worldSimulationLedgerEntries)
    .where(eq(worldSimulationLedgerEntries.worldId, worldId))
    .orderBy(
      asc(worldSimulationLedgerEntries.resourceId),
      asc(worldSimulationLedgerEntries.worldRevision),
      asc(worldSimulationLedgerEntries.factIndex),
      asc(worldSimulationLedgerEntries.entryId),
    );

  const balances = new Map<
    string,
    { endpoint: WorldResourceLedgerAccountRef; amount: bigint }
  >();
  const apply = (
    endpoint: WorldResourceLedgerAccountRef,
    delta: bigint,
  ): void => {
    if (!accountHoldsBalance(endpoint.account)) return;
    const key = worldResourceLedgerAccountKey(endpoint);
    const current = balances.get(key);
    balances.set(key, {
      endpoint,
      amount: (current?.amount ?? 0n) + delta,
    });
  };

  for (const row of rows) {
    const from = WorldResourceLedgerAccountRefSchema.parse({
      resourceId: row.resourceId,
      account: WorldLedgerAccountRefSchema.parse(row.fromAccountRef),
    });
    const to = WorldResourceLedgerAccountRefSchema.parse({
      resourceId: row.resourceId,
      account: WorldLedgerAccountRefSchema.parse(row.toAccountRef),
    });
    const amount = row.amount;
    apply(from, -amount);
    apply(to, amount);
  }

  return [...balances.entries()]
    .sort(([left], [right]) => compareWorldSimulationKeys(left, right))
    .map(([key, balance]) => {
      if (balance.amount < 0n) {
        throw new WorldSimulationIntegrityError(
          'ledger balance',
          key,
          'permanent entries fold to a negative balance',
        );
      }
      return WorldSimulationLedgerBalanceV1Schema.parse({
        version: 1,
        endpoint: balance.endpoint,
        amount: worldAmountFromDb(balance.amount),
      });
    });
}
