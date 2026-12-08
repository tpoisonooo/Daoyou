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
  WorldSimulationIntegrityError,
  WorldSimulationNotFoundError,
} from '@server/lib/repositories/world-simulation/errors.js';
import { InternalCronGuard } from '@server/runtime/internal-cron.guard.js';
import { ZodError, z } from 'zod';
import { WorldSimulationClockService } from '../application/clock.js';
import {
  WorldSimulationExecutionError,
  WorldSimulationValidationError,
} from '../application/errors.js';

const WorldClockAdvanceRequestSchema = z.strictObject({
  maxTicks: z.number().int().min(1).max(24).optional(),
  /** Test-only clock instant; rejected in production by the service. */
  now: z.iso.datetime({ offset: true }).optional(),
});

export type WorldClockAdvanceRequest = z.infer<
  typeof WorldClockAdvanceRequestSchema
>;

const WorldClockErrors = apiErrorFilter((error) => {
  if (error instanceof ZodError) {
    return Response.json(
      {
        success: false,
        error: 'Invalid world-clock request',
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
  if (
    error instanceof WorldSimulationConflictError ||
    error instanceof WorldSimulationIntegrityError
  ) {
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

@Controller('internal/world-simulation/clock')
@Access('public')
@UseGuards(InternalCronGuard)
@UseFilters(WorldClockErrors)
export class WorldSimulationClockController {
  constructor(
    @Inject(WorldSimulationClockService)
    private readonly clock: WorldSimulationClockService,
  ) {}

  @Get()
  readClock() {
    return this.clock.readStatus();
  }

  @Post('advance')
  advance(
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldClockAdvanceRequestSchema),
    )
    body: WorldClockAdvanceRequest,
  ) {
    return this.clock.advance({
      ...(body.maxTicks === undefined ? {} : { maxTicks: body.maxTicks }),
      ...(body.now === undefined ? {} : { now: new Date(body.now) }),
      source: 'manual',
    });
  }
}
