import { z } from 'zod';
import {
  WORLD_AGENT_FAKE_DECISIONS,
  WORLD_AGENT_MODES,
  WORLD_AGENT_SUBJECT_IDS,
} from './types.js';

export const WorldAgentSubjectSchema = z.enum(WORLD_AGENT_SUBJECT_IDS);
export const WorldAgentModeSchema = z.enum(WORLD_AGENT_MODES);
export const WorldAgentFakeDecisionSchema = z.enum(WORLD_AGENT_FAKE_DECISIONS);

export const WorldAgentRunRequestSchema = z
  .strictObject({
    subject: WorldAgentSubjectSchema,
    mode: WorldAgentModeSchema.default('auto'),
    fakeDecision: WorldAgentFakeDecisionSchema.optional(),
  })
  .superRefine((input, ctx) => {
    if (input.fakeDecision !== undefined && input.mode === 'native') {
      ctx.addIssue({
        code: 'custom',
        message: 'fakeDecision is only valid in fake mode',
        path: ['fakeDecision'],
      });
    }
  });

export const WorldAgentAdjudicateRequestSchema = z
  .strictObject({
    proposalId: z.uuid(),
    mode: WorldAgentModeSchema.default('auto'),
    fakeDecision: WorldAgentFakeDecisionSchema.optional(),
  })
  .superRefine((input, ctx) => {
    if (input.fakeDecision !== undefined && input.mode === 'native') {
      ctx.addIssue({
        code: 'custom',
        message: 'fakeDecision is only valid in fake mode',
        path: ['fakeDecision'],
      });
    }
  });

export const WorldAgentAdjudicatePendingRequestSchema = z.strictObject({
  mode: WorldAgentModeSchema.default('auto'),
  limit: z.number().int().min(1).max(4).default(1),
});
