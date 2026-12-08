import {
  Controller,
  HttpCode,
  Inject,
  Post,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Access } from '@server/auth/access.js';
import { apiErrorFilter } from '@server/http/error-filter.js';
import { redisLockErrorResponse } from '@server/lib/http/errors.js';
import {
  WorldSimulationConflictError,
  WorldSimulationIntegrityError,
  WorldSimulationNotFoundError,
} from '@server/lib/repositories/world-simulation/errors.js';
import { InternalCronGuard } from '@server/runtime/internal-cron.guard.js';
import { WorldPlayerError } from './playerErrors.js';
import { WorldTerminalDemoService } from './terminalDemo.js';

const TerminalDemoErrors = apiErrorFilter((error) => {
  if (error instanceof WorldPlayerError) {
    return Response.json(
      { success: false, code: error.code, error: error.message },
      { status: error.status },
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
  return redisLockErrorResponse(error) ?? undefined;
});

@Controller('internal/world-simulation')
@Access('public')
@UseGuards(InternalCronGuard)
@UseFilters(TerminalDemoErrors)
export class WorldSimulationTerminalDemoController {
  constructor(
    @Inject(WorldTerminalDemoService)
    private readonly terminal: WorldTerminalDemoService,
  ) {}

  @Post('terminal-demo')
  @HttpCode(200)
  bootstrap() {
    return this.terminal.bootstrap();
  }
}
