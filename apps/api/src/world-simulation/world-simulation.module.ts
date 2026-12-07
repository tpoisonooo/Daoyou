import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { InternalCronGuard } from '../runtime/internal-cron.guard.js';
import { WorldSimulationInternalController } from './api/internal-world-simulation.controller.js';
import { WorldSimulationExecutorService } from './application/executor.js';
import { WorldSimulationProposalService } from './application/proposals.js';
import { WorldSimulationSeedService } from './application/seed.js';
import { WorldSimulationStateService } from './application/state.js';

@Module({
  imports: [DatabaseModule],
  controllers: [WorldSimulationInternalController],
  providers: [
    WorldSimulationSeedService,
    WorldSimulationStateService,
    WorldSimulationProposalService,
    WorldSimulationExecutorService,
    InternalCronGuard,
  ],
})
export class WorldSimulationModule {}
