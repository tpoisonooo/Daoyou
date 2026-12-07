import {
  WorldLocationStockV1Schema,
  WorldStockRefSchema,
  type WorldLocationStockV1,
  type WorldLocationRef,
  type WorldStockRef,
} from '@daoyou/game-domain/world-simulation';
import type {
  DbExecutor,
  DbTransaction,
} from '@server/lib/drizzle/db.js';
import { worldSimulationLocationStocks } from '@server/lib/drizzle/schema.js';
import { and, eq } from 'drizzle-orm';
import {
  worldAmountFromDb,
  worldAmountToDb,
  worldLocationKeyOf,
  worldRevisionFromDb,
  worldRevisionToDb,
  worldTickFromDb,
  worldTickToDb,
} from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationNotFoundError,
} from './errors.js';

type StockRow = typeof worldSimulationLocationStocks.$inferSelect;

function toLocationStock(row: StockRow): WorldLocationStockV1 {
  return WorldLocationStockV1Schema.parse({
    version: 1,
    worldId: row.worldId,
    stock: {
      location: row.location,
      resourceId: row.resourceId,
    },
    amount: worldAmountFromDb(row.amount),
    capacity: worldAmountFromDb(row.capacity),
    revision: worldRevisionFromDb(row.revision),
    lastSettledTick: worldTickFromDb(row.lastSettledTick),
  });
}

function stockPredicate(worldId: string, stock: WorldStockRef) {
  return and(
    eq(worldSimulationLocationStocks.worldId, worldId),
    eq(
      worldSimulationLocationStocks.locationKey,
      worldLocationKeyOf(stock.location),
    ),
    eq(worldSimulationLocationStocks.resourceId, stock.resourceId),
  );
}

export async function getLocationStock(
  executor: DbExecutor,
  worldId: string,
  stock: WorldStockRef,
): Promise<WorldLocationStockV1 | null> {
  const parsed = WorldStockRefSchema.parse(stock);
  const [row] = await executor
    .select()
    .from(worldSimulationLocationStocks)
    .where(stockPredicate(worldId, parsed))
    .limit(1);
  return row ? toLocationStock(row) : null;
}

export async function listLocationStocks(
  executor: DbExecutor,
  worldId: string,
  location?: WorldLocationRef,
): Promise<WorldLocationStockV1[]> {
  const rows = await executor
    .select()
    .from(worldSimulationLocationStocks)
    .where(
      location
        ? and(
            eq(worldSimulationLocationStocks.worldId, worldId),
            eq(
              worldSimulationLocationStocks.locationKey,
              worldLocationKeyOf(location),
            ),
          )
        : eq(worldSimulationLocationStocks.worldId, worldId),
    )
    .orderBy(
      worldSimulationLocationStocks.locationKey,
      worldSimulationLocationStocks.resourceId,
    );
  return rows.map(toLocationStock);
}

/** Seed insert; a duplicate stock identity is a no-op, not a second stock. */
export async function insertLocationStockIfAbsent(
  executor: DbExecutor,
  stock: WorldLocationStockV1,
): Promise<{ created: boolean; stock: WorldLocationStockV1 }> {
  const parsed = WorldLocationStockV1Schema.parse(stock);
  const [inserted] = await executor
    .insert(worldSimulationLocationStocks)
    .values({
      worldId: parsed.worldId,
      locationKey: worldLocationKeyOf(parsed.stock.location),
      location: parsed.stock.location,
      resourceId: parsed.stock.resourceId,
      amount: worldAmountToDb(parsed.amount),
      capacity: worldAmountToDb(parsed.capacity),
      revision: worldRevisionToDb(parsed.revision),
      lastSettledTick: worldTickToDb(parsed.lastSettledTick),
      modelVersion: parsed.version,
    })
    .onConflictDoNothing({
      target: [
        worldSimulationLocationStocks.worldId,
        worldSimulationLocationStocks.locationKey,
        worldSimulationLocationStocks.resourceId,
      ],
    })
    .returning();
  if (inserted) return { created: true, stock: toLocationStock(inserted) };

  const existing = await getLocationStock(
    executor,
    parsed.worldId,
    parsed.stock,
  );
  if (!existing) {
    throw new Error('Location stock insert was ignored without an existing row');
  }
  return { created: false, stock: existing };
}

export async function lockLocationStock(
  tx: DbTransaction,
  worldId: string,
  stock: WorldStockRef,
): Promise<WorldLocationStockV1> {
  const parsed = WorldStockRefSchema.parse(stock);
  const [row] = await tx
    .select()
    .from(worldSimulationLocationStocks)
    .where(stockPredicate(worldId, parsed))
    .for('update')
    .limit(1);
  if (!row) {
    throw new WorldSimulationNotFoundError(
      'location stock',
      `${worldId}/${parsed.resourceId}`,
    );
  }
  return toLocationStock(row);
}

/**
 * Exact-target CAS update. The caller writes the reducer's final revision once
 * per entity and application; a missing row or stale revision rolls back.
 */
export async function updateLocationStockCas(
  tx: DbTransaction,
  input: {
    worldId: string;
    stock: WorldStockRef;
    expectedRevision: number;
    revision: number;
    amount: string;
    capacity: string;
    lastSettledTick: number;
  },
): Promise<WorldLocationStockV1> {
  if (input.revision !== input.expectedRevision + 1) {
    throw new Error('Stock delta must advance the revision exactly once');
  }
  const parsed = WorldStockRefSchema.parse(input.stock);
  const [row] = await tx
    .update(worldSimulationLocationStocks)
    .set({
      amount: worldAmountToDb(input.amount),
      capacity: worldAmountToDb(input.capacity),
      revision: worldRevisionToDb(input.revision),
      lastSettledTick: worldTickToDb(input.lastSettledTick),
      updatedAt: new Date(),
    })
    .where(
      and(
        stockPredicate(input.worldId, parsed),
        eq(
          worldSimulationLocationStocks.revision,
          worldRevisionToDb(input.expectedRevision),
        ),
      ),
    )
    .returning();
  if (!row) {
    throw new WorldSimulationConflictError(
      'location stock',
      `${input.worldId}/${worldLocationKeyOf(parsed.location)}/${parsed.resourceId}`,
      'expected revision no longer matches the stored stock',
    );
  }
  return toLocationStock(row);
}
