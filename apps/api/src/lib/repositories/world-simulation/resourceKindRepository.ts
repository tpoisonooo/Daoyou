import {
  WorldResourceKindV1Schema,
  WorldWorldIdSchema,
  canonicalizeWorldSimulationJson,
  type WorldResourceKindV1,
} from '@daoyou/game-domain/world-simulation';
import type { DbExecutor } from '@server/lib/drizzle/db.js';
import { worldSimulationResourceKinds } from '@server/lib/drizzle/schema.js';
import { and, asc, eq } from 'drizzle-orm';
import { worldAmountFromDb, worldAmountToDb } from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationIntegrityError,
} from './errors.js';

type ResourceKindRow = typeof worldSimulationResourceKinds.$inferSelect;

function resourceKindFromColumns(row: ResourceKindRow): WorldResourceKindV1 {
  if (row.modelVersion !== 1) {
    throw new WorldSimulationIntegrityError(
      'resource kind',
      `${row.worldId}/${row.resourceId}`,
      `unsupported stored model version ${row.modelVersion}`,
    );
  }
  return WorldResourceKindV1Schema.parse({
    version: row.modelVersion,
    resourceId: row.resourceId,
    displayName: row.displayName,
    accounting: row.accounting,
    unit: row.unit,
    divisible: row.divisible,
    stackable: row.stackable,
    transferable: row.transferable,
    naturallyGrowing: row.naturallyGrowing,
    destructible: row.destructible,
    maxAmount: worldAmountFromDb(row.maxAmount),
  });
}

function toResourceKind(row: ResourceKindRow): WorldResourceKindV1 {
  const definition = WorldResourceKindV1Schema.safeParse(row.definition);
  if (!definition.success) {
    const issue = definition.error.issues[0];
    const path = issue?.path.join('.') ?? '';
    throw new WorldSimulationIntegrityError(
      'resource kind',
      `${row.worldId}/${row.resourceId}`,
      `stored definition JSON is invalid${path ? ` at ${path}` : ''}: ${issue?.message ?? 'unknown issue'}`,
    );
  }
  const fromColumns = resourceKindFromColumns(row);
  if (
    canonicalizeWorldSimulationJson(definition.data) !==
    canonicalizeWorldSimulationJson(fromColumns)
  ) {
    throw new WorldSimulationIntegrityError(
      'resource kind',
      `${row.worldId}/${row.resourceId}`,
      'stored definition JSON disagrees with the scalar resource columns',
    );
  }
  return definition.data;
}

export async function getResourceKind(
  executor: DbExecutor,
  worldId: string,
  resourceId: string,
): Promise<WorldResourceKindV1 | null> {
  const [row] = await executor
    .select()
    .from(worldSimulationResourceKinds)
    .where(
      and(
        eq(worldSimulationResourceKinds.worldId, worldId),
        eq(worldSimulationResourceKinds.resourceId, resourceId),
      ),
    )
    .limit(1);
  return row ? toResourceKind(row) : null;
}

export async function listResourceKinds(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldResourceKindV1[]> {
  const rows = await executor
    .select()
    .from(worldSimulationResourceKinds)
    .where(eq(worldSimulationResourceKinds.worldId, worldId))
    .orderBy(asc(worldSimulationResourceKinds.resourceId));
  return rows.map(toResourceKind);
}

/** Seed insert; duplicate resource identities must describe the same kind. */
export async function insertResourceKindIfAbsent(
  executor: DbExecutor,
  worldId: string,
  definition: WorldResourceKindV1,
): Promise<{ created: boolean; kind: WorldResourceKindV1 }> {
  WorldWorldIdSchema.parse(worldId);
  const parsed = WorldResourceKindV1Schema.parse(definition);
  const [inserted] = await executor
    .insert(worldSimulationResourceKinds)
    .values({
      worldId,
      resourceId: parsed.resourceId,
      displayName: parsed.displayName,
      accounting: parsed.accounting,
      unit: parsed.unit,
      divisible: parsed.divisible,
      stackable: parsed.stackable,
      transferable: parsed.transferable,
      naturallyGrowing: parsed.naturallyGrowing,
      destructible: parsed.destructible,
      maxAmount: worldAmountToDb(parsed.maxAmount),
      definition: parsed,
      modelVersion: parsed.version,
    })
    .onConflictDoNothing({
      target: [
        worldSimulationResourceKinds.worldId,
        worldSimulationResourceKinds.resourceId,
      ],
    })
    .returning();
  if (inserted) return { created: true, kind: toResourceKind(inserted) };

  const existing = await getResourceKind(executor, worldId, parsed.resourceId);
  if (!existing) {
    throw new Error('Resource kind insert was ignored without an existing row');
  }
  if (
    canonicalizeWorldSimulationJson(existing) !==
    canonicalizeWorldSimulationJson(parsed)
  ) {
    throw new WorldSimulationConflictError(
      'resource kind',
      `${worldId}/${parsed.resourceId}`,
      'stored resource kind differs from the seed',
    );
  }
  return { created: false, kind: existing };
}
