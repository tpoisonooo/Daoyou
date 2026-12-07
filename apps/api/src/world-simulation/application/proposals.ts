import {
  WORLD_SIMULATION_CONTRACT_VERSION,
  WorldTransitionVerdictRecordV1Schema,
  parseWorldTransitionProposalSubmission,
  type WorldTransitionVerdictRecordV1,
} from '@daoyou/contracts/world-simulation';
import {
  WorldTransitionVerdictV1Schema,
  type WorldStateV1,
} from '@daoyou/game-domain/world-simulation';
import { validateWorldSimulationProgram } from '@daoyou/game-rules/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import type { DbClient } from '@server/lib/drizzle/db.js';
import {
  WorldSimulationConflictError,
  WorldSimulationNotFoundError,
} from '@server/lib/repositories/world-simulation/errors.js';
import {
  WorldSystemTransitionProposalV1Schema,
  getProposal,
  getVerdictForProposal,
  insertProposalIdempotent,
  insertSystemProposalIdempotent,
  insertVerdictIdempotent,
  type WorldProposalV1,
  type WorldSystemTransitionProposalV1,
} from '@server/lib/repositories/world-simulation/proposalRepository.js';
import { readWorldStateOrThrow } from '@server/lib/repositories/world-simulation/worldStateRepository.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { assembleWorldSimulationCatalog } from './catalogState.js';
import { WorldSimulationValidationError } from './errors.js';
import {
  checkWorldMutationProgramHash,
  sha256ProgramHasher,
} from './programHash.js';
import { verifyBaishuiSeedContent } from './seedPlan.js';

export const WorldSystemProposalSubmissionV1Schema = z.strictObject({
  version: z.literal(WORLD_SIMULATION_CONTRACT_VERSION),
  kind: z.literal('world.transition.proposal.submission'),
  proposal: WorldSystemTransitionProposalV1Schema,
});

export interface WorldProposalSubmitResult<
  TProposal extends WorldProposalV1 = WorldProposalV1,
> {
  created: boolean;
  proposal: TProposal;
  worldRevision: number;
}

export interface WorldVerdictResult {
  created: boolean;
  verdict: WorldTransitionVerdictRecordV1;
}

function rejectionMessage(prefix: string, message: string): string {
  return `${prefix}: ${message}`.slice(0, 4000);
}

@Injectable()
export class WorldSimulationProposalService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: DbClient) {}

  private async precheck(proposal: WorldProposalV1): Promise<WorldStateV1> {
    verifyBaishuiSeedContent();
    const world = await readWorldStateOrThrow(this.db, proposal.worldId);
    if (proposal.baseWorldRevision > world.revision) {
      throw new WorldSimulationConflictError(
        'proposal',
        proposal.proposalId,
        `base world revision ${proposal.baseWorldRevision} is ahead of the current world revision ${world.revision}`,
      );
    }
    if (proposal.tick > world.tick) {
      throw new WorldSimulationConflictError(
        'proposal',
        proposal.proposalId,
        `proposal tick ${proposal.tick} is ahead of the current world tick ${world.tick}`,
      );
    }
    const hashCheck = checkWorldMutationProgramHash({
      program: proposal.originalProgram,
      expectedHash: proposal.originalProgramHash,
    });
    if (!hashCheck.ok) {
      throw new WorldSimulationValidationError(hashCheck.rejection);
    }
    const { catalog } = await assembleWorldSimulationCatalog(this.db);
    const validation = validateWorldSimulationProgram({
      worldId: proposal.worldId,
      actor: proposal.actor,
      program: proposal.originalProgram,
      catalog,
      programHash: proposal.originalProgramHash,
      hasher: sha256ProgramHasher,
    });
    if (!validation.ok) {
      throw new WorldSimulationValidationError(validation.rejection);
    }
    return world;
  }

  /** Public/agent submission. The domain schema rejects the world actor. */
  async submitPublic(input: unknown): Promise<WorldProposalSubmitResult> {
    const submission = parseWorldTransitionProposalSubmission(input);
    const world = await this.precheck(submission.proposal);
    const result = await insertProposalIdempotent(this.db, submission.proposal);
    return {
      created: result.created,
      proposal: result.proposal,
      worldRevision: world.revision,
    };
  }

  /** Internal system/world submission used by deterministic world events. */
  async submitSystem(
    input: unknown,
  ): Promise<WorldProposalSubmitResult<WorldSystemTransitionProposalV1>> {
    const submission = WorldSystemProposalSubmissionV1Schema.parse(input);
    const world = await this.precheck(submission.proposal);
    const result = await insertSystemProposalIdempotent(
      this.db,
      submission.proposal,
    );
    return {
      created: result.created,
      proposal: result.proposal,
      worldRevision: world.revision,
    };
  }

  async adjudicate(input: { proposalId: string }): Promise<WorldVerdictResult> {
    verifyBaishuiSeedContent();
    const proposal = await getProposal(this.db, input.proposalId);
    if (!proposal) {
      throw new WorldSimulationNotFoundError('proposal', input.proposalId);
    }
    const existing = await getVerdictForProposal(this.db, input.proposalId);
    if (existing) return { created: false, verdict: existing };

    const world = await readWorldStateOrThrow(this.db, proposal.worldId);
    const decidedAtWorldRevision = world.revision;
    const reject = (rationale: string): WorldTransitionVerdictRecordV1 => {
      const verdict = WorldTransitionVerdictV1Schema.parse({
        version: 1,
        kind: 'world.transition.verdict',
        verdictId: randomUUID(),
        proposalId: proposal.proposalId,
        worldId: proposal.worldId,
        originalProgramHash: proposal.originalProgramHash,
        decision: 'rejected',
        rationale: rationale.slice(0, 4000),
        changes: [],
      });
      return WorldTransitionVerdictRecordV1Schema.parse({
        version: WORLD_SIMULATION_CONTRACT_VERSION,
        kind: 'world.transition.verdict.record',
        decidedBy: 'rules',
        decidedAt: new Date().toISOString(),
        decidedAtWorldRevision,
        verdict,
      });
    };

    let record: WorldTransitionVerdictRecordV1;
    const hashCheck = checkWorldMutationProgramHash({
      program: proposal.originalProgram,
      expectedHash: proposal.originalProgramHash,
    });
    if (!hashCheck.ok) {
      record = reject(
        rejectionMessage(
          'The stored program does not match its original hash',
          hashCheck.rejection.message,
        ),
      );
    } else if (proposal.baseWorldRevision !== world.revision) {
      record = reject(
        `Proposal base world revision ${proposal.baseWorldRevision} is stale; the world is at revision ${world.revision}.`,
      );
    } else if (proposal.tick > world.tick) {
      record = reject(
        `Proposal tick ${proposal.tick} is ahead of the world tick ${world.tick}.`,
      );
    } else {
      const { catalog } = await assembleWorldSimulationCatalog(this.db);
      const validation = validateWorldSimulationProgram({
        worldId: proposal.worldId,
        actor: proposal.actor,
        program: proposal.originalProgram,
        catalog,
        programHash: proposal.originalProgramHash,
        hasher: sha256ProgramHasher,
      });
      if (!validation.ok) {
        record = reject(
          rejectionMessage(
            `Rules rejected ${validation.rejection.code}`,
            validation.rejection.message,
          ),
        );
      } else {
        const verdict = WorldTransitionVerdictV1Schema.parse({
          version: 1,
          kind: 'world.transition.verdict',
          verdictId: randomUUID(),
          proposalId: proposal.proposalId,
          worldId: proposal.worldId,
          originalProgramHash: proposal.originalProgramHash,
          decision: 'approved',
          rationale:
            'Deterministic rules precheck passed; the original program is approved unchanged.',
          changes: [],
          adjudicatedProgram: proposal.originalProgram,
          adjudicatedProgramHash: proposal.originalProgramHash,
        });
        record = WorldTransitionVerdictRecordV1Schema.parse({
          version: WORLD_SIMULATION_CONTRACT_VERSION,
          kind: 'world.transition.verdict.record',
          decidedBy: 'rules',
          decidedAt: new Date().toISOString(),
          decidedAtWorldRevision,
          verdict,
        });
      }
    }

    try {
      return await this.db.transaction((tx) =>
        insertVerdictIdempotent(tx, record),
      );
    } catch (error) {
      if (error instanceof WorldSimulationConflictError) {
        const replay = await getVerdictForProposal(this.db, input.proposalId);
        if (replay) return { created: false, verdict: replay };
      }
      throw error;
    }
  }
}
