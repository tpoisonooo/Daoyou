import {
  Controller,
  Get,
  Inject,
  Param,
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
import { WorldSimulationValidationError } from '../application/errors.js';
import { WorldSimulationAgentService } from './agents.service.js';
import {
  WorldSimulationAgentDisabledError,
  WorldSimulationAgentOutputError,
} from './errors.js';
import {
  WorldAgentAdjudicatePendingRequestSchema,
  WorldAgentAdjudicateRequestSchema,
  WorldAgentRunRequestSchema,
  WorldAgentSubjectSchema,
} from './requests.js';
import type { WorldAgentSubjectId } from './types.js';

const WorldAgentErrors = apiErrorFilter((error) => {
  if (error instanceof ZodError) {
    return Response.json(
      {
        success: false,
        error: 'Invalid world agent request',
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
  if (error instanceof WorldSimulationAgentDisabledError) {
    return Response.json(
      { success: false, error: error.message },
      { status: 503 },
    );
  }
  if (error instanceof WorldSimulationAgentOutputError) {
    return Response.json(
      { success: false, error: error.message },
      { status: 502 },
    );
  }
  return undefined;
});

/** Internal-only control surface for controlled agent runs. */
@Controller('internal/world-simulation/agents')
@Access('public')
@UseGuards(InternalCronGuard)
@UseFilters(WorldAgentErrors)
export class WorldSimulationAgentsInternalController {
  constructor(
    @Inject(WorldSimulationAgentService)
    private readonly agents: WorldSimulationAgentService,
  ) {}

  @Post('run')
  run(
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldAgentRunRequestSchema),
    )
    body: z.infer<typeof WorldAgentRunRequestSchema>,
  ) {
    return this.agents.run(body);
  }

  @Post('adjudicate')
  adjudicate(
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldAgentAdjudicateRequestSchema),
    )
    body: z.infer<typeof WorldAgentAdjudicateRequestSchema>,
  ) {
    return this.agents.adjudicate(body);
  }

  @Post('adjudicate-pending')
  adjudicatePending(
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldAgentAdjudicatePendingRequestSchema),
    )
    body: z.infer<typeof WorldAgentAdjudicatePendingRequestSchema>,
  ) {
    return this.agents.adjudicatePending(body);
  }

  @Get('views/:subject')
  view(
    @Param('subject', new ZodPipe(WorldAgentSubjectSchema))
    subject: WorldAgentSubjectId,
  ) {
    return this.agents.inspectView(subject);
  }
}
