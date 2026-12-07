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
import type {
  DbClient,
  DbExecutor,
  DbTransaction,
} from '@server/lib/drizzle/db.js';
import { worldSimulationVerdicts } from '@server/lib/drizzle/schema.js';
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
import { and, eq, ne } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  assembleWorldSimulationCatalog,
  assembleWorldSimulationState,
  withWorldSimulationStateSnapshot,
  type WorldStateAssembly,
} from './catalogState.js';
import { WorldSimulationValidationError } from './errors.js';
import {
  evaluateGrowthSettlement,
  loadGrowthSettlementTicks,
} from './growth.js';
import {
  checkWorldMutationProgramHash,
  sha256ProgramHasher,
} from './programHash.js';
import { verifyBaishuiSeedContent } from './seedPlan.js';
import { extractSqlState, isUniqueViolationError } from './sqlstate.js';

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

  private rejectedRecord(
    proposal: WorldProposalV1,
    decidedAtWorldRevision: number,
    rationale: string,
  ): WorldTransitionVerdictRecordV1 {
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
  }

  private duplicateHashRejectedRecord(
    record: WorldTransitionVerdictRecordV1,
  ): WorldTransitionVerdictRecordV1 {
    const verdict = WorldTransitionVerdictV1Schema.parse({
      version: 1,
      kind: 'world.transition.verdict',
      verdictId: randomUUID(),
      proposalId: record.verdict.proposalId,
      worldId: record.verdict.worldId,
      originalProgramHash: record.verdict.originalProgramHash,
      decision: 'rejected',
      rationale:
        'An executable verdict already exists for this adjudicated program hash; recurring duplicate programs are rejected in V1.',
      changes: [],
    });
    return WorldTransitionVerdictRecordV1Schema.parse({
      version: WORLD_SIMULATION_CONTRACT_VERSION,
      kind: 'world.transition.verdict.record',
      decidedBy: 'rules',
      decidedAt: new Date().toISOString(),
      decidedAtWorldRevision: record.decidedAtWorldRevision,
      verdict,
    });
  }

  private async findExecutableVerdictForHash(
    executor: DbExecutor,
    worldId: string,
    adjudicatedProgramHash: string,
  ): Promise<{ proposalId: string; verdictId: string } | null> {
    const [row] = await executor
      .select({
        proposalId: worldSimulationVerdicts.proposalId,
        verdictId: worldSimulationVerdicts.verdictId,
      })
      .from(worldSimulationVerdicts)
      .where(
        and(
          eq(worldSimulationVerdicts.worldId, worldId),
          ne(worldSimulationVerdicts.decision, 'rejected'),
          eq(
            worldSimulationVerdicts.adjudicatedProgramHash,
            adjudicatedProgramHash,
          ),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  private async buildAdjudicationRecord(
    proposal: WorldProposalV1,
    assembly: WorldStateAssembly,
    tx: DbTransaction,
  ): Promise<WorldTransitionVerdictRecordV1> {
    const world = assembly.world;
    const decidedAtWorldRevision = world.revision;
    if (proposal.baseWorldRevision > world.revision) {
      throw new WorldSimulationConflictError(
        'proposal',
        proposal.proposalId,
        'the proposal base revision is ahead of the snapshot world revision',
      );
    }
    const reject = (rationale: string) =>
      this.rejectedRecord(proposal, decidedAtWorldRevision, rationale);

    const hashCheck = checkWorldMutationProgramHash({
      program: proposal.originalProgram,
      expectedHash: proposal.originalProgramHash,
    });
    if (!hashCheck.ok) {
      return reject(
        rejectionMessage(
          'The stored program does not match its original hash',
          hashCheck.rejection.message,
        ),
      );
    }
    if (proposal.baseWorldRevision !== world.revision) {
      return reject(
        `Proposal base world revision ${proposal.baseWorldRevision} is stale; the world is at revision ${world.revision}.`,
      );
    }
    if (proposal.tick > world.tick) {
      return reject(
        `Proposal tick ${proposal.tick} is ahead of the world tick ${world.tick}.`,
      );
    }

    const validation = validateWorldSimulationProgram({
      worldId: proposal.worldId,
      actor: proposal.actor,
      program: proposal.originalProgram,
      catalog: assembly.catalog,
      programHash: proposal.originalProgramHash,
      hasher: sha256ProgramHasher,
    });
    if (!validation.ok) {
      return reject(
        rejectionMessage(
          `Rules rejected ${validation.rejection.code}`,
          validation.rejection.message,
        ),
      );
    }

    const settledGrowthTicksByStock = await loadGrowthSettlementTicks(tx, {
      worldId: world.worldId,
      tick: world.tick,
      state: assembly.state,
      program: proposal.originalProgram,
    });
    const growth = evaluateGrowthSettlement({
      program: proposal.originalProgram,
      state: assembly.state,
      catalog: assembly.catalog,
      tick: world.tick,
      settledGrowthTicksByStock,
    });
    if (!growth.ok) {
      return reject(
        rejectionMessage(`Rules rejected ${growth.code}`, growth.message),
      );
    }

    const duplicate = await this.findExecutableVerdictForHash(
      tx,
      world.worldId,
      proposal.originalProgramHash,
    );
    if (duplicate && duplicate.proposalId !== proposal.proposalId) {
      return reject(
        `An executable verdict ${duplicate.verdictId} already exists for adjudicated program hash ${proposal.originalProgramHash}; recurring duplicate programs are rejected in V1.`,
      );
    }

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
    return WorldTransitionVerdictRecordV1Schema.parse({
      version: WORLD_SIMULATION_CONTRACT_VERSION,
      kind: 'world.transition.verdict.record',
      decidedBy: 'rules',
      decidedAt: new Date().toISOString(),
      decidedAtWorldRevision,
      verdict,
    });
  }

  private async persistVerdict(
    proposalId: string,
    initial: WorldTransitionVerdictRecordV1,
  ): Promise<WorldVerdictResult> {
    let record = initial;
    let duplicateHashFallback = false;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.db.transaction((tx) =>
          insertVerdictIdempotent(tx, record),
        );
      } catch (error) {
        if (error instanceof WorldSimulationConflictError) {
          const replay = await getVerdictForProposal(this.db, proposalId);
          if (replay) return { created: false, verdict: replay };
          throw error;
        }
        if (!isUniqueViolationError(error)) throw error;
        const replay = await getVerdictForProposal(this.db, proposalId);
        if (replay) return { created: false, verdict: replay };
        if (duplicateHashFallback) {
          throw new WorldSimulationConflictError(
            'verdict',
            proposalId,
            'a duplicate executable program hash could not be rejected',
          );
        }
        console.warn(
          '[world-simulation] duplicate executable adjudicated hash; persisting a rejected verdict',
          {
            proposalId,
            sqlState: extractSqlState(error),
          },
        );
        duplicateHashFallback = true;
        record = this.duplicateHashRejectedRecord(record);
      }
    }
    throw new WorldSimulationConflictError(
      'verdict',
      proposalId,
      'the verdict could not be persisted',
    );
  }

  async adjudicate(input: { proposalId: string }): Promise<WorldVerdictResult> {
    verifyBaishuiSeedContent();
    const proposal = await getProposal(this.db, input.proposalId);
    if (!proposal) {
      throw new WorldSimulationNotFoundError('proposal', input.proposalId);
    }
    const existing = await getVerdictForProposal(this.db, input.proposalId);
    if (existing) return { created: false, verdict: existing };

    const record = await withWorldSimulationStateSnapshot(
      this.db,
      async (tx) => {
        const assembly = await assembleWorldSimulationState(tx);
        return this.buildAdjudicationRecord(proposal, assembly, tx);
      },
    );
    return this.persistVerdict(proposal.proposalId, record);
  }
}
