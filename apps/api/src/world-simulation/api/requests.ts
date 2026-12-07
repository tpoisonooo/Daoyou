import { WorldTransitionProposalSubmissionV1Schema } from '@daoyou/contracts/world-simulation';
import { z } from 'zod';
import { WorldSystemProposalSubmissionV1Schema } from '../application/proposals.js';

export const WorldSimulationProposalRequestSchema =
  WorldTransitionProposalSubmissionV1Schema;

export const WorldSimulationSystemProposalRequestSchema =
  WorldSystemProposalSubmissionV1Schema;

export const WorldSimulationAdjudicateRequestSchema = z.strictObject({
  proposalId: z.uuid(),
});

export const WorldSimulationApplyRequestSchema = z.strictObject({
  proposalId: z.uuid(),
  verdictId: z.uuid().optional(),
});
