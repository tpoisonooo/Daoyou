import {
  WorldLocationRefSchema,
  WorldWorldIdSchema,
  canonicalizeWorldSimulationJson,
  type WorldLocationRef,
} from '@daoyou/game-domain/world-simulation';
import type { DbExecutor } from '@server/lib/drizzle/db.js';
import { worldSimulationLocations } from '@server/lib/drizzle/schema.js';
import { and, asc, eq } from 'drizzle-orm';
import { worldLocationKeyOf } from './codec.js';
import { WorldSimulationConflictError } from './errors.js';

export async function getLocation(
  executor: DbExecutor,
  worldId: string,
  location: WorldLocationRef,
): Promise<WorldLocationRef | null> {
  const parsed = WorldLocationRefSchema.parse(location);
  const [row] = await executor
    .select()
    .from(worldSimulationLocations)
    .where(
      and(
        eq(worldSimulationLocations.worldId, worldId),
        eq(
          worldSimulationLocations.locationKey,
          worldLocationKeyOf(parsed),
        ),
      ),
    )
    .limit(1);
  return row ? WorldLocationRefSchema.parse(row.location) : null;
}

export async function listLocations(
  executor: DbExecutor,
  worldId: string,
): Promise<WorldLocationRef[]> {
  const rows = await executor
    .select({ location: worldSimulationLocations.location })
    .from(worldSimulationLocations)
    .where(eq(worldSimulationLocations.worldId, worldId))
    .orderBy(asc(worldSimulationLocations.locationKey));
  return rows.map((row) => WorldLocationRefSchema.parse(row.location));
}

/** Seed insert making the stable location key a real identity. */
export async function insertLocationIfAbsent(
  executor: DbExecutor,
  worldId: string,
  location: WorldLocationRef,
): Promise<{ created: boolean; location: WorldLocationRef }> {
  WorldWorldIdSchema.parse(worldId);
  const parsed = WorldLocationRefSchema.parse(location);
  const locationKey = worldLocationKeyOf(parsed);
  const area = parsed.kind === 'area' ? parsed : null;
  const [inserted] = await executor
    .insert(worldSimulationLocations)
    .values({
      worldId,
      locationKey,
      kind: parsed.kind,
      areaId: area?.areaId ?? null,
      placeId: area?.placeId ?? null,
      nodeId: parsed.kind === 'node' ? parsed.nodeId : null,
      location: parsed,
    })
    .onConflictDoNothing({
      target: [
        worldSimulationLocations.worldId,
        worldSimulationLocations.locationKey,
      ],
    })
    .returning();
  if (inserted) {
    return {
      created: true,
      location: WorldLocationRefSchema.parse(inserted.location),
    };
  }

  const existing = await getLocation(executor, worldId, parsed);
  if (!existing) {
    throw new Error('Location insert was ignored without an existing row');
  }
  if (
    canonicalizeWorldSimulationJson(existing) !==
    canonicalizeWorldSimulationJson(parsed)
  ) {
    throw new WorldSimulationConflictError(
      'location',
      `${worldId}/${locationKey}`,
      'stored location differs from the seed',
    );
  }
  return { created: false, location: existing };
}
