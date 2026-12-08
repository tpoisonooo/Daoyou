import {
  WorldAheRelationMutationDataV1Schema,
  WorldCacheClaimMutationDataV1Schema,
  WorldCacheSearchMutationDataV1Schema,
  WorldHarvestMutationDataV1Schema,
  WorldPlayerPlaceIdSchema,
  type WorldAheRelationRefreshRequestV1,
  type WorldCacheClaimRequestV1,
  type WorldCacheSearchRequestV1,
  type WorldHarvestRequestV1,
  type WorldPlayerPlaceId,
  type WorldPlayerPlaceViewV1,
} from '@daoyou/contracts/world-simulation';
import {
  AHE_RELATION_POLICY,
  WORLD_SIMULATION_WORLD_ID,
} from '@daoyou/game-content/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import type { ActiveCultivatorRef } from '@server/lib/auth/types.js';
import type { DbClient } from '@server/lib/drizzle/db.js';
import { getNpcState } from '@server/lib/repositories/world-simulation/actorRepository.js';
import { getCache } from '@server/lib/repositories/world-simulation/cacheRepository.js';
import { WorldSimulationNotFoundError } from '@server/lib/repositories/world-simulation/errors.js';
import { toPlayerStateMutationResponse } from '@server/player/application/state/ResourceMutationResponse.js';
import { WorldSimulationClockService } from '../application/clock.js';
import { WorldSimulationPlayerActionsService } from './playerActions.js';
import { WorldPlayerError } from './playerErrors.js';
import {
  playerPlaceIdOfLocation,
  readWorldPlayerPlaceView,
} from './playerView.js';

@Injectable()
export class WorldSimulationPlayerService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: DbClient,
    @Inject(WorldSimulationPlayerActionsService)
    private readonly actions: WorldSimulationPlayerActionsService,
    @Inject(WorldSimulationClockService)
    private readonly clock: WorldSimulationClockService,
  ) {}

  private requestClockCatchUp(): void {
    void this.clock.maybeAdvance({ source: 'lazy' }).catch((error) => {
      console.warn('[world-simulation] lazy clock catch-up failed', { error });
    });
  }

  async readPlace(
    actor: ActiveCultivatorRef,
    placeId: WorldPlayerPlaceId,
  ): Promise<{ success: true; data: WorldPlayerPlaceViewV1 }> {
    this.requestClockCatchUp();
    return {
      success: true,
      data: await readWorldPlayerPlaceView(
        this.db,
        actor.cultivatorId,
        placeId,
      ),
    };
  }

  async harvest(
    actor: ActiveCultivatorRef,
    placeId: WorldPlayerPlaceId,
    request: WorldHarvestRequestV1,
  ) {
    const committed = await this.actions.harvest(actor, placeId, request);
    const place = await readWorldPlayerPlaceView(
      this.db,
      actor.cultivatorId,
      placeId,
    );
    const data = WorldHarvestMutationDataV1Schema.parse({
      version: 1,
      place,
      harvested: committed.result.harvested,
    });
    return toPlayerStateMutationResponse({ result: data, state: committed.state });
  }

  async search(
    actor: ActiveCultivatorRef,
    placeId: WorldPlayerPlaceId,
    request: WorldCacheSearchRequestV1,
  ) {
    const committed = await this.actions.search(actor, placeId, request);
    const place = await readWorldPlayerPlaceView(
      this.db,
      actor.cultivatorId,
      placeId,
    );
    const data = WorldCacheSearchMutationDataV1Schema.parse({
      version: 1,
      place,
      found: committed.result.found,
      ...(committed.result.cacheId === undefined
        ? {}
        : { cacheId: committed.result.cacheId }),
    });
    return toPlayerStateMutationResponse({ result: data, state: committed.state });
  }

  async claim(
    actor: ActiveCultivatorRef,
    cacheId: string,
    request: WorldCacheClaimRequestV1,
  ) {
    const committed = await this.actions.claim(actor, cacheId, request);
    const cache = await getCache(
      this.db,
      WORLD_SIMULATION_WORLD_ID,
      cacheId,
    );
    if (!cache) {
      throw new WorldPlayerError(
        'WORLD_CACHE_NOT_FOUND',
        404,
        '这处遗藏已经不在原来的地方了。',
      );
    }
    const place = await readWorldPlayerPlaceView(
      this.db,
      actor.cultivatorId,
      playerPlaceIdOfLocation(cache.location),
    );
    const data = WorldCacheClaimMutationDataV1Schema.parse({
      version: 1,
      place,
      claimedItems: committed.result.claimedItems,
    });
    return toPlayerStateMutationResponse({ result: data, state: committed.state });
  }

  async refreshRelation(
    actor: ActiveCultivatorRef,
    request: WorldAheRelationRefreshRequestV1,
  ) {
    const committed = await this.actions.refreshRelation(actor, request);
    const ahe = await getNpcState(
      this.db,
      WORLD_SIMULATION_WORLD_ID,
      AHE_RELATION_POLICY.npc,
    );
    if (!ahe) {
      throw new WorldSimulationNotFoundError(
        'npc state',
        `${WORLD_SIMULATION_WORLD_ID}/${AHE_RELATION_POLICY.npc.id}`,
      );
    }
    const placeId =
      ahe.location.kind === 'area'
        ? WorldPlayerPlaceIdSchema.safeParse(ahe.location.placeId)
        : null;
    const place =
      placeId?.success === true
        ? await readWorldPlayerPlaceView(
            this.db,
            actor.cultivatorId,
            placeId.data,
          )
        : undefined;
    const data = WorldAheRelationMutationDataV1Schema.parse({
      version: 1,
      ...(place === undefined ? {} : { place }),
      relation: committed.result.relation,
    });
    return toPlayerStateMutationResponse({ result: data, state: committed.state });
  }
}
