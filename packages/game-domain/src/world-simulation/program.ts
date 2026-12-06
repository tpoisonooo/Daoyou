import { z } from 'zod';

import {
  WorldDoctrineRevisionDraftSchema,
  WorldRelationScoresSchema,
} from './actors.js';
import {
  WorldMutationAmountSchema,
  WorldMutationDeltaSchema,
} from './amounts.js';
import { WorldCacheItemSchema } from './caches.js';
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
import { WorldStockRefSchema } from './resources.js';

export const WORLD_MUTATION_PROGRAM_VERSION = 1;

export const WORLD_MUTATION_OP_KINDS = [
  'assert.worldRevision',
  'assert.stockRevision',
  'assert.stockAtLeast',
  'assert.cacheAvailable',
  'stock.grow',
  'stock.transfer',
  'population.transition',
  'cache.create',
  'cache.claim',
  'relation.upsert',
  'doctrine.revise',
  'schedule.create',
] as const;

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

export const WorldStockTransferOperationSchema = z
  .strictObject({
    op: z.literal('stock.transfer'),
    from: WorldStockRefSchema,
    to: WorldStockRefSchema,
    amount: WorldMutationAmountSchema,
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

export const WorldMutationOperationSchema = z.discriminatedUnion('op', [
  WorldAssertWorldRevisionOperationSchema,
  WorldAssertStockRevisionOperationSchema,
  WorldAssertStockAtLeastOperationSchema,
  WorldAssertCacheAvailableOperationSchema,
  WorldStockGrowOperationSchema,
  WorldStockTransferOperationSchema,
  WorldPopulationTransitionOperationSchema,
  WorldCacheCreateOperationSchema,
  WorldCacheClaimOperationSchema,
  WorldRelationUpsertOperationSchema,
  WorldDoctrineReviseOperationSchema,
  WorldScheduleCreateOperationSchema,
]);

export const WorldMutationProgramV1Schema = z.strictObject({
  version: z.literal(WORLD_MUTATION_PROGRAM_VERSION),
  kind: z.literal('world.mutation.program'),
  ops: z.array(WorldMutationOperationSchema).min(1).max(64),
});

export type WorldMutationOpKind = (typeof WORLD_MUTATION_OP_KINDS)[number];
export type WorldMutationOperation = z.infer<
  typeof WorldMutationOperationSchema
>;
export type WorldMutationProgramV1 = z.infer<
  typeof WorldMutationProgramV1Schema
>;
