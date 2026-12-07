import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { LlmModule } from '../llm/llm.module.js';
import { InternalCronGuard } from '../runtime/internal-cron.guard.js';
import { WorldSimulationActorViewService } from './agents/actorView.js';
import { WorldSimulationHeavenService } from './agents/adjudication.js';
import { WorldSimulationAgentService } from './agents/agents.service.js';
import { WorldSimulationFakeAgentService } from './agents/fakeAgents.js';
import { WorldSimulationAgentsInternalController } from './agents/internal-world-simulation-agents.controller.js';
import { WorldSimulationNativeAgentService } from './agents/nativeAgents.js';
import { WorldSimulationInternalController } from './api/internal-world-simulation.controller.js';
import { WorldSimulationExecutorService } from './application/executor.js';
import { WorldSimulationProposalService } from './application/proposals.js';
import { WorldSimulationSeedService } from './application/seed.js';
import { WorldSimulationStateService } from './application/state.js';

@Module({
  imports: [DatabaseModule, LlmModule],
  controllers: [
    WorldSimulationInternalController,
    WorldSimulationAgentsInternalController,
  ],
  providers: [
    WorldSimulationSeedService,
    WorldSimulationStateService,
    WorldSimulationProposalService,
    WorldSimulationExecutorService,
    WorldSimulationActorViewService,
    WorldSimulationFakeAgentService,
    WorldSimulationNativeAgentService,
    WorldSimulationHeavenService,
    WorldSimulationAgentService,
    InternalCronGuard,
  ],
})
export class WorldSimulationModule {}
