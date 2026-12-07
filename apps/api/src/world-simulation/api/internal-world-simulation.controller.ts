import type { WorldTransitionProposalSubmissionV1 } from '@daoyou/contracts/world-simulation';
import {
  Controller,
  Get,
  Inject,
  Post,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Access } from '@server/auth/access.js';
import { apiErrorFilter } from '@server/http/error-filter.js';
import { JsonBody } from '@server/http/json-body.js';
import { ZodPipe } from '@server/http/zod.pipe.js';
import {
  WorldSimulationConflictError,
  WorldSimulationNotFoundError,
} from '@server/lib/repositories/world-simulation/errors.js';
import { InternalCronGuard } from '@server/runtime/internal-cron.guard.js';
import { ZodError, type z } from 'zod';
import {
  WorldSimulationExecutionError,
  WorldSimulationValidationError,
} from '../application/errors.js';
import { WorldSimulationExecutorService } from '../application/executor.js';
import { WorldSimulationProposalService } from '../application/proposals.js';
import { WorldSimulationSeedService } from '../application/seed.js';
import { WorldSimulationStateService } from '../application/state.js';
import {
  WorldSimulationAdjudicateRequestSchema,
  WorldSimulationApplyRequestSchema,
  WorldSimulationProposalRequestSchema,
  WorldSimulationSystemProposalRequestSchema,
} from './requests.js';

const WorldSimulationErrors = apiErrorFilter((error) => {
  if (error instanceof ZodError) {
    return Response.json(
      {
        success: false,
        error: 'Invalid world-simulation request',
        details: error.issues,
      },
      { status: 400 },
    );
  }
  if (error instanceof WorldSimulationNotFoundError) {
    return Response.json(
      { success: false, error: error.message },
      { status: 404 },
    );
  }
  if (error instanceof WorldSimulationConflictError) {
    return Response.json(
      { success: false, error: error.message },
      { status: 409 },
    );
  }
  if (error instanceof WorldSimulationValidationError) {
    return Response.json(
      { success: false, error: error.message, rejection: error.rejection },
      { status: 400 },
    );
  }
  if (error instanceof WorldSimulationExecutionError) {
    return Response.json(
      { success: false, error: error.message, rejection: error.rejection },
      { status: 409 },
    );
  }
  return undefined;
});

@Controller('internal/world-simulation')
@Access('public')
@UseGuards(InternalCronGuard)
@UseFilters(WorldSimulationErrors)
export class WorldSimulationInternalController {
  constructor(
    @Inject(WorldSimulationSeedService)
    private readonly seed: WorldSimulationSeedService,
    @Inject(WorldSimulationStateService)
    private readonly state: WorldSimulationStateService,
    @Inject(WorldSimulationProposalService)
    private readonly proposals: WorldSimulationProposalService,
    @Inject(WorldSimulationExecutorService)
    private readonly executor: WorldSimulationExecutorService,
  ) {}

  @Post('seed')
  initializeSeed() {
    return this.seed.initialize();
  }

  @Get('state')
  readState() {
    return this.state.snapshot();
  }

  @Post('proposals')
  submitProposal(
    @JsonBody(
      { fallback: undefined, limit: 300 * 1024 },
      new ZodPipe(WorldSimulationProposalRequestSchema),
    )
    body: WorldTransitionProposalSubmissionV1,
  ) {
    return this.proposals.submitPublic(body);
  }

  @Post('system-proposals')
  submitSystemProposal(
    @JsonBody(
      { fallback: undefined, limit: 300 * 1024 },
      new ZodPipe(WorldSimulationSystemProposalRequestSchema),
    )
    body: z.infer<typeof WorldSimulationSystemProposalRequestSchema>,
  ) {
    return this.proposals.submitSystem(body);
  }

  @Post('adjudicate')
  adjudicate(
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldSimulationAdjudicateRequestSchema),
    )
    body: z.infer<typeof WorldSimulationAdjudicateRequestSchema>,
  ) {
    return this.proposals.adjudicate(body);
  }

  @Post('apply')
  apply(
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldSimulationApplyRequestSchema),
    )
    body: z.infer<typeof WorldSimulationApplyRequestSchema>,
  ) {
    return this.executor.apply(body);
  }
}
