import { z } from 'zod';

import { WorldFactV1Schema } from './facts.js';
import {
  WorldActorRefSchema,
  WorldProgramHashSchema,
  WorldRevisionSchema,
  WorldTickSchema,
  WorldWorldIdSchema,
} from './identity.js';
import { WorldTransitionIntentSchema } from './intent.js';
import { WorldMutationProgramV1Schema } from './program.js';
import { WorldLedgerRefSchema } from './resources.js';

export const WORLD_TRANSITION_DECISIONS = [
  'approved',
  'revised',
  'rejected',
] as const;

export const WORLD_PROGRAM_CHANGE_KINDS = [
  'added',
  'removed',
  'replaced',
] as const;

export const WorldIdempotencyKeySchema = z
  .string()
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/,
    'Expected a stable idempotency key',
  );

const WorldProgramOpIndexSchema = z.number().int().min(0).max(63);

function isStrictlyAscending(indices: readonly number[]): boolean {
  return indices.every(
    (index, position) => position === 0 || indices[position - 1] < index,
  );
}

export const WorldProgramChangeSchema = z
  .strictObject({
    kind: z.enum(WORLD_PROGRAM_CHANGE_KINDS),
    summary: z.string().trim().min(1).max(500),
    originalOpIndices: z.array(WorldProgramOpIndexSchema).max(16),
    adjudicatedOpIndices: z.array(WorldProgramOpIndexSchema).max(16),
  })
  .superRefine((change, ctx) => {
    if (!isStrictlyAscending(change.originalOpIndices)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Original op indices must be strictly ascending',
        path: ['originalOpIndices'],
      });
    }
    if (!isStrictlyAscending(change.adjudicatedOpIndices)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Adjudicated op indices must be strictly ascending',
        path: ['adjudicatedOpIndices'],
      });
    }
    if (
      change.kind === 'added' &&
      (change.originalOpIndices.length > 0 ||
        change.adjudicatedOpIndices.length === 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'An added change only references adjudicated ops',
        path: ['kind'],
      });
    }
    if (
      change.kind === 'removed' &&
      (change.adjudicatedOpIndices.length > 0 ||
        change.originalOpIndices.length === 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'A removed change only references original ops',
        path: ['kind'],
      });
    }
    if (
      change.kind === 'replaced' &&
      (change.originalOpIndices.length === 0 ||
        change.adjudicatedOpIndices.length === 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'A replaced change references both programs',
        path: ['kind'],
      });
    }
  });

export const WorldTransitionProposalV1Schema = z
  .strictObject({
    version: z.literal(1),
    kind: z.literal('world.transition.proposed'),
    proposalId: z.uuid(),
    worldId: WorldWorldIdSchema,
    tick: WorldTickSchema,
    baseWorldRevision: WorldRevisionSchema,
    actor: WorldActorRefSchema,
    intent: WorldTransitionIntentSchema,
    /** Preserved verbatim; adjudication never overwrites this program. */
    originalProgram: WorldMutationProgramV1Schema,
    originalProgramHash: WorldProgramHashSchema,
    idempotencyKey: WorldIdempotencyKeySchema,
    createdAt: z.iso.datetime({ offset: true }),
  })
  .superRefine((proposal, ctx) => {
    if (proposal.actor.kind === 'world') {
      ctx.addIssue({
        code: 'custom',
        message: 'The world actor cannot submit transition proposals',
        path: ['actor'],
      });
    }
  });

export const WorldTransitionVerdictV1Schema = z
  .strictObject({
    version: z.literal(1),
    kind: z.literal('world.transition.verdict'),
    verdictId: z.uuid(),
    proposalId: z.uuid(),
    worldId: WorldWorldIdSchema,
    originalProgramHash: WorldProgramHashSchema,
    decision: z.enum(WORLD_TRANSITION_DECISIONS),
    rationale: z.string().trim().min(1).max(4000),
    changes: z.array(WorldProgramChangeSchema).max(32),
    /** Executors may only run the adjudicated program, never the original. */
    adjudicatedProgram: WorldMutationProgramV1Schema.optional(),
    adjudicatedProgramHash: WorldProgramHashSchema.optional(),
  })
  .superRefine((verdict, ctx) => {
    if (verdict.decision === 'rejected') {
      if (
        verdict.adjudicatedProgram !== undefined ||
        verdict.adjudicatedProgramHash !== undefined
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'A rejected verdict cannot carry an adjudicated program',
          path: ['adjudicatedProgram'],
        });
      }
      if (verdict.changes.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'A rejected verdict has no program diff',
          path: ['changes'],
        });
      }
      return;
    }
    if (verdict.adjudicatedProgram === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'An executable verdict requires an adjudicated program',
        path: ['adjudicatedProgram'],
      });
    }
    if (verdict.adjudicatedProgramHash === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'An executable verdict requires an adjudicated program hash',
        path: ['adjudicatedProgramHash'],
      });
    }
    if (verdict.decision === 'approved') {
      if (
        verdict.adjudicatedProgramHash !== undefined &&
        verdict.adjudicatedProgramHash !== verdict.originalProgramHash
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'An approved verdict must match the original program hash',
          path: ['adjudicatedProgramHash'],
        });
      }
      if (verdict.changes.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'An approved verdict has no program diff',
          path: ['changes'],
        });
      }
      return;
    }
    if (
      verdict.adjudicatedProgramHash !== undefined &&
      verdict.adjudicatedProgramHash === verdict.originalProgramHash
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'A revised verdict requires a distinct adjudicated hash',
        path: ['adjudicatedProgramHash'],
      });
    }
    if (verdict.changes.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'A revised verdict requires at least one program change',
        path: ['changes'],
      });
    }
  });

export const WorldTransitionAppliedV1Schema = z
  .strictObject({
    version: z.literal(1),
    kind: z.literal('world.transition.applied'),
    proposalId: z.uuid(),
    verdictId: z.uuid(),
    worldId: WorldWorldIdSchema,
    originalProgramHash: WorldProgramHashSchema,
    adjudicatedProgramHash: WorldProgramHashSchema,
    fromWorldRevision: WorldRevisionSchema,
    toWorldRevision: WorldRevisionSchema,
    tick: WorldTickSchema,
    facts: z.array(WorldFactV1Schema).max(256),
    ledgerRefs: z.array(WorldLedgerRefSchema).max(256),
  })
  .superRefine((applied, ctx) => {
    if (applied.toWorldRevision !== applied.fromWorldRevision + 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'An applied transition advances the world by one revision',
        path: ['toWorldRevision'],
      });
    }
  });

export type WorldTransitionDecision =
  (typeof WORLD_TRANSITION_DECISIONS)[number];
export type WorldProgramChangeKind =
  (typeof WORLD_PROGRAM_CHANGE_KINDS)[number];
export type WorldProgramChange = z.infer<typeof WorldProgramChangeSchema>;
export type WorldIdempotencyKey = z.infer<typeof WorldIdempotencyKeySchema>;
export type WorldTransitionProposalV1 = z.infer<
  typeof WorldTransitionProposalV1Schema
>;
export type WorldTransitionVerdictV1 = z.infer<
  typeof WorldTransitionVerdictV1Schema
>;
export type WorldTransitionAppliedV1 = z.infer<
  typeof WorldTransitionAppliedV1Schema
>;
