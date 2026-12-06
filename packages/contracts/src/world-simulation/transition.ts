import type { WorldTransitionProposalV1 } from '@daoyou/game-domain/world-simulation';
import {
  WORLD_TRANSITION_DECISIONS,
  WorldProgramHashSchema,
  WorldRevisionSchema,
  WorldTickSchema,
  WorldTransitionAppliedV1Schema,
  WorldTransitionProposalV1Schema,
  WorldTransitionVerdictV1Schema,
  WorldWorldIdSchema,
  worldMutationProgramsEqual,
} from '@daoyou/game-domain/world-simulation';
import { z } from 'zod';

import {
  WORLD_SIMULATION_MAX_PROGRAM_WIRE_BYTES,
  assertWorldSimulationPayloadSize,
} from './bounds.js';
import { WORLD_SIMULATION_CONTRACT_VERSION } from './subjects.js';

export const WORLD_PROPOSAL_STATUS_VALUES = [
  'pending',
  'adjudicated',
  'applied',
  'rejected',
  'stale',
] as const;

export type WorldProposalStatus = (typeof WORLD_PROPOSAL_STATUS_VALUES)[number];

export const WORLD_VERDICT_AUTHORITIES = ['rules', 'heaven'] as const;

export type WorldVerdictAuthority = (typeof WORLD_VERDICT_AUTHORITIES)[number];

export const WORLD_APPLICATION_RECEIPT_STATUSES = ['applied', 'stale'] as const;

export type WorldApplicationReceiptStatus =
  (typeof WORLD_APPLICATION_RECEIPT_STATUSES)[number];

export const WorldTransitionProposalSubmissionV1Schema = z.strictObject({
  version: z.literal(WORLD_SIMULATION_CONTRACT_VERSION),
  kind: z.literal('world.transition.proposal.submission'),
  proposal: WorldTransitionProposalV1Schema,
});

export type WorldTransitionProposalSubmissionV1 = z.infer<
  typeof WorldTransitionProposalSubmissionV1Schema
>;

function hasVerdictFields(status: {
  verdictId?: string;
  decision?: string;
  adjudicatedProgramHash?: string;
}): boolean {
  return (
    status.verdictId !== undefined ||
    status.decision !== undefined ||
    status.adjudicatedProgramHash !== undefined
  );
}

type WorldTransitionProposalStatusShape = {
  worldId: string;
  proposalId: string;
  status: WorldProposalStatus;
  baseWorldRevision: number;
  worldRevision: number;
  originalProgramHash: string;
  verdictId?: string;
  decision?: (typeof WORLD_TRANSITION_DECISIONS)[number];
  adjudicatedProgramHash?: string;
  reason?: string;
  updatedAt: string;
};

function refineProposalStatus(
  status: WorldTransitionProposalStatusShape,
  ctx: z.RefinementCtx,
): void {
  if (status.worldRevision < status.baseWorldRevision) {
    ctx.addIssue({
      code: 'custom',
      message: 'The current world revision cannot precede the proposal base',
      path: ['worldRevision'],
    });
  }

  switch (status.status) {
    case 'pending':
      if (hasVerdictFields(status)) {
        ctx.addIssue({
          code: 'custom',
          message: 'A pending proposal cannot carry a verdict',
          path: ['status'],
        });
      }
      if (status.reason !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'A pending proposal has no status reason',
          path: ['reason'],
        });
      }
      return;
    case 'rejected':
      if (status.verdictId === undefined || status.decision !== 'rejected') {
        ctx.addIssue({
          code: 'custom',
          message: 'A rejected proposal requires its rejection verdict',
          path: ['decision'],
        });
      }
      if (status.adjudicatedProgramHash !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'A rejected proposal has no adjudicated program hash',
          path: ['adjudicatedProgramHash'],
        });
      }
      if (status.reason !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'The verdict rationale is the rejection reason',
          path: ['reason'],
        });
      }
      return;
    case 'adjudicated':
    case 'applied': {
      if (status.verdictId === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'An executable status requires a verdict id',
          path: ['verdictId'],
        });
      }
      if (status.decision !== 'approved' && status.decision !== 'revised') {
        ctx.addIssue({
          code: 'custom',
          message: 'An executable status requires an approving decision',
          path: ['decision'],
        });
      }
      if (status.adjudicatedProgramHash === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'An executable status requires the adjudicated hash',
          path: ['adjudicatedProgramHash'],
        });
      } else if (
        status.decision === 'approved' &&
        status.adjudicatedProgramHash !== status.originalProgramHash
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'An approved status keeps the original program hash',
          path: ['adjudicatedProgramHash'],
        });
      } else if (
        status.decision === 'revised' &&
        status.adjudicatedProgramHash === status.originalProgramHash
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'A revised status requires a distinct adjudicated hash',
          path: ['adjudicatedProgramHash'],
        });
      }
      if (status.reason !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'Executable statuses have no status reason',
          path: ['reason'],
        });
      }
      if (
        status.status === 'applied' &&
        status.worldRevision < status.baseWorldRevision + 1
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'An applied proposal advances the world revision',
          path: ['worldRevision'],
        });
      }
      return;
    }
    case 'stale':
      if (status.worldRevision <= status.baseWorldRevision) {
        ctx.addIssue({
          code: 'custom',
          message: 'A stale proposal requires an advanced world revision',
          path: ['worldRevision'],
        });
      }
      if (status.reason === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'A stale proposal requires a status reason',
          path: ['reason'],
        });
      }
      if (status.verdictId === undefined) {
        if (
          status.decision !== undefined ||
          status.adjudicatedProgramHash !== undefined
        ) {
          ctx.addIssue({
            code: 'custom',
            message: 'A verified stale status requires its verdict id',
            path: ['verdictId'],
          });
        }
        return;
      }
      if (status.decision !== 'approved' && status.decision !== 'revised') {
        ctx.addIssue({
          code: 'custom',
          message: 'A verified stale status requires a verdict decision',
          path: ['decision'],
        });
      }
      if (status.adjudicatedProgramHash === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'A verified stale status requires the adjudicated hash',
          path: ['adjudicatedProgramHash'],
        });
      } else if (
        status.decision === 'approved' &&
        status.adjudicatedProgramHash !== status.originalProgramHash
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'An approved status keeps the original program hash',
          path: ['adjudicatedProgramHash'],
        });
      } else if (
        status.decision === 'revised' &&
        status.adjudicatedProgramHash === status.originalProgramHash
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'A revised status requires a distinct adjudicated hash',
          path: ['adjudicatedProgramHash'],
        });
      }
  }
}

export const WorldTransitionProposalStatusV1Schema = z
  .strictObject({
    version: z.literal(WORLD_SIMULATION_CONTRACT_VERSION),
    kind: z.literal('world.transition.proposal.status'),
    worldId: WorldWorldIdSchema,
    proposalId: z.uuid(),
    status: z.enum(WORLD_PROPOSAL_STATUS_VALUES),
    baseWorldRevision: WorldRevisionSchema,
    worldRevision: WorldRevisionSchema,
    originalProgramHash: WorldProgramHashSchema,
    verdictId: z.uuid().optional(),
    decision: z.enum(WORLD_TRANSITION_DECISIONS).optional(),
    adjudicatedProgramHash: WorldProgramHashSchema.optional(),
    reason: z.string().trim().min(1).max(500).optional(),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .superRefine(refineProposalStatus);

export type WorldTransitionProposalStatusV1 = z.infer<
  typeof WorldTransitionProposalStatusV1Schema
>;

export const WorldTransitionVerdictRecordV1Schema = z
  .strictObject({
    version: z.literal(WORLD_SIMULATION_CONTRACT_VERSION),
    kind: z.literal('world.transition.verdict.record'),
    decidedBy: z.enum(WORLD_VERDICT_AUTHORITIES),
    decidedAt: z.iso.datetime({ offset: true }),
    decidedAtWorldRevision: WorldRevisionSchema,
    verdict: WorldTransitionVerdictV1Schema,
  })
  .superRefine((record, ctx) => {
    if (
      record.verdict.decision === 'revised' &&
      record.decidedBy !== 'heaven'
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Only the Heaven adjudicator can revise a program',
        path: ['decidedBy'],
      });
    }
  });

export type WorldTransitionVerdictRecordV1 = z.infer<
  typeof WorldTransitionVerdictRecordV1Schema
>;

const WorldTransitionAppliedReceiptV1Schema = z.strictObject({
  version: z.literal(WORLD_SIMULATION_CONTRACT_VERSION),
  kind: z.literal('world.transition.application.receipt'),
  status: z.literal('applied'),
  receiptId: z.uuid(),
  appliedAt: z.iso.datetime({ offset: true }),
  applied: WorldTransitionAppliedV1Schema,
});

const WorldTransitionStaleReceiptV1Schema = z
  .strictObject({
    version: z.literal(WORLD_SIMULATION_CONTRACT_VERSION),
    kind: z.literal('world.transition.application.receipt'),
    status: z.literal('stale'),
    receiptId: z.uuid(),
    observedAt: z.iso.datetime({ offset: true }),
    worldId: WorldWorldIdSchema,
    proposalId: z.uuid(),
    verdictId: z.uuid(),
    originalProgramHash: WorldProgramHashSchema,
    adjudicatedProgramHash: WorldProgramHashSchema,
    expectedWorldRevision: WorldRevisionSchema,
    actualWorldRevision: WorldRevisionSchema,
    reason: z.string().trim().min(1).max(1000),
  })
  .superRefine((receipt, ctx) => {
    if (receipt.actualWorldRevision <= receipt.expectedWorldRevision) {
      ctx.addIssue({
        code: 'custom',
        message: 'A stale receipt requires a newer world revision',
        path: ['actualWorldRevision'],
      });
    }
  });

export const WorldTransitionApplicationReceiptV1Schema = z.discriminatedUnion(
  'status',
  [WorldTransitionAppliedReceiptV1Schema, WorldTransitionStaleReceiptV1Schema],
);

export type WorldTransitionApplicationReceiptV1 = z.infer<
  typeof WorldTransitionApplicationReceiptV1Schema
>;

type WorldTransitionRecordSnapshotShape = {
  worldId: string;
  currentWorldRevision: number;
  currentWorldTick: number;
  proposal: WorldTransitionProposalV1;
  verdict?: WorldTransitionVerdictRecordV1;
  application?: WorldTransitionApplicationReceiptV1;
};

function refineTransitionRecordSnapshot(
  snapshot: WorldTransitionRecordSnapshotShape,
  ctx: z.RefinementCtx,
): void {
  const { proposal, verdict, application } = snapshot;

  if (proposal.worldId !== snapshot.worldId) {
    ctx.addIssue({
      code: 'custom',
      message: 'The proposal belongs to another world',
      path: ['proposal', 'worldId'],
    });
  }
  if (proposal.baseWorldRevision > snapshot.currentWorldRevision) {
    ctx.addIssue({
      code: 'custom',
      message: 'The proposal base cannot be newer than the world',
      path: ['proposal', 'baseWorldRevision'],
    });
  }
  if (proposal.tick > snapshot.currentWorldTick) {
    ctx.addIssue({
      code: 'custom',
      message: 'The proposal tick cannot be newer than the world',
      path: ['proposal', 'tick'],
    });
  }

  if (verdict) {
    if (verdict.verdict.worldId !== snapshot.worldId) {
      ctx.addIssue({
        code: 'custom',
        message: 'The verdict belongs to another world',
        path: ['verdict', 'verdict', 'worldId'],
      });
    }
    if (verdict.verdict.proposalId !== proposal.proposalId) {
      ctx.addIssue({
        code: 'custom',
        message: 'The verdict belongs to another proposal',
        path: ['verdict', 'verdict', 'proposalId'],
      });
    }
    if (verdict.verdict.originalProgramHash !== proposal.originalProgramHash) {
      ctx.addIssue({
        code: 'custom',
        message: 'The verdict must bind the submitted original hash',
        path: ['verdict', 'verdict', 'originalProgramHash'],
      });
    }
    if (verdict.decidedAtWorldRevision < proposal.baseWorldRevision) {
      ctx.addIssue({
        code: 'custom',
        message: 'A verdict cannot precede its proposal base',
        path: ['verdict', 'decidedAtWorldRevision'],
      });
    }
    if (verdict.decidedAtWorldRevision > snapshot.currentWorldRevision) {
      ctx.addIssue({
        code: 'custom',
        message: 'A verdict cannot be newer than the current world',
        path: ['verdict', 'decidedAtWorldRevision'],
      });
    }
    if (verdict.verdict.decision === 'approved') {
      if (
        verdict.verdict.adjudicatedProgram === undefined ||
        !worldMutationProgramsEqual(
          verdict.verdict.adjudicatedProgram,
          proposal.originalProgram,
        )
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'An approved verdict must preserve the original program',
          path: ['verdict', 'verdict', 'adjudicatedProgram'],
        });
      }
    }
    if (verdict.verdict.decision === 'revised') {
      if (
        verdict.verdict.adjudicatedProgram === undefined ||
        worldMutationProgramsEqual(
          verdict.verdict.adjudicatedProgram,
          proposal.originalProgram,
        )
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'A revised verdict must change the adjudicated program',
          path: ['verdict', 'verdict', 'adjudicatedProgram'],
        });
      }
    }
  }

  if (application) {
    if (!verdict) {
      ctx.addIssue({
        code: 'custom',
        message: 'An application receipt requires a recorded verdict',
        path: ['application'],
      });
      return;
    }
    if (verdict.verdict.decision === 'rejected') {
      ctx.addIssue({
        code: 'custom',
        message: 'A rejected verdict cannot be applied',
        path: ['application'],
      });
      return;
    }
    if (application.status === 'applied') {
      const applied = application.applied;
      if (applied.worldId !== snapshot.worldId) {
        ctx.addIssue({
          code: 'custom',
          message: 'The application belongs to another world',
          path: ['application', 'applied', 'worldId'],
        });
      }
      if (applied.proposalId !== proposal.proposalId) {
        ctx.addIssue({
          code: 'custom',
          message: 'The application belongs to another proposal',
          path: ['application', 'applied', 'proposalId'],
        });
      }
      if (applied.verdictId !== verdict.verdict.verdictId) {
        ctx.addIssue({
          code: 'custom',
          message: 'The application belongs to another verdict',
          path: ['application', 'applied', 'verdictId'],
        });
      }
      if (applied.originalProgramHash !== proposal.originalProgramHash) {
        ctx.addIssue({
          code: 'custom',
          message: 'The application must bind the submitted original hash',
          path: ['application', 'applied', 'originalProgramHash'],
        });
      }
      if (
        applied.adjudicatedProgramHash !==
        verdict.verdict.adjudicatedProgramHash
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'The application must bind the adjudicated hash',
          path: ['application', 'applied', 'adjudicatedProgramHash'],
        });
      }
      if (applied.fromWorldRevision !== proposal.baseWorldRevision) {
        ctx.addIssue({
          code: 'custom',
          message: 'The application must start at the proposal base revision',
          path: ['application', 'applied', 'fromWorldRevision'],
        });
      }
      if (verdict.decidedAtWorldRevision !== applied.fromWorldRevision) {
        ctx.addIssue({
          code: 'custom',
          message:
            'An applied transition must start at the verdict decision revision',
          path: ['verdict', 'decidedAtWorldRevision'],
        });
      }
      if (applied.toWorldRevision > snapshot.currentWorldRevision) {
        ctx.addIssue({
          code: 'custom',
          message: 'An applied transition cannot be newer than the world',
          path: ['application', 'applied', 'toWorldRevision'],
        });
      }
      if (applied.tick < proposal.tick) {
        ctx.addIssue({
          code: 'custom',
          message: 'An applied transition cannot precede the proposal tick',
          path: ['application', 'applied', 'tick'],
        });
      }
      if (applied.tick > snapshot.currentWorldTick) {
        ctx.addIssue({
          code: 'custom',
          message: 'An applied transition cannot be newer than the world tick',
          path: ['application', 'applied', 'tick'],
        });
      }
      return;
    }
    if (application.worldId !== snapshot.worldId) {
      ctx.addIssue({
        code: 'custom',
        message: 'The stale receipt belongs to another world',
        path: ['application', 'worldId'],
      });
    }
    if (application.proposalId !== proposal.proposalId) {
      ctx.addIssue({
        code: 'custom',
        message: 'The stale receipt belongs to another proposal',
        path: ['application', 'proposalId'],
      });
    }
    if (application.verdictId !== verdict.verdict.verdictId) {
      ctx.addIssue({
        code: 'custom',
        message: 'The stale receipt belongs to another verdict',
        path: ['application', 'verdictId'],
      });
    }
    if (application.originalProgramHash !== proposal.originalProgramHash) {
      ctx.addIssue({
        code: 'custom',
        message: 'The stale receipt must bind the submitted original hash',
        path: ['application', 'originalProgramHash'],
      });
    }
    if (
      application.adjudicatedProgramHash !==
      verdict.verdict.adjudicatedProgramHash
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'The stale receipt must bind the adjudicated hash',
        path: ['application', 'adjudicatedProgramHash'],
      });
    }
    if (application.expectedWorldRevision !== proposal.baseWorldRevision) {
      ctx.addIssue({
        code: 'custom',
        message: 'The stale receipt must expect the proposal base revision',
        path: ['application', 'expectedWorldRevision'],
      });
    }
    if (application.actualWorldRevision > snapshot.currentWorldRevision) {
      ctx.addIssue({
        code: 'custom',
        message: 'A stale receipt cannot be newer than the world',
        path: ['application', 'actualWorldRevision'],
      });
    }
    if (application.actualWorldRevision < verdict.decidedAtWorldRevision) {
      ctx.addIssue({
        code: 'custom',
        message:
          'A stale receipt cannot observe the world before the verdict decision',
        path: ['application', 'actualWorldRevision'],
      });
    }
  }
}

export const WorldTransitionRecordSnapshotV1Schema = z
  .strictObject({
    version: z.literal(WORLD_SIMULATION_CONTRACT_VERSION),
    kind: z.literal('world.transition.record.snapshot'),
    worldId: WorldWorldIdSchema,
    currentWorldRevision: WorldRevisionSchema,
    currentWorldTick: WorldTickSchema,
    generatedAt: z.iso.datetime({ offset: true }),
    proposal: WorldTransitionProposalV1Schema,
    verdict: WorldTransitionVerdictRecordV1Schema.optional(),
    application: WorldTransitionApplicationReceiptV1Schema.optional(),
  })
  .superRefine(refineTransitionRecordSnapshot);

export type WorldTransitionRecordSnapshotV1 = z.infer<
  typeof WorldTransitionRecordSnapshotV1Schema
>;

function assertWorldTransitionProgramSize(
  program: unknown,
  label: string,
): void {
  assertWorldSimulationPayloadSize(
    program,
    WORLD_SIMULATION_MAX_PROGRAM_WIRE_BYTES,
    label,
  );
}

export function parseWorldTransitionProposalSubmission(
  input: unknown,
): WorldTransitionProposalSubmissionV1 {
  const submission = WorldTransitionProposalSubmissionV1Schema.parse(input);
  assertWorldSimulationPayloadSize(
    submission,
    WORLD_SIMULATION_MAX_PROGRAM_WIRE_BYTES,
    'World transition proposal submission',
  );
  return submission;
}

export function parseWorldTransitionProposalStatus(
  input: unknown,
): WorldTransitionProposalStatusV1 {
  return WorldTransitionProposalStatusV1Schema.parse(input);
}

export function parseWorldTransitionVerdictRecord(
  input: unknown,
): WorldTransitionVerdictRecordV1 {
  const record = WorldTransitionVerdictRecordV1Schema.parse(input);
  if (record.verdict.adjudicatedProgram !== undefined) {
    assertWorldTransitionProgramSize(
      record.verdict.adjudicatedProgram,
      'World transition adjudicated program',
    );
  }
  return record;
}

export function parseWorldTransitionApplicationReceipt(
  input: unknown,
): WorldTransitionApplicationReceiptV1 {
  return WorldTransitionApplicationReceiptV1Schema.parse(input);
}

export function parseWorldTransitionRecordSnapshot(
  input: unknown,
): WorldTransitionRecordSnapshotV1 {
  const snapshot = WorldTransitionRecordSnapshotV1Schema.parse(input);
  assertWorldTransitionProgramSize(
    snapshot.proposal.originalProgram,
    'World transition snapshot original program',
  );
  if (snapshot.verdict?.verdict.adjudicatedProgram !== undefined) {
    assertWorldTransitionProgramSize(
      snapshot.verdict.verdict.adjudicatedProgram,
      'World transition snapshot adjudicated program',
    );
  }
  return snapshot;
}
