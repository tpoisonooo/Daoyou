import {
  WORLD_SIMULATION_WORLD_ID,
} from '@daoyou/game-content/world-simulation';
import type { WorldTransitionProposalV1 } from '@daoyou/game-domain/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import { isBackgroundLlmEnabled } from '@server/lib/config/environment.js';
import type { DbClient } from '@server/lib/drizzle/db.js';
import { WorldSimulationNotFoundError } from '@server/lib/repositories/world-simulation/errors.js';
import {
  claimProposalsForAdjudication,
  getProposal,
  getVerdictForProposal,
  type WorldProposalV1,
} from '@server/lib/repositories/world-simulation/proposalRepository.js';
import { randomUUID } from 'node:crypto';
import { WorldSimulationProposalService } from '../application/proposals.js';
import { WorldSimulationActorViewService } from './actorView.js';
import { WorldSimulationHeavenService } from './adjudication.js';
import {
  WorldSimulationAgentDisabledError,
  WorldSimulationAgentOutputError,
} from './errors.js';
import { WorldSimulationFakeAgentService } from './fakeAgents.js';
import { WorldSimulationNativeAgentService } from './nativeAgents.js';
import { buildWorldAgentProposal } from './proposalFactory.js';
import type {
  WorldAgentAdjudicateInput,
  WorldAgentAdjudicatePendingInput,
  WorldAgentAdjudicateResult,
  WorldAgentFakeDecision,
  WorldAgentGeneratedDecision,
  WorldAgentGeneratedPlan,
  WorldAgentMode,
  WorldAgentPendingResult,
  WorldAgentProvider,
  WorldAgentProviderInfo,
  WorldAgentRunInput,
  WorldAgentRunResult,
  WorldAgentSubjectId,
  WorldAgentViewV1,
  WorldHeavenViewV1,
} from './types.js';

function isTransitionProposal(
  proposal: WorldProposalV1,
): proposal is WorldTransitionProposalV1 {
  return proposal.actor.kind !== 'world';
}

function generationProvider(
  info: WorldAgentProviderInfo,
): WorldAgentProvider {
  return info.provider === 'native' ? 'native' : 'fake';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

@Injectable()
export class WorldSimulationAgentService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: DbClient,
    @Inject(WorldSimulationProposalService)
    private readonly proposals: WorldSimulationProposalService,
    @Inject(WorldSimulationActorViewService)
    private readonly views: WorldSimulationActorViewService,
    @Inject(WorldSimulationFakeAgentService)
    private readonly fake: WorldSimulationFakeAgentService,
    @Inject(WorldSimulationNativeAgentService)
    private readonly native: WorldSimulationNativeAgentService,
    @Inject(WorldSimulationHeavenService)
    private readonly heaven: WorldSimulationHeavenService,
  ) {}

  private resolveMode(requested: WorldAgentMode): WorldAgentProvider {
    if (requested === 'fake') return 'fake';
    if (requested === 'native') {
      if (!isBackgroundLlmEnabled()) {
        throw new WorldSimulationAgentDisabledError(
          'Native world agents require BACKGROUND_LLM_JOBS=on; use fake mode for deterministic local runs.',
        );
      }
      return 'native';
    }
    return isBackgroundLlmEnabled() ? 'native' : 'fake';
  }

  private assertFakeDecisionAllowed(
    mode: WorldAgentProvider,
    fakeDecision: WorldAgentFakeDecision | undefined,
  ): void {
    if (fakeDecision !== undefined && mode === 'native') {
      throw new WorldSimulationAgentOutputError(
        'fakeDecision is only valid when the resolved agent mode is fake',
      );
    }
  }

  private fallbackPlan(
    view: WorldAgentViewV1,
    error: unknown,
  ): WorldAgentGeneratedPlan {
    const fallback = this.fake.propose(view);
    return {
      plan: fallback.plan,
      provider: {
        ...fallback.provider,
        degraded: true,
        degradedReason: `native actor proposal failed: ${errorMessage(error)}`,
      },
    };
  }

  private async generatePlan(
    view: WorldAgentViewV1,
    mode: WorldAgentProvider,
  ): Promise<WorldAgentGeneratedPlan> {
    if (mode === 'fake') return this.fake.propose(view);
    try {
      return await this.native.propose(view);
    } catch (error) {
      console.warn(
        '[world-simulation] native actor proposal failed; using deterministic fallback',
        { error: errorMessage(error) },
      );
      return this.fallbackPlan(view, error);
    }
  }

  private fallbackDecision(input: {
    view: WorldHeavenViewV1;
    proposal: WorldTransitionProposalV1;
    error: unknown;
  }): WorldAgentGeneratedDecision {
    const fallback = this.fake.adjudicate({
      view: input.view,
      proposal: input.proposal,
    });
    return {
      decision: fallback.decision,
      provider: {
        ...fallback.provider,
        degraded: true,
        degradedReason: `native Heaven verdict failed: ${errorMessage(input.error)}`,
      },
    };
  }

  private async generateDecision(input: {
    view: WorldHeavenViewV1;
    proposal: WorldTransitionProposalV1;
    mode: WorldAgentProvider;
    fakeDecision?: WorldAgentFakeDecision;
  }): Promise<WorldAgentGeneratedDecision> {
    if (input.mode === 'fake') {
      return this.fake.adjudicate({
        view: input.view,
        proposal: input.proposal,
        ...(input.fakeDecision === undefined
          ? {}
          : { fakeDecision: input.fakeDecision }),
      });
    }
    try {
      return await this.native.adjudicate(input.view);
    } catch (error) {
      console.warn(
        '[world-simulation] native Heaven verdict failed; using deterministic fallback',
        { error: errorMessage(error) },
      );
      return this.fallbackDecision({
        view: input.view,
        proposal: input.proposal,
        error,
      });
    }
  }

  async run(input: WorldAgentRunInput): Promise<WorldAgentRunResult> {
    const mode = this.resolveMode(input.mode);
    this.assertFakeDecisionAllowed(mode, input.fakeDecision);
    const view = await this.views.build(input.subject);
    let generated = await this.generatePlan(view, mode);
    let proposal: WorldTransitionProposalV1;
    try {
      proposal = buildWorldAgentProposal(
        view,
        generated.plan,
        generationProvider(generated.provider),
      );
    } catch (error) {
      if (generationProvider(generated.provider) !== 'native') throw error;
      console.warn(
        '[world-simulation] native actor proposal was not executable; using deterministic fallback',
        { error: errorMessage(error) },
      );
      generated = this.fallbackPlan(view, error);
      proposal = buildWorldAgentProposal(
        view,
        generated.plan,
        generationProvider(generated.provider),
      );
    }
    const submission = await this.proposals.submitPublic({
      version: 1,
      kind: 'world.transition.proposal.submission',
      proposal,
    });
    const adjudicated = await this.adjudicateProposal({
      proposalId: proposal.proposalId,
      mode: generationProvider(generated.provider),
      ...(input.fakeDecision === undefined
        ? {}
        : { fakeDecision: input.fakeDecision }),
    });
    return {
      proposal,
      submission: {
        created: submission.created,
        worldRevision: submission.worldRevision,
        proposal,
      },
      verdict: adjudicated.verdict,
      verdictCreated: adjudicated.created,
      proposalProvider: generated.provider,
      verdictProvider: adjudicated.provider,
    };
  }

  async adjudicate(
    input: WorldAgentAdjudicateInput,
  ): Promise<WorldAgentAdjudicateResult> {
    const mode = this.resolveMode(input.mode);
    this.assertFakeDecisionAllowed(mode, input.fakeDecision);
    return this.adjudicateProposal({
      proposalId: input.proposalId,
      mode,
      ...(input.fakeDecision === undefined
        ? {}
        : { fakeDecision: input.fakeDecision }),
    });
  }

  private async adjudicateProposal(input: {
    proposalId: string;
    mode: WorldAgentProvider;
    fakeDecision?: WorldAgentFakeDecision;
  }): Promise<WorldAgentAdjudicateResult> {
    const proposal = await getProposal(this.db, input.proposalId);
    if (!proposal) {
      throw new WorldSimulationNotFoundError('proposal', input.proposalId);
    }
    if (!isTransitionProposal(proposal)) {
      const result = await this.proposals.adjudicate({
        proposalId: input.proposalId,
      });
      return {
        verdict: result.verdict,
        created: result.created,
        provider: {
          provider: 'rules',
          label: 'world-simulation-rules-adjudication',
          degraded: false,
        },
      };
    }
    const existing = await getVerdictForProposal(
      this.db,
      input.proposalId,
    );
    if (existing) {
      return {
        verdict: existing,
        created: false,
        provider: {
          provider: 'rules',
          label: 'world-simulation-existing-verdict',
          degraded: false,
        },
      };
    }
    const precheck = await this.heaven.precheck(proposal);
    if (!precheck.ok) {
      const rejected = await this.heaven.rejectWithRules({
        proposal,
        worldRevision: precheck.worldRevision,
        reason: precheck.reason,
      });
      return {
        verdict: rejected.verdict,
        created: rejected.created,
        provider: {
          provider: 'rules',
          label: 'world-simulation-deterministic-rejection',
          degraded: false,
        },
      };
    }
    const generated = await this.generateDecision({
      view: precheck.view,
      proposal,
      mode: input.mode,
      ...(input.fakeDecision === undefined
        ? {}
        : { fakeDecision: input.fakeDecision }),
    });
    const finalized = await this.heaven.finalize({
      proposal,
      decision: generated.decision,
    });
    return {
      verdict: finalized.verdict,
      created: finalized.created,
      provider: generated.provider,
    };
  }

  async adjudicatePending(
    input: WorldAgentAdjudicatePendingInput,
  ): Promise<WorldAgentPendingResult> {
    const mode = this.resolveMode(input.mode);
    const claimedBy = `world-agent:${process.pid}:${randomUUID().slice(0, 8)}`;
    const claimed = await this.db.transaction((tx) =>
      claimProposalsForAdjudication(tx, {
        worldId: WORLD_SIMULATION_WORLD_ID,
        claimedBy,
        limit: input.limit,
        leaseMs: 60_000,
      }),
    );
    const results: WorldAgentPendingResult['results'] = [];
    for (const item of claimed) {
      try {
        const result = await this.adjudicateProposal({
          proposalId: item.proposal.proposalId,
          mode,
        });
        results.push({
          proposalId: item.proposal.proposalId,
          status: 'adjudicated',
          verdict: result.verdict,
          created: result.created,
          provider: result.provider,
        });
      } catch (error) {
        console.error('[world-simulation] agent adjudication failed', {
          proposalId: item.proposal.proposalId,
          error: errorMessage(error),
        });
        results.push({
          proposalId: item.proposal.proposalId,
          status: 'failed',
          error: errorMessage(error),
        });
      }
    }
    return { claimed: claimed.length, results };
  }

  inspectView(subject: WorldAgentSubjectId): Promise<WorldAgentViewV1> {
    return this.views.build(subject);
  }
}
