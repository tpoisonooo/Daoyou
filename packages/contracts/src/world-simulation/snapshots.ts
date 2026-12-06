import {
  WorldCacheV1Schema,
  WorldLocationStockV1Schema,
  WorldNpcStateV1Schema,
  WorldPopulationCohortV1Schema,
  WorldStateV1Schema,
  WorldWorldIdSchema,
  worldStockKey,
} from '@daoyou/game-domain/world-simulation';
import { z } from 'zod';

import {
  WORLD_SIMULATION_MAX_SNAPSHOT_CACHES,
  WORLD_SIMULATION_MAX_SNAPSHOT_NPCS,
  WORLD_SIMULATION_MAX_SNAPSHOT_POPULATIONS,
  WORLD_SIMULATION_MAX_SNAPSHOT_STOCKS,
} from './bounds.js';
import { WORLD_SIMULATION_CONTRACT_VERSION } from './subjects.js';

export const WorldSimulationSnapshotV1Schema = z
  .strictObject({
    version: z.literal(WORLD_SIMULATION_CONTRACT_VERSION),
    kind: z.literal('world.simulation.snapshot'),
    worldId: WorldWorldIdSchema,
    world: WorldStateV1Schema,
    stocks: z
      .array(WorldLocationStockV1Schema)
      .max(WORLD_SIMULATION_MAX_SNAPSHOT_STOCKS),
    populations: z
      .array(WorldPopulationCohortV1Schema)
      .max(WORLD_SIMULATION_MAX_SNAPSHOT_POPULATIONS),
    caches: z
      .array(WorldCacheV1Schema)
      .max(WORLD_SIMULATION_MAX_SNAPSHOT_CACHES),
    npcs: z
      .array(WorldNpcStateV1Schema)
      .max(WORLD_SIMULATION_MAX_SNAPSHOT_NPCS),
    generatedAt: z.iso.datetime({ offset: true }),
  })
  .superRefine((snapshot, ctx) => {
    if (snapshot.world.worldId !== snapshot.worldId) {
      ctx.addIssue({
        code: 'custom',
        message: 'The world state belongs to another world',
        path: ['world', 'worldId'],
      });
    }

    const stockKeys = new Set<string>();
    snapshot.stocks.forEach((stock, index) => {
      if (stock.worldId !== snapshot.worldId) {
        ctx.addIssue({
          code: 'custom',
          message: 'The stock belongs to another world',
          path: ['stocks', index, 'worldId'],
        });
      }
      if (stock.lastSettledTick > snapshot.world.tick) {
        ctx.addIssue({
          code: 'custom',
          message: 'Stock settlement cannot be newer than the world tick',
          path: ['stocks', index, 'lastSettledTick'],
        });
      }
      const key = worldStockKey(stock.stock);
      if (stockKeys.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Snapshot stocks must be unique per location and resource',
          path: ['stocks', index, 'stock'],
        });
      }
      stockKeys.add(key);
    });

    const cohortIds = new Set<string>();
    snapshot.populations.forEach((cohort, index) => {
      if (cohort.worldId !== snapshot.worldId) {
        ctx.addIssue({
          code: 'custom',
          message: 'The cohort belongs to another world',
          path: ['populations', index, 'worldId'],
        });
      }
      const cohortId = cohort.cohort.cohortId;
      if (cohortIds.has(cohortId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Snapshot cohorts must be unique',
          path: ['populations', index, 'cohort', 'cohortId'],
        });
      }
      cohortIds.add(cohortId);
    });

    const cacheIds = new Set<string>();
    snapshot.caches.forEach((cache, index) => {
      if (cache.worldId !== snapshot.worldId) {
        ctx.addIssue({
          code: 'custom',
          message: 'The cache belongs to another world',
          path: ['caches', index, 'worldId'],
        });
      }
      if (cacheIds.has(cache.cacheId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Snapshot caches must be unique',
          path: ['caches', index, 'cacheId'],
        });
      }
      cacheIds.add(cache.cacheId);
    });

    const npcIds = new Set<string>();
    snapshot.npcs.forEach((npc, index) => {
      if (npc.worldId !== snapshot.worldId) {
        ctx.addIssue({
          code: 'custom',
          message: 'The NPC belongs to another world',
          path: ['npcs', index, 'worldId'],
        });
      }
      if (npcIds.has(npc.npc.id)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Snapshot NPCs must be unique',
          path: ['npcs', index, 'npc', 'id'],
        });
      }
      npcIds.add(npc.npc.id);
    });
  });

export type WorldSimulationSnapshotV1 = z.infer<
  typeof WorldSimulationSnapshotV1Schema
>;

export function parseWorldSimulationSnapshot(
  input: unknown,
): WorldSimulationSnapshotV1 {
  return WorldSimulationSnapshotV1Schema.parse(input);
}
