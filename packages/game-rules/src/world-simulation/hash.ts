import {
  WorldMutationProgramV1Schema,
  WorldProgramHashSchema,
  WorldTransitionProposalV1Schema,
  WorldTransitionVerdictV1Schema,
  worldMutationProgramHashInput,
  worldMutationProgramsEqual,
  type WorldMutationProgramV1,
  type WorldProgramHash,
  type WorldTransitionProposalV1,
  type WorldTransitionVerdictV1,
} from '@daoyou/game-domain/world-simulation';

import {
  createWorldSimulationRejection,
  type WorldSimulationRejection,
} from './rejections.js';
import { firstZodIssueMessage } from './zod.js';

/** Hosts own cryptography. The rules package only supplies canonical JSON. */
export type WorldProgramHasher = (canonicalJson: string) => string;

export type WorldProgramHashVerification =
  | { ok: true; hash: WorldProgramHash }
  | { ok: false; rejection: WorldSimulationRejection };

function hashCanonicalProgram(
  program: WorldMutationProgramV1,
  hasher: WorldProgramHasher,
): WorldProgramHashVerification {
  let canonicalJson: string;
  try {
    canonicalJson = worldMutationProgramHashInput(program);
  } catch (error) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'invalid_program',
        error instanceof Error
          ? error.message
          : 'The mutation program is not canonicalizable',
      ),
    };
  }
  let digest: string;
  try {
    digest = hasher(canonicalJson);
  } catch {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'hash_provider_invalid',
        'The host program hasher threw',
      ),
    };
  }
  const parsed = WorldProgramHashSchema.safeParse(digest);
  if (!parsed.success) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'hash_provider_invalid',
        'The host program hasher must return a sha256: digest',
      ),
    };
  }
  return { ok: true, hash: parsed.data };
}

export function verifyWorldMutationProgramHash(input: {
  program: WorldMutationProgramV1;
  expectedHash: WorldProgramHash;
  hasher: WorldProgramHasher;
}): WorldProgramHashVerification {
  const expected = WorldProgramHashSchema.safeParse(input.expectedHash);
  if (!expected.success) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'hash_invalid',
        'The expected program hash is not a sha256: digest',
      ),
    };
  }
  const computed = hashCanonicalProgram(input.program, input.hasher);
  if (!computed.ok) return computed;
  if (computed.hash !== expected.data) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'hash_mismatch',
        'The program does not match its supplied hash',
      ),
    };
  }
  return computed;
}

export type VerifiedWorldTransition =
  | {
      ok: true;
      executable: false;
      decision: 'rejected';
      proposal: WorldTransitionProposalV1;
      verdict: WorldTransitionVerdictV1;
    }
  | {
      ok: true;
      executable: true;
      decision: 'approved' | 'revised';
      proposal: WorldTransitionProposalV1;
      verdict: WorldTransitionVerdictV1;
      program: WorldMutationProgramV1;
      programHash: WorldProgramHash;
    }
  | { ok: false; rejection: WorldSimulationRejection };

/**
 * Recomputes both hash inputs and returns only the adjudicated program.
 * The original program is never offered to an executor.
 */
export function verifyWorldTransitionVerdict(input: {
  proposal: unknown;
  verdict: unknown;
  hasher: WorldProgramHasher;
}): VerifiedWorldTransition {
  const proposal = WorldTransitionProposalV1Schema.safeParse(input.proposal);
  if (!proposal.success) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'invalid_transition',
        `Proposal: ${firstZodIssueMessage(proposal.error)}`,
      ),
    };
  }
  const verdict = WorldTransitionVerdictV1Schema.safeParse(input.verdict);
  if (!verdict.success) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'invalid_transition',
        `Verdict: ${firstZodIssueMessage(verdict.error)}`,
      ),
    };
  }
  if (
    proposal.data.proposalId !== verdict.data.proposalId ||
    proposal.data.worldId !== verdict.data.worldId
  ) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'invalid_transition',
        'The verdict does not belong to the proposal',
      ),
    };
  }

  const original = verifyWorldMutationProgramHash({
    program: proposal.data.originalProgram,
    expectedHash: proposal.data.originalProgramHash,
    hasher: input.hasher,
  });
  if (!original.ok) return original;
  if (verdict.data.originalProgramHash !== proposal.data.originalProgramHash) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'hash_mismatch',
        'The verdict references a different original program hash',
      ),
    };
  }

  if (verdict.data.decision === 'rejected') {
    return {
      ok: true,
      executable: false,
      decision: 'rejected',
      proposal: proposal.data,
      verdict: verdict.data,
    };
  }

  const adjudicatedProgram = verdict.data.adjudicatedProgram;
  const adjudicatedHash = verdict.data.adjudicatedProgramHash;
  if (!adjudicatedProgram || !adjudicatedHash) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'invalid_transition',
        'An executable verdict requires an adjudicated program and hash',
      ),
    };
  }
  const adjudicated = verifyWorldMutationProgramHash({
    program: adjudicatedProgram,
    expectedHash: adjudicatedHash,
    hasher: input.hasher,
  });
  if (!adjudicated.ok) return adjudicated;

  if (verdict.data.decision === 'approved') {
    if (
      !worldMutationProgramsEqual(
        proposal.data.originalProgram,
        adjudicatedProgram,
      )
    ) {
      return {
        ok: false,
        rejection: createWorldSimulationRejection(
          'validation',
          'invalid_transition',
          'An approved verdict must execute the original program unchanged',
        ),
      };
    }
  } else if (
    worldMutationProgramsEqual(
      proposal.data.originalProgram,
      adjudicatedProgram,
    )
  ) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'invalid_transition',
        'A revised verdict must execute a distinct adjudicated program',
      ),
    };
  }

  return {
    ok: true,
    executable: true,
    decision: verdict.data.decision,
    proposal: proposal.data,
    verdict: verdict.data,
    program: adjudicatedProgram,
    programHash: adjudicated.hash,
  };
}

export function parseWorldMutationProgram(
  input: unknown,
):
  | { ok: true; program: WorldMutationProgramV1 }
  | { ok: false; message: string } {
  const parsed = WorldMutationProgramV1Schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: firstZodIssueMessage(parsed.error) };
  }
  return { ok: true, program: parsed.data };
}
