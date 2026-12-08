import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { LlmModule } from '../llm/llm.module.js';
import { PlayerStateModule } from '../player/player-state.module.js';
import { InternalCronGuard } from '../runtime/internal-cron.guard.js';
import { WorldSimulationActorViewService } from './agents/actorView.js';
import { WorldSimulationHeavenService } from './agents/adjudication.js';
import { WorldSimulationAgentService } from './agents/agents.service.js';
import { WorldSimulationFakeAgentService } from './agents/fakeAgents.js';
import { WorldSimulationAgentsInternalController } from './agents/internal-world-simulation-agents.controller.js';
import { WorldSimulationNativeAgentService } from './agents/nativeAgents.js';
import { WorldSimulationClockController } from './api/internal-world-simulation-clock.controller.js';
import { WorldSimulationInternalController } from './api/internal-world-simulation.controller.js';
import { WorldSimulationClockService } from './application/clock.js';
import { WorldSimulationExecutorService } from './application/executor.js';
import { WorldSimulationProposalService } from './application/proposals.js';
import { WorldSimulationSeedService } from './application/seed.js';
import { WorldSimulationStateService } from './application/state.js';
import { WorldSimulationPlayerActionsService } from './player/playerActions.js';
import { WorldSimulationPlayerController } from './player/player.controller.js';
import { WorldSimulationPlayerService } from './player/player.service.js';
import { WorldSimulationTerminalDemoController } from './player/terminal-demo.controller.js';
import { WorldTerminalDemoService } from './player/terminalDemo.js';

@Module({
  imports: [DatabaseModule, LlmModule, PlayerStateModule],
  controllers: [
    WorldSimulationInternalController,
    WorldSimulationClockController,
    WorldSimulationAgentsInternalController,
    WorldSimulationPlayerController,
    WorldSimulationTerminalDemoController,
  ],
  providers: [
    WorldSimulationSeedService,
    WorldSimulationStateService,
    WorldSimulationProposalService,
    WorldSimulationExecutorService,
    WorldSimulationClockService,
    WorldSimulationActorViewService,
    WorldSimulationFakeAgentService,
    WorldSimulationNativeAgentService,
    WorldSimulationHeavenService,
    WorldSimulationAgentService,
    WorldSimulationPlayerActionsService,
    WorldSimulationPlayerService,
    WorldTerminalDemoService,
    InternalCronGuard,
  ],
  exports: [WorldSimulationClockService],
})
export class WorldSimulationModule {}
