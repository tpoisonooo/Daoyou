import { z } from 'zod';

import {
  WorldDoctrineRevisionDraftSchema,
  WorldRelationScoresSchema,
} from './actors.js';
import {
  WorldMutationAmountSchema,
  WorldMutationDeltaSchema,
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
import { WorldTransitionIntentSchema } from './intent.js';
import { WorldPopulationCohortRefSchema } from './populations.js';
import {
  WorldResourceLedgerAccountRefSchema,
  WorldStockRefSchema,
  refineWorldStockTransferEndpoints,
} from './resources.js';

export const WORLD_MUTATION_PROGRAM_VERSION = 1;

export const WORLD_MUTATION_OP_KINDS = [
  'assert.worldRevision',
  'assert.stockRevision',
  'assert.stockAtLeast',
  'assert.cacheAvailable',
  'stock.grow',
  'stock.settle',
  'stock.transfer',
  'population.transition',
  'cache.create',
  'cache.claim',
  'cache.decay',
  'npc.move',
  'npc.terminal',
  'relation.upsert',
  'doctrine.revise',
  'schedule.create',
  'activity.observe',
] as const;

export const WORLD_ACTIVITY_CATEGORIES = [
  'ferry',
  'patrol',
  'search',
  'custom',
] as const;

export const WORLD_ACTIVITY_SUMMARY_MAX_LENGTH = 280;

export const WORLD_STOCK_TRANSFER_REASONS = [
  'harvest',
  'transport',
  'tribute',
  'trade',
  'upkeep',
  'construction',
  'other',
] as const;

export const WorldAssertWorldRevisionOperationSchema = z.strictObject({
  op: z.literal('assert.worldRevision'),
  expectedRevision: WorldRevisionSchema,
});

export const WorldAssertStockRevisionOperationSchema = z.strictObject({
  op: z.literal('assert.stockRevision'),
  stock: WorldStockRefSchema,
  expectedRevision: WorldRevisionSchema,
});

export const WorldAssertStockAtLeastOperationSchema = z.strictObject({
  op: z.literal('assert.stockAtLeast'),
  stock: WorldStockRefSchema,
  amount: WorldMutationAmountSchema,
});

export const WorldAssertCacheAvailableOperationSchema = z.strictObject({
  op: z.literal('assert.cacheAvailable'),
  cacheId: WorldStableIdSchema,
  expectedRevision: WorldRevisionSchema,
});

export const WorldStockGrowOperationSchema = z.strictObject({
  op: z.literal('stock.grow'),
  stock: WorldStockRefSchema,
  growthRuleId: WorldStableIdSchema,
  amount: WorldMutationAmountSchema,
});

/**
 * Advances the settlement cursor of a full stock without changing its amount
 * or writing a ledger leg. It exists so a stock held at capacity can settle
 * each world day instead of stalling its cursor and later growing in a burst.
 * Only the world may propose it.
 */
export const WorldStockSettleOperationSchema = z.strictObject({
  op: z.literal('stock.settle'),
  stock: WorldStockRefSchema,
  expectedRevision: WorldRevisionSchema,
});

export const WorldStockTransferOperationSchema = z
  .strictObject({
    op: z.literal('stock.transfer'),
    from: WorldResourceLedgerAccountRefSchema,
    to: WorldResourceLedgerAccountRefSchema,
    amount: WorldMutationAmountSchema,
    reason: z.enum(WORLD_STOCK_TRANSFER_REASONS),
  })
  .superRefine((transfer, ctx) => {
    refineWorldStockTransferEndpoints(transfer.from, transfer.to, ctx);
  });

export const WorldPopulationTransitionOperationSchema = z
  .strictObject({
    op: z.literal('population.transition'),
    cohort: WorldPopulationCohortRefSchema,
    expectedRevision: WorldRevisionSchema,
    births: WorldMutationDeltaSchema,
    deaths: WorldMutationDeltaSchema,
    arrivals: WorldMutationDeltaSchema,
    departures: WorldMutationDeltaSchema,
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

export const WorldCacheCreateOperationSchema = z
  .strictObject({
    op: z.literal('cache.create'),
    cacheId: WorldStableIdSchema,
    location: WorldLocationRefSchema,
    sourceActor: WorldActorRefSchema,
    items: z.array(WorldCacheItemSchema).min(1).max(32),
  })
  .superRefine((create, ctx) => {
    if (create.sourceActor.kind === 'world') {
      ctx.addIssue({
        code: 'custom',
        message: 'A cache requires an owning actor',
        path: ['sourceActor'],
      });
    }
    if (
      new Set(create.items.map((item) => item.itemId)).size !==
      create.items.length
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cache items must use distinct item ids',
        path: ['items'],
      });
    }
  });

export const WorldCacheClaimOperationSchema = z
  .strictObject({
    op: z.literal('cache.claim'),
    cacheId: WorldStableIdSchema,
    expectedRevision: WorldRevisionSchema,
    claimant: WorldActorRefSchema,
  })
  .superRefine((claim, ctx) => {
    if (claim.claimant.kind === 'world') {
      ctx.addIssue({
        code: 'custom',
        message: 'A cache claimant must be a concrete actor',
        path: ['claimant'],
      });
    }
  });

/** Natural decay of an unclaimed cache. Only the world may propose it. */
export const WorldCacheDecayOperationSchema = z.strictObject({
  op: z.literal('cache.decay'),
  cacheId: WorldStableIdSchema,
  expectedRevision: WorldRevisionSchema,
  reason: z.enum(WORLD_CACHE_DECAY_REASONS),
});

/** Deterministic repositioning between distinct known locations. */
export const WorldNpcMoveOperationSchema = z
  .strictObject({
    op: z.literal('npc.move'),
    npc: WorldNpcActorRefSchema,
    expectedRevision: WorldRevisionSchema,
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

/** Deterministic death event. Only the world or the NPC itself may propose it. */
export const WorldNpcTerminalOperationSchema = z.strictObject({
  op: z.literal('npc.terminal'),
  npc: WorldNpcActorRefSchema,
  expectedRevision: WorldRevisionSchema,
  fromStatus: z.literal('active'),
  toStatus: z.literal('dead'),
  location: WorldLocationRefSchema,
  cause: WorldStableIdSchema,
  evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
});

export const WorldRelationUpsertOperationSchema = z.strictObject({
  op: z.literal('relation.upsert'),
  npc: WorldNpcActorRefSchema,
  player: WorldPlayerActorRefSchema,
  expectedRevision: WorldRevisionSchema,
  scores: WorldRelationScoresSchema,
  evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
});

export const WorldDoctrineReviseOperationSchema = z.strictObject({
  op: z.literal('doctrine.revise'),
  npc: WorldNpcActorRefSchema,
  revision: WorldDoctrineRevisionDraftSchema,
});

export const WorldScheduleCreateOperationSchema = z.strictObject({
  op: z.literal('schedule.create'),
  scheduleId: WorldStableIdSchema,
  dueTick: WorldTickSchema,
  actor: WorldActorRefSchema,
  intent: WorldTransitionIntentSchema,
});

/**
 * Records a publicly visible schedule activity as a durable world fact. It
 * never mutates stocks, caches, populations or NPC state; only the world may
 * propose it, and its location must be a registered place.
 */
export const WorldActivityObserveOperationSchema = z.strictObject({
  op: z.literal('activity.observe'),
  activityId: WorldStableIdSchema,
  location: WorldLocationRefSchema,
  category: z.enum(WORLD_ACTIVITY_CATEGORIES),
  summary: z.string().trim().min(1).max(WORLD_ACTIVITY_SUMMARY_MAX_LENGTH),
  evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
});

export const WorldMutationOperationSchema = z.discriminatedUnion('op', [
  WorldAssertWorldRevisionOperationSchema,
  WorldAssertStockRevisionOperationSchema,
  WorldAssertStockAtLeastOperationSchema,
  WorldAssertCacheAvailableOperationSchema,
  WorldStockGrowOperationSchema,
  WorldStockSettleOperationSchema,
  WorldStockTransferOperationSchema,
  WorldPopulationTransitionOperationSchema,
  WorldCacheCreateOperationSchema,
  WorldCacheClaimOperationSchema,
  WorldCacheDecayOperationSchema,
  WorldNpcMoveOperationSchema,
  WorldNpcTerminalOperationSchema,
  WorldRelationUpsertOperationSchema,
  WorldDoctrineReviseOperationSchema,
  WorldScheduleCreateOperationSchema,
  WorldActivityObserveOperationSchema,
]);

export const WorldMutationProgramV1Schema = z.strictObject({
  version: z.literal(WORLD_MUTATION_PROGRAM_VERSION),
  kind: z.literal('world.mutation.program'),
  ops: z.array(WorldMutationOperationSchema).min(1).max(64),
});

export type WorldMutationOpKind = (typeof WORLD_MUTATION_OP_KINDS)[number];
export type WorldActivityCategory = (typeof WORLD_ACTIVITY_CATEGORIES)[number];
export type WorldMutationOperation = z.infer<
  typeof WorldMutationOperationSchema
>;
export type WorldMutationProgramV1 = z.infer<
  typeof WorldMutationProgramV1Schema
>;
