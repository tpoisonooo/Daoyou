import { AiService } from '@nestjs/ai';
import { Inject, Injectable } from '@nestjs/common';
import { isBackgroundLlmEnabled } from '@server/lib/config/environment.js';
import { aiDeadlineSignal } from '@server/llm/call-options.js';
import { WorldSimulationAgentDisabledError, WorldSimulationAgentOutputError } from './errors.js';
import {
  renderWorldActorProposalPrompt,
  renderWorldHeavenVerdictPrompt,
} from './prompts.js';
import {
  WORLD_AGENT_ACTOR_PROPOSAL_LABEL,
  WORLD_AGENT_HEAVEN_VERDICT_LABEL,
  WORLD_AGENT_MODEL_ALIAS,
  WorldAgentPlanSchema,
  WorldHeavenDecisionSchema,
  type WorldAgentGeneratedDecision,
  type WorldAgentGeneratedPlan,
  type WorldAgentViewV1,
  type WorldHeavenViewV1,
} from './types.js';

function assertBackgroundLlmEnabled(): void {
  if (!isBackgroundLlmEnabled()) {
    throw new WorldSimulationAgentDisabledError(
      'World agents require BACKGROUND_LLM_JOBS=on for native model calls; use fake mode for deterministic local runs.',
    );
  }
}

@Injectable()
export class WorldSimulationNativeAgentService {
  constructor(@Inject(AiService) private readonly ai: AiService) {}

  async propose(view: WorldAgentViewV1): Promise<WorldAgentGeneratedPlan> {
    assertBackgroundLlmEnabled();
    const { system, user } = renderWorldActorProposalPrompt(view);
    const response = await this.ai.generateObject({
      model: WORLD_AGENT_MODEL_ALIAS,
      instructions: system,
      prompt: user,
      schema: WorldAgentPlanSchema,
      schemaName: 'WorldAgentProposalPlan',
      label: WORLD_AGENT_ACTOR_PROPOSAL_LABEL,
      abortSignal: aiDeadlineSignal(20_000),
      maxOutputTokens: 900,
    });
    const parsed = WorldAgentPlanSchema.safeParse(response.object);
    if (!parsed.success) {
      throw new WorldSimulationAgentOutputError(
        `Native actor proposal failed schema validation: ${parsed.error.issues[0]?.message ?? 'unknown issue'}`,
      );
    }
    return {
      plan: parsed.data,
      provider: {
        provider: 'native',
        label: WORLD_AGENT_ACTOR_PROPOSAL_LABEL,
        degraded: false,
      },
    };
  }

  async adjudicate(
    view: WorldHeavenViewV1,
  ): Promise<WorldAgentGeneratedDecision> {
    assertBackgroundLlmEnabled();
    const { system, user } = renderWorldHeavenVerdictPrompt(view);
    const response = await this.ai.generateObject({
      model: WORLD_AGENT_MODEL_ALIAS,
      instructions: system,
      prompt: user,
      schema: WorldHeavenDecisionSchema,
      schemaName: 'WorldHeavenVerdict',
      label: WORLD_AGENT_HEAVEN_VERDICT_LABEL,
      abortSignal: aiDeadlineSignal(30_000),
      maxOutputTokens: 2400,
    });
    const parsed = WorldHeavenDecisionSchema.safeParse(response.object);
    if (!parsed.success) {
      throw new WorldSimulationAgentOutputError(
        `Native Heaven verdict failed schema validation: ${parsed.error.issues[0]?.message ?? 'unknown issue'}`,
      );
    }
    return {
      decision: parsed.data,
      provider: {
        provider: 'native',
        label: WORLD_AGENT_HEAVEN_VERDICT_LABEL,
        degraded: false,
      },
    };
  }
}
