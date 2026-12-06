import { z } from 'zod';

import { WorldPositiveAmountSchema } from './amounts.js';
import {
  WorldActorRefSchema,
  WorldLocationRefSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldWorldIdSchema,
} from './identity.js';

export const WORLD_CACHE_STATUS_VALUES = [
  'available',
  'claimed',
  'decayed',
] as const;

export const WORLD_CACHE_DECAY_REASONS = [
  'unclaimed-timeout',
  'spoiled',
  'scattered',
] as const;

export const WorldCacheItemSchema = z.strictObject({
  itemId: WorldStableIdSchema,
  quantity: WorldPositiveAmountSchema,
});

export const WorldCacheV1Schema = z
  .strictObject({
    version: z.literal(1),
    worldId: WorldWorldIdSchema,
    cacheId: WorldStableIdSchema,
    location: WorldLocationRefSchema,
    sourceActor: WorldActorRefSchema,
    items: z.array(WorldCacheItemSchema).min(1).max(64),
    status: z.enum(WORLD_CACHE_STATUS_VALUES),
    claimedBy: WorldActorRefSchema.optional(),
    revision: WorldRevisionSchema,
  })
  .superRefine((cache, ctx) => {
    if (cache.status === 'claimed') {
      if (!cache.claimedBy) {
        ctx.addIssue({
          code: 'custom',
          message: 'A claimed cache requires claimedBy',
          path: ['claimedBy'],
        });
      }
      return;
    }
    if (cache.claimedBy) {
      ctx.addIssue({
        code: 'custom',
        message: 'Only a claimed cache can record claimedBy',
        path: ['claimedBy'],
      });
    }
  });

export type WorldCacheItem = z.infer<typeof WorldCacheItemSchema>;
export type WorldCacheV1 = z.infer<typeof WorldCacheV1Schema>;
