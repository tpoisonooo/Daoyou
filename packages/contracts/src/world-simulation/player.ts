import type { PlayerStateMutationResponse } from '../player.js';
import {
  WORLD_CACHE_STATUS_VALUES,
  WORLD_NPC_STATUS_VALUES,
  WorldAmountSchema,
  WorldRelationScoresSchema,
  WorldResourceIdSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldTickSchema,
  WorldWorldIdSchema,
} from '@daoyou/game-domain/world-simulation';
import { z } from 'zod';

/** First player slice: the three existing Baishui waterway places. */
export const WORLD_PLAYER_PLACE_IDS = [
  'foothill-pavilion',
  'baishui-ferry',
  'baishui-town',
] as const;

export const WorldPlayerPlaceIdSchema = z.enum(WORLD_PLAYER_PLACE_IDS);

export type WorldPlayerPlaceId = z.infer<typeof WorldPlayerPlaceIdSchema>;

export const WORLD_PLAYER_VIEW_VERSION = 1 as const;

export const WORLD_PLAYER_ERROR_CODES = [
  'WORLD_STALE_REVISION',
  'WORLD_CACHE_CLAIMED',
  'WORLD_CACHE_NOT_FOUND',
  'WORLD_CACHE_NOT_DISCOVERED',
  'WORLD_CACHE_SILENT',
  'WORLD_INVENTORY_FULL',
  'WORLD_UNSUPPORTED_ITEM',
  'WORLD_INSUFFICIENT_STOCK',
  'WORLD_HARVEST_UNAVAILABLE',
  'WORLD_ACTION_CONFLICT',
  'WORLD_NOT_SEEDED',
  'WORLD_TERMINAL_REJECTED',
] as const;

export type WorldPlayerErrorCode = (typeof WORLD_PLAYER_ERROR_CODES)[number];

/**
 * A read-only reference to where a world NPC is. The player slice only opens
 * the three Baishui places above, but Ahe may still be at an outside location
 * such as the upstream village ferry.
 */
export const WorldPlayerPlaceRefV1Schema = z.strictObject({
  placeId: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  displayName: z.string().trim().min(1).max(64),
});

export type WorldPlayerPlaceRefV1 = z.infer<
  typeof WorldPlayerPlaceRefV1Schema
>;

export const WorldPlayerStockViewV1Schema = z
  .strictObject({
    version: z.literal(1),
    resourceId: WorldResourceIdSchema,
    displayName: z.string().trim().min(1).max(64),
    amount: WorldAmountSchema,
    capacity: WorldAmountSchema,
    revision: WorldRevisionSchema,
    recoverThresholdPercent: z.number().int().min(0).max(100).optional(),
  })
  .superRefine((stock, ctx) => {
    if (BigInt(stock.amount) > BigInt(stock.capacity)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Stock amount cannot exceed capacity',
        path: ['amount'],
      });
    }
  });

export type WorldPlayerStockViewV1 = z.infer<
  typeof WorldPlayerStockViewV1Schema
>;

export const WorldPlayerPopulationViewV1Schema = z
  .strictObject({
    version: z.literal(1),
    cohortId: WorldStableIdSchema,
    displayName: z.string().trim().min(1).max(64),
    size: WorldAmountSchema,
    capacity: WorldAmountSchema,
    revision: WorldRevisionSchema,
  })
  .superRefine((cohort, ctx) => {
    if (BigInt(cohort.size) > BigInt(cohort.capacity)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Population size cannot exceed capacity',
        path: ['size'],
      });
    }
  });

export type WorldPlayerPopulationViewV1 = z.infer<
  typeof WorldPlayerPopulationViewV1Schema
>;

/** Only the requesting player's own relation; other players never appear. */
export const WorldPlayerRelationViewV1Schema = z
  .strictObject({
    version: z.literal(1),
    persisted: z.boolean(),
    scores: WorldRelationScoresSchema,
    revision: WorldRevisionSchema,
  })
  .superRefine((relation, ctx) => {
    if (relation.persisted && relation.revision < 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'A persisted relation must have a positive revision',
        path: ['revision'],
      });
    }
    if (!relation.persisted && relation.revision !== 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'A transient relation must use revision 0',
        path: ['revision'],
      });
    }
  });

export type WorldPlayerRelationViewV1 = z.infer<
  typeof WorldPlayerRelationViewV1Schema
>;

export const WorldPlayerAheViewV1Schema = z.strictObject({
  version: z.literal(1),
  npcId: WorldStableIdSchema,
  displayName: z.string().trim().min(1).max(64),
  status: z.enum(WORLD_NPC_STATUS_VALUES),
  location: WorldPlayerPlaceRefV1Schema,
  present: z.boolean(),
  relation: WorldPlayerRelationViewV1Schema,
});

export type WorldPlayerAheViewV1 = z.infer<typeof WorldPlayerAheViewV1Schema>;

export const WorldPlayerCacheItemViewV1Schema = z.strictObject({
  itemId: WorldStableIdSchema,
  displayName: z.string().trim().min(1).max(64),
  quantity: z.number().int().positive().max(1_000_000),
});

export type WorldPlayerCacheItemViewV1 = z.infer<
  typeof WorldPlayerCacheItemViewV1Schema
>;

export const WorldPlayerCacheSourceViewV1Schema = z.strictObject({
  actorId: WorldStableIdSchema,
  displayName: z.string().trim().min(1).max(64),
});

export type WorldPlayerCacheSourceViewV1 = z.infer<
  typeof WorldPlayerCacheSourceViewV1Schema
>;

/**
 * A discovered cache. `claimedByCurrentPlayer` is the only claimant fact the
 * player may see; no other player identity or claim time is exposed.
 */
export const WorldPlayerCacheViewV1Schema = z
  .strictObject({
    version: z.literal(1),
    cacheId: WorldStableIdSchema,
    source: WorldPlayerCacheSourceViewV1Schema,
    items: z.array(WorldPlayerCacheItemViewV1Schema).min(1).max(32),
    status: z.enum(WORLD_CACHE_STATUS_VALUES),
    revision: WorldRevisionSchema,
    discoveredAt: z.iso.datetime({ offset: true }),
    claimedByCurrentPlayer: z.boolean(),
  })
  .superRefine((cache, ctx) => {
    if (cache.claimedByCurrentPlayer && cache.status !== 'claimed') {
      ctx.addIssue({
        code: 'custom',
        message: 'Only a claimed cache can belong to the current player',
        path: ['claimedByCurrentPlayer'],
      });
    }
  });

export type WorldPlayerCacheViewV1 = z.infer<
  typeof WorldPlayerCacheViewV1Schema
>;

export const WORLD_PLAYER_FACT_KINDS = ['public', 'own'] as const;
export const WORLD_PLAYER_FACT_SOURCES = [
  'content',
  'world',
  'story',
  'discovery',
  'relation',
] as const;

export const WorldPlayerFactViewV1Schema = z.strictObject({
  version: z.literal(1),
  kind: z.enum(WORLD_PLAYER_FACT_KINDS),
  source: z.enum(WORLD_PLAYER_FACT_SOURCES),
  text: z.string().trim().min(1).max(300),
});

export type WorldPlayerFactViewV1 = z.infer<
  typeof WorldPlayerFactViewV1Schema
>;

export const WORLD_PLAYER_ACTION_KEYS = [
  'harvest',
  'search',
  'claim',
  'relation',
] as const;

export const WorldPlayerActionKeySchema = z.enum(WORLD_PLAYER_ACTION_KEYS);

export type WorldPlayerActionKey = z.infer<typeof WorldPlayerActionKeySchema>;

export const WorldPlaceActionViewV1Schema = z
  .strictObject({
    version: z.literal(1),
    key: WorldPlayerActionKeySchema,
    label: z.string().trim().min(1).max(64),
    enabled: z.boolean(),
    disabledReason: z.string().trim().min(1).max(200).optional(),
    expectedWorldRevision: WorldRevisionSchema,
    expectedStockRevision: WorldRevisionSchema.optional(),
    expectedCacheRevision: WorldRevisionSchema.optional(),
    cacheId: WorldStableIdSchema.optional(),
    harvestMaxAmount: z.number().int().positive().max(99).optional(),
  })
  .superRefine((action, ctx) => {
    if (action.enabled === (action.disabledReason !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'An action has a disabled reason only when it is disabled',
        path: ['disabledReason'],
      });
    }
    if (action.key === 'harvest') {
      if (action.harvestMaxAmount === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'A harvest action must state its maximum amount',
          path: ['harvestMaxAmount'],
        });
      }
      if (action.expectedStockRevision === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'A harvest action must state the stock revision',
          path: ['expectedStockRevision'],
        });
      }
    }
    if (action.key === 'claim' && action.enabled) {
      if (
        action.cacheId === undefined ||
        action.expectedCacheRevision === undefined
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'An enabled claim must name its cache and revision',
          path: ['cacheId'],
        });
      }
    }
  });

export type WorldPlaceActionViewV1 = z.infer<
  typeof WorldPlaceActionViewV1Schema
>;

export const WorldPlayerPlaceViewV1Schema = z
  .strictObject({
    version: z.literal(1),
    worldId: WorldWorldIdSchema,
    worldRevision: WorldRevisionSchema,
    worldTick: WorldTickSchema,
    place: z.strictObject({
      placeId: WorldPlayerPlaceIdSchema,
      displayName: z.string().trim().min(1).max(64),
      description: z.string().trim().max(500),
    }),
    stocks: z.array(WorldPlayerStockViewV1Schema).max(8),
    populations: z.array(WorldPlayerPopulationViewV1Schema).max(4),
    ahe: WorldPlayerAheViewV1Schema,
    caches: z.array(WorldPlayerCacheViewV1Schema).max(16),
    facts: z.array(WorldPlayerFactViewV1Schema).min(1).max(5),
    actions: z.array(WorldPlaceActionViewV1Schema).min(1).max(6),
  })
  .superRefine((view, ctx) => {
    const resourceIds = view.stocks.map((stock) => stock.resourceId);
    if (new Set(resourceIds).size !== resourceIds.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'A place view lists each stock resource once',
        path: ['stocks'],
      });
    }
    const cacheIds = view.caches.map((cache) => cache.cacheId);
    if (new Set(cacheIds).size !== cacheIds.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'A place view lists each discovered cache once',
        path: ['caches'],
      });
    }
    const actionKeys = view.actions.map((action) => action.key);
    if (new Set(actionKeys).size !== actionKeys.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'A place view lists each action once',
        path: ['actions'],
      });
    }
  });

export type WorldPlayerPlaceViewV1 = z.infer<
  typeof WorldPlayerPlaceViewV1Schema
>;

const WorldPlayerMutationRequestShape = {
  version: z.literal(1),
  requestId: z.uuid(),
  expectedWorldRevision: WorldRevisionSchema,
} as const;

export const WorldHarvestRequestV1Schema = z.strictObject({
  ...WorldPlayerMutationRequestShape,
  amount: z.number().int().min(1).max(3),
  expectedStockRevision: WorldRevisionSchema,
});

export type WorldHarvestRequestV1 = z.infer<
  typeof WorldHarvestRequestV1Schema
>;

export const WorldCacheSearchRequestV1Schema = z.strictObject({
  ...WorldPlayerMutationRequestShape,
});

export type WorldCacheSearchRequestV1 = z.infer<
  typeof WorldCacheSearchRequestV1Schema
>;

export const WorldCacheClaimRequestV1Schema = z.strictObject({
  ...WorldPlayerMutationRequestShape,
  expectedCacheRevision: WorldRevisionSchema,
});

export type WorldCacheClaimRequestV1 = z.infer<
  typeof WorldCacheClaimRequestV1Schema
>;

export const WorldAheRelationRefreshRequestV1Schema = z.strictObject({
  ...WorldPlayerMutationRequestShape,
});

export type WorldAheRelationRefreshRequestV1 = z.infer<
  typeof WorldAheRelationRefreshRequestV1Schema
>;

export const WorldPlayerGrantedItemViewV1Schema = z.strictObject({
  itemId: WorldStableIdSchema,
  displayName: z.string().trim().min(1).max(64),
  quantity: z.number().int().positive().max(1_000_000),
});

export type WorldPlayerGrantedItemViewV1 = z.infer<
  typeof WorldPlayerGrantedItemViewV1Schema
>;

export const WorldHarvestMutationDataV1Schema = z.strictObject({
  version: z.literal(1),
  place: WorldPlayerPlaceViewV1Schema,
  harvested: z.array(WorldPlayerGrantedItemViewV1Schema).min(1).max(8),
});

export type WorldHarvestMutationDataV1 = z.infer<
  typeof WorldHarvestMutationDataV1Schema
>;

export const WorldCacheSearchMutationDataV1Schema = z
  .strictObject({
    version: z.literal(1),
    place: WorldPlayerPlaceViewV1Schema,
    found: z.boolean(),
    cacheId: WorldStableIdSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.found !== (data.cacheId !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'A found search names its cache and a miss names none',
        path: ['cacheId'],
      });
    }
  });

export type WorldCacheSearchMutationDataV1 = z.infer<
  typeof WorldCacheSearchMutationDataV1Schema
>;

export const WorldCacheClaimMutationDataV1Schema = z.strictObject({
  version: z.literal(1),
  place: WorldPlayerPlaceViewV1Schema,
  claimedItems: z.array(WorldPlayerGrantedItemViewV1Schema).min(1).max(32),
});

export type WorldCacheClaimMutationDataV1 = z.infer<
  typeof WorldCacheClaimMutationDataV1Schema
>;

export const WorldAheRelationMutationDataV1Schema = z.strictObject({
  version: z.literal(1),
  place: WorldPlayerPlaceViewV1Schema.optional(),
  relation: WorldPlayerRelationViewV1Schema,
});

export type WorldAheRelationMutationDataV1 = z.infer<
  typeof WorldAheRelationMutationDataV1Schema
>;

export type WorldPlayerMutationResponseV1<TData> =
  PlayerStateMutationResponse<TData>;

export type WorldPlaceViewResponseV1 = {
  success: true;
  data: WorldPlayerPlaceViewV1;
};
