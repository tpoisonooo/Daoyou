import { z } from 'zod';

import {
  WorldAmountSchema,
  WorldMutationAmountSchema,
  WorldMutationDeltaSchema,
  WorldPositiveAmountSchema,
} from './amounts.js';
import { WORLD_CACHE_DECAY_REASONS, WorldCacheItemSchema } from './caches.js';
import {
  WorldActorRefSchema,
  WorldKnowledgeRefSchema,
  WorldLocationRefSchema,
  WorldNpcActorRefSchema,
  WorldPlayerActorRefSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldTickSchema,
  sameWorldLocation,
} from './identity.js';
import { WorldPopulationCohortRefSchema } from './populations.js';
import {
  WORLD_ACTIVITY_CATEGORIES,
  WORLD_ACTIVITY_SUMMARY_MAX_LENGTH,
  WORLD_STOCK_TRANSFER_REASONS,
} from './program.js';
import {
  WorldResourceLedgerAccountRefSchema,
  WorldStockRefSchema,
  refineWorldStockTransferEndpoints,
} from './resources.js';

export const WORLD_FACT_KINDS = [
  'stock.grown',
  'stock.settled',
  'stock.transferred',
  'population.transitioned',
  'cache.created',
  'cache.claimed',
  'cache.decayed',
  'npc.moved',
  'npc.terminated',
  'relation.updated',
  'doctrine.revised',
  'schedule.created',
  'activity.observed',
] as const;

export const WorldStockGrownFactSchema = z.strictObject({
  kind: z.literal('stock.grown'),
  stock: WorldStockRefSchema,
  amount: WorldPositiveAmountSchema,
  amountAfter: WorldAmountSchema,
});

/**
 * Records that a full stock's settlement cursor advanced from one world day to
 * another with no stock or ledger movement, so a later harvest cannot grow the
 * whole held window in one burst.
 */
export const WorldStockSettledFactSchema = z
  .strictObject({
    kind: z.literal('stock.settled'),
    stock: WorldStockRefSchema,
    fromTick: WorldTickSchema,
    toTick: WorldTickSchema,
  })
  .superRefine((settle, ctx) => {
    if (settle.toTick < settle.fromTick) {
      ctx.addIssue({
        code: 'custom',
        message: 'A stock settlement cannot move its cursor backwards',
        path: ['toTick'],
      });
    }
  });

export const WorldStockTransferredFactSchema = z
  .strictObject({
    kind: z.literal('stock.transferred'),
    from: WorldResourceLedgerAccountRefSchema,
    to: WorldResourceLedgerAccountRefSchema,
    amount: WorldMutationAmountSchema,
    reason: z.enum(WORLD_STOCK_TRANSFER_REASONS),
  })
  .superRefine((transfer, ctx) => {
    refineWorldStockTransferEndpoints(transfer.from, transfer.to, ctx);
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

export const WorldCacheDecayedFactSchema = z.strictObject({
  kind: z.literal('cache.decayed'),
  cacheId: WorldStableIdSchema,
  location: WorldLocationRefSchema,
  items: z.array(WorldCacheItemSchema).min(1).max(64),
  reason: z.enum(WORLD_CACHE_DECAY_REASONS),
});

export const WorldNpcMovedFactSchema = z
  .strictObject({
    kind: z.literal('npc.moved'),
    npc: WorldNpcActorRefSchema,
    fromLocation: WorldLocationRefSchema,
    toLocation: WorldLocationRefSchema,
    reason: WorldStableIdSchema,
    evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
  })
  .superRefine((move, ctx) => {
    if (sameWorldLocation(move.fromLocation, move.toLocation)) {
      ctx.addIssue({
        code: 'custom',
        message: 'An NPC move requires distinct locations',
        path: ['toLocation'],
      });
    }
  });

export const WorldNpcTerminatedFactSchema = z.strictObject({
  kind: z.literal('npc.terminated'),
  npc: WorldNpcActorRefSchema,
  fromStatus: z.literal('active'),
  toStatus: z.literal('dead'),
  location: WorldLocationRefSchema,
  cause: WorldStableIdSchema,
  evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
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

/**
 * A durable, publicly observable activity recorded by the world clock. The
 * fact only restates the proposal; it never carries state mutation. UI readers
 * query applied facts by this kind (newest worldRevision first), match a place
 * panel by `location`, and use `activityId` as the compact publication ref.
 */
export const WorldActivityObservedFactSchema = z.strictObject({
  kind: z.literal('activity.observed'),
  activityId: WorldStableIdSchema,
  location: WorldLocationRefSchema,
  category: z.enum(WORLD_ACTIVITY_CATEGORIES),
  summary: z.string().trim().min(1).max(WORLD_ACTIVITY_SUMMARY_MAX_LENGTH),
  evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
});

export const WorldFactV1Schema = z.discriminatedUnion('kind', [
  WorldStockGrownFactSchema,
  WorldStockSettledFactSchema,
  WorldStockTransferredFactSchema,
  WorldPopulationTransitionedFactSchema,
  WorldCacheCreatedFactSchema,
  WorldCacheClaimedFactSchema,
  WorldCacheDecayedFactSchema,
  WorldNpcMovedFactSchema,
  WorldNpcTerminatedFactSchema,
  WorldRelationUpdatedFactSchema,
  WorldDoctrineRevisedFactSchema,
  WorldScheduleCreatedFactSchema,
  WorldActivityObservedFactSchema,
]);

export type WorldFactV1 = z.infer<typeof WorldFactV1Schema>;
