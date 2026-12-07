import {
  WorldNpcActorRefSchema,
  WorldPlayerActorRefSchema,
  WorldStableIdSchema,
  WorldWorldIdSchema,
  type WorldCacheV1,
  type WorldNpcActorRef,
  type WorldNpcPlayerRelationV1,
} from '@daoyou/game-domain/world-simulation';
import type { DbExecutor } from '@server/lib/drizzle/db.js';
import { runDbTasks } from '@server/lib/drizzle/db.js';
import {
  worldSimulationCaches,
  worldSimulationNpcPlayerRelations,
  worldSimulationPlayerDiscoveries,
} from '@server/lib/drizzle/schema.js';
import { and, asc, eq } from 'drizzle-orm';
import { toWorldNpcPlayerRelation } from './actorRepository.js';
import { toWorldCache } from './cacheRepository.js';
import { worldActorKeyOf } from './codec.js';
import {
  listWorldPlayerActions,
  type WorldPlayerActionV1,
} from './playerActionRepository.js';
import {
  listWorldPlayerDiscoveries,
  toWorldPlayerDiscovery,
  type WorldPlayerDiscoveryV1,
} from './playerDiscoveryRepository.js';

export interface WorldPlayerCacheViewV1 {
  cache: WorldCacheV1;
  discovery: WorldPlayerDiscoveryV1;
}

export interface WorldPlayerStateViewV1 {
  discoveries: WorldPlayerDiscoveryV1[];
  caches: WorldPlayerCacheViewV1[];
  relations: WorldNpcPlayerRelationV1[];
  actions: WorldPlayerActionV1[];
}

function playerRef(playerId: string) {
  return WorldPlayerActorRefSchema.parse({ kind: 'player', id: playerId });
}

/**
 * Only caches discovered by this player join into the view. Undiscovered,
 * another player's discoveries and other players' claim identities never
 * appear in the player-scoped read.
 */
export async function getWorldPlayerCacheView(
  executor: DbExecutor,
  worldId: string,
  playerId: string,
  cacheId: string,
): Promise<WorldPlayerCacheViewV1 | null> {
  const world = WorldWorldIdSchema.parse(worldId);
  const player = playerRef(playerId);
  const cache = WorldStableIdSchema.parse(cacheId);
  const [row] = await executor
    .select({
      cache: worldSimulationCaches,
      discovery: worldSimulationPlayerDiscoveries,
    })
    .from(worldSimulationPlayerDiscoveries)
    .innerJoin(
      worldSimulationCaches,
      and(
        eq(
          worldSimulationCaches.worldId,
          worldSimulationPlayerDiscoveries.worldId,
        ),
        eq(
          worldSimulationCaches.cacheId,
          worldSimulationPlayerDiscoveries.subjectId,
        ),
      ),
    )
    .where(
      and(
        eq(worldSimulationPlayerDiscoveries.worldId, world),
        eq(worldSimulationPlayerDiscoveries.playerId, player.id),
        eq(worldSimulationPlayerDiscoveries.subjectKind, 'cache'),
        eq(worldSimulationPlayerDiscoveries.subjectId, cache),
      ),
    )
    .limit(1);
  return row
    ? {
        cache: toWorldCache(row.cache),
        discovery: toWorldPlayerDiscovery(row.discovery),
      }
    : null;
}

export async function listWorldPlayerCacheViews(
  executor: DbExecutor,
  worldId: string,
  playerId: string,
): Promise<WorldPlayerCacheViewV1[]> {
  const world = WorldWorldIdSchema.parse(worldId);
  const player = playerRef(playerId);
  const rows = await executor
    .select({
      cache: worldSimulationCaches,
      discovery: worldSimulationPlayerDiscoveries,
    })
    .from(worldSimulationPlayerDiscoveries)
    .innerJoin(
      worldSimulationCaches,
      and(
        eq(
          worldSimulationCaches.worldId,
          worldSimulationPlayerDiscoveries.worldId,
        ),
        eq(
          worldSimulationCaches.cacheId,
          worldSimulationPlayerDiscoveries.subjectId,
        ),
      ),
    )
    .where(
      and(
        eq(worldSimulationPlayerDiscoveries.worldId, world),
        eq(worldSimulationPlayerDiscoveries.playerId, player.id),
        eq(worldSimulationPlayerDiscoveries.subjectKind, 'cache'),
      ),
    )
    .orderBy(asc(worldSimulationCaches.cacheId));
  return rows.map((row) => ({
    cache: toWorldCache(row.cache),
    discovery: toWorldPlayerDiscovery(row.discovery),
  }));
}

export async function getWorldPlayerNpcRelation(
  executor: DbExecutor,
  worldId: string,
  playerId: string,
  npc: WorldNpcActorRef,
): Promise<WorldNpcPlayerRelationV1 | null> {
  const world = WorldWorldIdSchema.parse(worldId);
  const player = playerRef(playerId);
  const parsedNpc = WorldNpcActorRefSchema.parse(npc);
  const [row] = await executor
    .select()
    .from(worldSimulationNpcPlayerRelations)
    .where(
      and(
        eq(worldSimulationNpcPlayerRelations.worldId, world),
        eq(
          worldSimulationNpcPlayerRelations.npcActorKey,
          worldActorKeyOf(parsedNpc),
        ),
        eq(worldSimulationNpcPlayerRelations.playerId, player.id),
      ),
    )
    .limit(1);
  return row ? toWorldNpcPlayerRelation(row) : null;
}

export async function listWorldPlayerNpcRelations(
  executor: DbExecutor,
  worldId: string,
  playerId: string,
): Promise<WorldNpcPlayerRelationV1[]> {
  const world = WorldWorldIdSchema.parse(worldId);
  const player = playerRef(playerId);
  const rows = await executor
    .select()
    .from(worldSimulationNpcPlayerRelations)
    .where(
      and(
        eq(worldSimulationNpcPlayerRelations.worldId, world),
        eq(worldSimulationNpcPlayerRelations.playerId, player.id),
      ),
    )
    .orderBy(asc(worldSimulationNpcPlayerRelations.npcActorKey));
  return rows.map(toWorldNpcPlayerRelation);
}

/** One deterministic player-scoped read: discoveries, visible caches, relations, actions. */
export async function readWorldPlayerStateView(
  executor: DbExecutor,
  worldId: string,
  playerId: string,
): Promise<WorldPlayerStateViewV1> {
  const [discoveries, caches, relations, actions] = await runDbTasks(executor, [
    () => listWorldPlayerDiscoveries(executor, worldId, playerId),
    () => listWorldPlayerCacheViews(executor, worldId, playerId),
    () => listWorldPlayerNpcRelations(executor, worldId, playerId),
    () => listWorldPlayerActions(executor, worldId, playerId),
  ]);
  return { discoveries, caches, relations, actions };
}
