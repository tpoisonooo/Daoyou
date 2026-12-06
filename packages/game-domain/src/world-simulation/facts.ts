import { z } from 'zod';

import {
  WorldAmountSchema,
  WorldMutationDeltaSchema,
  WorldPositiveAmountSchema,
} from './amounts.js';
import {
  WorldActorRefSchema,
  WorldLocationRefSchema,
  WorldNpcActorRefSchema,
  WorldPlayerActorRefSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldTickSchema,
  sameWorldLocation,
} from './identity.js';
import { WorldPopulationCohortRefSchema } from './populations.js';
import { WORLD_STOCK_TRANSFER_REASONS } from './program.js';
import { WorldStockRefSchema } from './resources.js';

export const WORLD_FACT_KINDS = [
  'stock.grown',
  'stock.transferred',
  'population.transitioned',
  'cache.created',
  'cache.claimed',
  'relation.updated',
  'doctrine.revised',
  'schedule.created',
] as const;

export const WorldStockGrownFactSchema = z.strictObject({
  kind: z.literal('stock.grown'),
  stock: WorldStockRefSchema,
  amount: WorldPositiveAmountSchema,
  amountAfter: WorldAmountSchema,
});

export const WorldStockTransferredFactSchema = z
  .strictObject({
    kind: z.literal('stock.transferred'),
    from: WorldStockRefSchema,
    to: WorldStockRefSchema,
    amount: WorldPositiveAmountSchema,
    reason: z.enum(WORLD_STOCK_TRANSFER_REASONS),
  })
  .superRefine((transfer, ctx) => {
    if (transfer.from.resourceId !== transfer.to.resourceId) {
      ctx.addIssue({
        code: 'custom',
        message: 'Stock transfers must preserve the resource kind',
        path: ['to', 'resourceId'],
      });
    }
    if (sameWorldLocation(transfer.from.location, transfer.to.location)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Stock transfers require distinct locations',
        path: ['to', 'location'],
      });
    }
  });

export const WorldPopulationTransitionedFactSchema = z
  .strictObject({
    kind: z.literal('population.transitioned'),
    cohort: WorldPopulationCohortRefSchema,
    births: WorldMutationDeltaSchema,
    deaths: WorldMutationDeltaSchema,
    arrivals: WorldMutationDeltaSchema,
    departures: WorldMutationDeltaSchema,
    sizeAfter: WorldAmountSchema,
  })
  .superRefine((transition, ctx) => {
    if (
      transition.births === '0' &&
      transition.deaths === '0' &&
      transition.arrivals === '0' &&
      transition.departures === '0'
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Population transitions require at least one change',
        path: ['births'],
      });
    }
  });

export const WorldCacheCreatedFactSchema = z.strictObject({
  kind: z.literal('cache.created'),
  cacheId: WorldStableIdSchema,
  location: WorldLocationRefSchema,
});

export const WorldCacheClaimedFactSchema = z.strictObject({
  kind: z.literal('cache.claimed'),
  cacheId: WorldStableIdSchema,
  claimant: WorldActorRefSchema,
});

export const WorldRelationUpdatedFactSchema = z.strictObject({
  kind: z.literal('relation.updated'),
  npc: WorldNpcActorRefSchema,
  player: WorldPlayerActorRefSchema,
  revision: WorldRevisionSchema,
});

export const WorldDoctrineRevisedFactSchema = z.strictObject({
  kind: z.literal('doctrine.revised'),
  npc: WorldNpcActorRefSchema,
  revisionId: WorldStableIdSchema,
});

export const WorldScheduleCreatedFactSchema = z.strictObject({
  kind: z.literal('schedule.created'),
  scheduleId: WorldStableIdSchema,
  dueTick: WorldTickSchema,
});

export const WorldFactV1Schema = z.discriminatedUnion('kind', [
  WorldStockGrownFactSchema,
  WorldStockTransferredFactSchema,
  WorldPopulationTransitionedFactSchema,
  WorldCacheCreatedFactSchema,
  WorldCacheClaimedFactSchema,
  WorldRelationUpdatedFactSchema,
  WorldDoctrineRevisedFactSchema,
  WorldScheduleCreatedFactSchema,
]);

export type WorldFactV1 = z.infer<typeof WorldFactV1Schema>;
