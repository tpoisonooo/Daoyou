import {
  WorldAheRelationRefreshRequestV1Schema,
  WorldCacheClaimRequestV1Schema,
  WorldCacheSearchRequestV1Schema,
  WorldHarvestRequestV1Schema,
  WorldPlayerPlaceIdSchema,
  type WorldAheRelationRefreshRequestV1,
  type WorldCacheClaimRequestV1,
  type WorldCacheSearchRequestV1,
  type WorldHarvestRequestV1,
  type WorldPlayerPlaceId,
} from '@daoyou/contracts/world-simulation';
import { InventoryRuleError } from '@daoyou/game-domain/inventory';
import { WorldStableIdSchema } from '@daoyou/game-domain/world-simulation';
import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  UseFilters,
} from '@nestjs/common';
import { Access, CurrentCultivator } from '@server/auth/access.js';
import { apiErrorFilter } from '@server/http/error-filter.js';
import { JsonBody } from '@server/http/json-body.js';
import { ZodPipe } from '@server/http/zod.pipe.js';
import { InventoryError } from '@server/inventory/operations.js';
import type { ActiveCultivatorRef } from '@server/lib/auth/types.js';
import { redisLockErrorResponse } from '@server/lib/http/errors.js';
import {
  WorldSimulationConflictError,
  WorldSimulationNotFoundError,
} from '@server/lib/repositories/world-simulation/errors.js';
import { StoryGate } from '@server/story/story-gate.guard.js';
import { ZodError } from 'zod';
import { WorldPlayerError } from './playerErrors.js';
import { WorldSimulationPlayerService } from './player.service.js';

const WorldPlayerErrors = apiErrorFilter((error) => {
  if (error instanceof ZodError) {
    return Response.json(
      {
        success: false,
        error: '世界见闻请求格式不正确',
        details: error.issues,
      },
      { status: 400 },
    );
  }
  if (error instanceof WorldPlayerError) {
    return Response.json(
      { success: false, code: error.code, error: error.message },
      { status: error.status },
    );
  }
  if (error instanceof WorldSimulationNotFoundError) {
    if (error.entity === 'world') {
      return Response.json(
        {
          success: false,
          code: 'WORLD_NOT_SEEDED',
          error: '白水世界尚未铺开，请稍后再来。',
        },
        { status: 404 },
      );
    }
    return Response.json(
      {
        success: false,
        error: '这部分世界见闻暂时缺失，请刷新后再看。',
      },
      { status: 404 },
    );
  }
  if (error instanceof WorldSimulationConflictError) {
    return Response.json(
      {
        success: false,
        code: 'WORLD_STALE_REVISION',
        error: '世界正在变化，请刷新后再看。',
      },
      { status: 409 },
    );
  }
  if (error instanceof InventoryRuleError || error instanceof InventoryError) {
    return Response.json(
      {
        success: false,
        code: 'WORLD_INVENTORY_FULL',
        error: '背包格子不够，先整理一下行囊再来。',
      },
      { status: 409 },
    );
  }
  return redisLockErrorResponse(error) ?? undefined;
});

@Controller('api/world-simulation')
@Access('active')
@StoryGate('map')
@UseFilters(WorldPlayerErrors)
export class WorldSimulationPlayerController {
  constructor(
    @Inject(WorldSimulationPlayerService)
    private readonly player: WorldSimulationPlayerService,
  ) {}

  @Get('places/:placeId')
  readPlace(
    @CurrentCultivator() actor: ActiveCultivatorRef,
    @Param('placeId', new ZodPipe(WorldPlayerPlaceIdSchema))
    placeId: WorldPlayerPlaceId,
  ) {
    return this.player.readPlace(actor, placeId);
  }

  @Post('places/:placeId/harvest')
  @HttpCode(200)
  harvest(
    @CurrentCultivator() actor: ActiveCultivatorRef,
    @Param('placeId', new ZodPipe(WorldPlayerPlaceIdSchema))
    placeId: WorldPlayerPlaceId,
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldHarvestRequestV1Schema),
    )
    body: WorldHarvestRequestV1,
  ) {
    return this.player.harvest(actor, placeId, body);
  }

  @Post('places/:placeId/search')
  @HttpCode(200)
  search(
    @CurrentCultivator() actor: ActiveCultivatorRef,
    @Param('placeId', new ZodPipe(WorldPlayerPlaceIdSchema))
    placeId: WorldPlayerPlaceId,
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldCacheSearchRequestV1Schema),
    )
    body: WorldCacheSearchRequestV1,
  ) {
    return this.player.search(actor, placeId, body);
  }

  @Post('caches/:cacheId/claim')
  @HttpCode(200)
  claim(
    @CurrentCultivator() actor: ActiveCultivatorRef,
    @Param('cacheId', new ZodPipe(WorldStableIdSchema)) cacheId: string,
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldCacheClaimRequestV1Schema),
    )
    body: WorldCacheClaimRequestV1,
  ) {
    return this.player.claim(actor, cacheId, body);
  }

  @Post('npcs/ahe/relation')
  @HttpCode(200)
  refreshRelation(
    @CurrentCultivator() actor: ActiveCultivatorRef,
    @JsonBody(
      { fallback: undefined, limit: 8 * 1024 },
      new ZodPipe(WorldAheRelationRefreshRequestV1Schema),
    )
    body: WorldAheRelationRefreshRequestV1,
  ) {
    return this.player.refreshRelation(actor, body);
  }
}
