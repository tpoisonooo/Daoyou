import type { WorldFactV1 } from '@daoyou/game-domain/world-simulation';
import {
  WorldProgramHashSchema,
  WorldRevisionSchema,
  WorldTickSchema,
  WorldWorldIdSchema,
} from '@daoyou/game-domain/world-simulation';
import { z } from 'zod';

import {
  WORLD_APPLIED_FACT_REF_MAX_LENGTH,
  WORLD_APPLIED_FACT_REF_PATTERN,
  WORLD_SIMULATION_MAX_APPLIED_FACTS,
  WORLD_SIMULATION_MAX_COMPACT_FACT_REFS,
  WORLD_SIMULATION_MAX_LEDGER_ENTRIES,
  WORLD_SIMULATION_MAX_PUBLISHED_PAYLOAD_BYTES,
  WORLD_SIMULATION_MAX_WAKE_PAYLOAD_BYTES,
  assertWorldSimulationPayloadSize,
} from './bounds.js';
import { WORLD_SIMULATION_MESSAGE_DEFINITIONS } from './subjects.js';

/**
 * Compact fact kinds are intentionally derived from the domain fact union so
 * adding a new fact kind fails typechecking until it has a compact reference.
 */
const WORLD_APPLIED_FACT_REF_KIND_MAP = {
  'stock.grown': true,
  'stock.settled': true,
  'stock.transferred': true,
  'population.transitioned': true,
  'cache.created': true,
  'cache.claimed': true,
  'cache.decayed': true,
  'npc.moved': true,
  'npc.terminated': true,
  'relation.updated': true,
  'doctrine.revised': true,
  'schedule.created': true,
  'activity.observed': true,
} satisfies Record<WorldFactV1['kind'], true>;

export type WorldAppliedFactKind = keyof typeof WORLD_APPLIED_FACT_REF_KIND_MAP;

export const WORLD_APPLIED_FACT_REF_KINDS = Object.keys(
  WORLD_APPLIED_FACT_REF_KIND_MAP,
) as [WorldAppliedFactKind, ...WorldAppliedFactKind[]];

/**
 * Compact fact references are stable projection keys, never authoritative
 * fact bodies. Producers should use the domain identity helpers:
 * - stock.grown: worldStockKey(stock)
 * - stock.settled: worldStockKey(stock)
 * - stock.transferred: `${worldResourceLedgerAccountKey(from)}>${worldResourceLedgerAccountKey(to)}`
 * - population.transitioned: cohortId
 * - cache.created / cache.claimed / cache.decayed: cacheId
 * - npc.moved / npc.terminated: worldActorKey(npc)
 * - relation.updated: `${worldActorKey(npc)}>${player.id}`
 * - doctrine.revised: revisionId
 * - schedule.created: scheduleId
 * - activity.observed: activityId
 */
export const WorldAppliedFactRefV1Schema = z.strictObject({
  kind: z.enum(WORLD_APPLIED_FACT_REF_KINDS),
  ref: z
    .string()
    .max(
      WORLD_APPLIED_FACT_REF_MAX_LENGTH,
      `Compact fact references must not exceed ${WORLD_APPLIED_FACT_REF_MAX_LENGTH} characters`,
    )
    .regex(
      WORLD_APPLIED_FACT_REF_PATTERN,
      'Expected a compact world fact reference',
    ),
});

export type WorldAppliedFactRefV1 = z.infer<typeof WorldAppliedFactRefV1Schema>;

export const WorldAppliedFactPublishedV1Schema = z
  .strictObject({
    version: z.number().int().positive(),
    kind: z.literal('world.transition.applied-fact.published'),
    eventId: z.uuid(),
    subject: z.string().min(1).max(160),
    worldId: WorldWorldIdSchema,
    proposalId: z.uuid(),
    verdictId: z.uuid(),
    originalProgramHash: WorldProgramHashSchema,
    adjudicatedProgramHash: WorldProgramHashSchema,
    fromWorldRevision: WorldRevisionSchema,
    toWorldRevision: WorldRevisionSchema,
    tick: WorldTickSchema,
    occurredAt: z.iso.datetime({ offset: true }),
    factCount: z.number().int().min(0).max(WORLD_SIMULATION_MAX_APPLIED_FACTS),
    ledgerCount: z
      .number()
      .int()
      .min(0)
      .max(WORLD_SIMULATION_MAX_LEDGER_ENTRIES),
    refsTruncated: z.boolean(),
    factRefs: z
      .array(WorldAppliedFactRefV1Schema)
      .max(WORLD_SIMULATION_MAX_COMPACT_FACT_REFS),
  })
  .superRefine((message, ctx) => {
    if (message.toWorldRevision !== message.fromWorldRevision + 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'An applied fact advances the world by one revision',
        path: ['toWorldRevision'],
      });
    }

    const expectedRefs = Math.min(
      message.factCount,
      WORLD_SIMULATION_MAX_COMPACT_FACT_REFS,
    );
    if (message.factRefs.length !== expectedRefs) {
      ctx.addIssue({
        code: 'custom',
        message: 'Compact fact refs must cover the bounded fact count',
        path: ['factRefs'],
      });
    }
    const truncated =
      message.factCount > WORLD_SIMULATION_MAX_COMPACT_FACT_REFS;
    if (message.refsTruncated !== truncated) {
      ctx.addIssue({
        code: 'custom',
        message: 'refsTruncated must match the compact fact cap',
        path: ['refsTruncated'],
      });
    }
  });

export type WorldAppliedFactPublishedV1 = z.infer<
  typeof WorldAppliedFactPublishedV1Schema
>;

export const WORLD_SIMULATION_WAKE_REASONS = [
  'proposal.pending',
  'verdict.recorded',
  'application.pending',
  'world.advanced',
] as const;

export type WorldSimulationWakeReason =
  (typeof WORLD_SIMULATION_WAKE_REASONS)[number];

export const WorldSimulationWakeV1Schema = z
  .strictObject({
    version: z.number().int().positive(),
    kind: z.literal('world.simulation.wake'),
    wakeId: z.uuid(),
    subject: z.string().min(1).max(160),
    worldId: WorldWorldIdSchema,
    worldRevision: WorldRevisionSchema,
    reason: z.enum(WORLD_SIMULATION_WAKE_REASONS),
    proposalId: z.uuid().optional(),
    verdictId: z.uuid().optional(),
    observedAt: z.iso.datetime({ offset: true }),
  })
  .superRefine((wake, ctx) => {
    switch (wake.reason) {
      case 'proposal.pending':
        if (wake.proposalId === undefined) {
          ctx.addIssue({
            code: 'custom',
            message: 'A pending proposal wake requires its proposal id',
            path: ['proposalId'],
          });
        }
        if (wake.verdictId !== undefined) {
          ctx.addIssue({
            code: 'custom',
            message: 'A pending proposal has no verdict yet',
            path: ['verdictId'],
          });
        }
        return;
      case 'verdict.recorded':
      case 'application.pending':
        if (wake.proposalId === undefined) {
          ctx.addIssue({
            code: 'custom',
            message: 'This wake requires its proposal id',
            path: ['proposalId'],
          });
        }
        if (wake.verdictId === undefined) {
          ctx.addIssue({
            code: 'custom',
            message: 'This wake requires its verdict id',
            path: ['verdictId'],
          });
        }
        return;
      case 'world.advanced':
        return;
    }
  });

export type WorldSimulationWakeV1 = z.infer<typeof WorldSimulationWakeV1Schema>;

function assertPublishedDefinition(message: {
  kind: keyof typeof WORLD_SIMULATION_MESSAGE_DEFINITIONS;
  version: number;
  subject: string;
}): void {
  const definition = WORLD_SIMULATION_MESSAGE_DEFINITIONS[message.kind];
  if (
    message.version !== definition.version ||
    message.subject !== definition.subject
  ) {
    throw new Error(
      `世界模拟消息定义不匹配: ${message.kind}@v${message.version} subject=${message.subject}`,
    );
  }
}

export function parseWorldAppliedFactPublished(
  input: unknown,
): WorldAppliedFactPublishedV1 {
  const message = WorldAppliedFactPublishedV1Schema.parse(input);
  assertPublishedDefinition(message);
  assertWorldSimulationPayloadSize(
    message,
    WORLD_SIMULATION_MAX_PUBLISHED_PAYLOAD_BYTES,
    'World applied-fact publication',
  );
  return message;
}

export function parseWorldSimulationWake(
  input: unknown,
): WorldSimulationWakeV1 {
  const wake = WorldSimulationWakeV1Schema.parse(input);
  assertPublishedDefinition(wake);
  assertWorldSimulationPayloadSize(
    wake,
    WORLD_SIMULATION_MAX_WAKE_PAYLOAD_BYTES,
    'World simulation wake',
  );
  return wake;
}
