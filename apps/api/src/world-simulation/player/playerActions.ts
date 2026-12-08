import type { ResourceChangeDescriptor } from '@daoyou/contracts/resources';
import type {
  WorldAheRelationRefreshRequestV1,
  WorldCacheClaimRequestV1,
  WorldCacheSearchRequestV1,
  WorldHarvestRequestV1,
  WorldPlayerGrantedItemViewV1,
  WorldPlayerPlaceId,
  WorldPlayerRelationViewV1,
} from '@daoyou/contracts/world-simulation';
import {
  AHE_RELATION_POLICY,
  BAISHUI_RESOURCE_IDS,
  SOURCE_REFS,
  WORLD_SIMULATION_SEED_PAYLOAD,
  WORLD_SIMULATION_WORLD_ID,
} from '@daoyou/game-content/world-simulation';
import {
  WorldRelationScoresSchema,
  canonicalizeWorldSimulationJson,
  formatWorldAmount,
  parseWorldAmount,
  sameWorldLocation,
  type WorldCacheV1,
  type WorldKnowledgeRef,
  type WorldLocationRef,
  type WorldRelationScores,
} from '@daoyou/game-domain/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { grantInventory } from '@server/inventory/operations.js';
import type { ActiveCultivatorRef } from '@server/lib/auth/types.js';
import type { DbTransaction } from '@server/lib/drizzle/db.js';
import { listCultivatorStories } from '@server/lib/repositories/storyRepository.js';
import {
  getNpcState,
  upsertNpcPlayerRelationCas,
} from '@server/lib/repositories/world-simulation/actorRepository.js';
import {
  claimCacheCas,
  listCaches,
  lockCache,
} from '@server/lib/repositories/world-simulation/cacheRepository.js';
import { WorldSimulationNotFoundError } from '@server/lib/repositories/world-simulation/errors.js';
import {
  WORLD_LEDGER_EXTERNAL_IDS,
  ensureWorldCacheEscrowBacking,
  insertLedgerEntry,
  worldExternalLedgerAccount,
  worldLedgerCacheQuantities,
  worldLedgerItemResourceIndex,
} from '@server/lib/repositories/world-simulation/ledgerRepository.js';
import {
  getWorldPlayerAction,
  recordWorldPlayerAction,
  type WorldPlayerActionV1,
} from '@server/lib/repositories/world-simulation/playerActionRepository.js';
import {
  getWorldPlayerDiscovery,
  insertWorldPlayerDiscoveryIfAbsent,
} from '@server/lib/repositories/world-simulation/playerDiscoveryRepository.js';
import { getWorldPlayerNpcRelation } from '@server/lib/repositories/world-simulation/playerViewRepository.js';
import {
  lockLocationStock,
  updateLocationStockCas,
} from '@server/lib/repositories/world-simulation/stockRepository.js';
import {
  advanceWorldRevision,
  lockWorldState,
} from '@server/lib/repositories/world-simulation/worldStateRepository.js';
import {
  PlayerCommandExecutor,
  type CommittedCommand,
} from '@server/player/application/state/CommandExecutors.js';
import { assembleWorldSimulationCatalog } from '../application/catalogState.js';
import { sha256ContentHash } from '../application/programHash.js';
import { WorldPlayerError } from './playerErrors.js';
import {
  actionItemViews,
  cacheItemGrants,
  herbGrant,
  herbGrantView,
} from './playerItems.js';
import {
  isSilentPlayerLocation,
  playerPlaceLocation,
  worldPlayerAheStoryStateOf,
  worldPlayerRelationViewOf,
} from './playerView.js';

const WORLD_ID = WORLD_SIMULATION_WORLD_ID;
const FOOTHILL = playerPlaceLocation('foothill-pavilion');
const HERB_STOCK_REF = {
  location: FOOTHILL,
  resourceId: BAISHUI_RESOURCE_IDS.herb,
} as const;

const LEDGER_ITEM_RESOURCES = worldLedgerItemResourceIndex(
  WORLD_SIMULATION_SEED_PAYLOAD.resources.map((seed) => ({
    resourceId: seed.resource.resourceId,
    itemIds: seed.itemIds,
  })),
);

export interface HarvestCommandResult {
  harvested: WorldPlayerGrantedItemViewV1[];
}

export interface SearchCommandResult {
  found: boolean;
  cacheId?: string;
}

export interface ClaimCommandResult {
  claimedItems: WorldPlayerGrantedItemViewV1[];
}

export interface RelationCommandResult {
  relation: WorldPlayerRelationViewV1;
}

function bagInvalidate(eventType: string): ResourceChangeDescriptor {
  return { resourceTopic: 'inventory.bag', operation: 'invalidate', eventType };
}

function actionFingerprint(input: Record<string, unknown>): string {
  return sha256ContentHash(canonicalizeWorldSimulationJson(input));
}

function actionKey(
  cultivatorId: string,
  actionKind: 'harvest' | 'cache.claim',
  requestId: string,
) {
  return {
    worldId: WORLD_ID,
    playerId: cultivatorId,
    actionKind,
    requestId,
  } as const;
}

function assertReplayFingerprint(
  replay: WorldPlayerActionV1,
  fingerprint: string,
): void {
  if (replay.fingerprint !== fingerprint) {
    throw new WorldPlayerError(
      'WORLD_ACTION_CONFLICT',
      409,
      '同一请求编号不能改成另一份动作；请刷新后重新操作。',
    );
  }
}

function assertExpectedWorldRevision(actual: number, expected: number): void {
  if (actual !== expected) {
    throw new WorldPlayerError(
      'WORLD_STALE_REVISION',
      409,
      '世界已经向前推进，请刷新后再试。',
    );
  }
}

function harvestResultOf(action: WorldPlayerActionV1): HarvestCommandResult {
  if (action.result.kind !== 'harvest') {
    throw new Error('The stored action is not a harvest result');
  }
  return { harvested: actionItemViews(action.result.granted) };
}

function claimResultOf(action: WorldPlayerActionV1): ClaimCommandResult {
  if (action.result.kind !== 'cache.claim') {
    throw new Error('The stored action is not a cache claim result');
  }
  return { claimedItems: actionItemViews(action.result.claimedItems) };
}

function assertSilentHarvestLocation(location: WorldLocationRef): void {
  if (isSilentPlayerLocation(location)) {
    throw new WorldPlayerError(
      'WORLD_HARVEST_UNAVAILABLE',
      409,
      '这段渡口在剧情保护期内不能采摘。',
    );
  }
}

/**
 * Cache items that are tracked by the world ledger are physically held in the
 * cache-storage external until a player claims them. Fixed props (the pharmacy
 * tally and gatherer knife) never enter the ledger. An available cache that
 * predates escrow is first backfilled from its source actor by the guarded
 * ledger helper; the claim itself only moves escrowed stock into player bags.
 */
async function transferCacheEscrowToPlayerBags(
  tx: DbTransaction,
  cache: WorldCacheV1,
  worldRevision: number,
): Promise<void> {
  const ledgerItems = worldLedgerCacheQuantities(
    cache.items,
    LEDGER_ITEM_RESOURCES,
  );
  if (ledgerItems.length === 0) return;
  await ensureWorldCacheEscrowBacking(tx, {
    worldId: WORLD_ID,
    worldRevision,
    backingRef: cache.cacheId,
    sourceActor: cache.sourceActor,
    items: ledgerItems,
  });
  for (const cached of ledgerItems) {
    await insertLedgerEntry(tx, {
      worldId: WORLD_ID,
      applicationId: null,
      factIndex: null,
      worldRevision,
      resourceId: cached.resourceId,
      from: worldExternalLedgerAccount(
        cached.resourceId,
        WORLD_LEDGER_EXTERNAL_IDS.cacheStorage,
      ),
      to: worldExternalLedgerAccount(
        cached.resourceId,
        WORLD_LEDGER_EXTERNAL_IDS.playerBags,
      ),
      amount: formatWorldAmount(BigInt(cached.quantity)),
      reason: 'other',
    });
  }
}

function maxScores(
  scores: readonly WorldRelationScores[],
): WorldRelationScores {
  return WorldRelationScoresSchema.parse({
    familiarity: Math.max(...scores.map((score) => score.familiarity)),
    trust: Math.max(...scores.map((score) => score.trust)),
    debt: Math.max(...scores.map((score) => score.debt)),
    fear: Math.max(...scores.map((score) => score.fear)),
  });
}

function coversScores(
  existing: WorldRelationScores,
  target: WorldRelationScores,
): boolean {
  return (
    existing.familiarity >= target.familiarity &&
    existing.trust >= target.trust &&
    existing.debt >= target.debt &&
    existing.fear >= target.fear
  );
}

function mergeEvidenceRefs(
  ...groups: readonly WorldKnowledgeRef[][]
): WorldKnowledgeRef[] {
  const byKey = new Map<string, WorldKnowledgeRef>();
  for (const refs of groups) {
    for (const ref of refs) {
      byKey.set(`${ref.source}:${ref.refId}`, ref);
    }
  }
  return [...byKey.values()].slice(0, 16);
}

@Injectable()
export class WorldSimulationPlayerActionsService {
  constructor(
    @Inject(PlayerCommandExecutor)
    private readonly commands: PlayerCommandExecutor,
  ) {}

  async harvest(
    actor: ActiveCultivatorRef,
    placeId: WorldPlayerPlaceId,
    request: WorldHarvestRequestV1,
  ): Promise<CommittedCommand<HarvestCommandResult>> {
    if (placeId !== 'foothill-pavilion') {
      throw new WorldPlayerError(
        'WORLD_HARVEST_UNAVAILABLE',
        409,
        '白水渡与白水镇暂时不能采摘。',
      );
    }
    assertSilentHarvestLocation(FOOTHILL);
    const fingerprint = actionFingerprint({
      actionKind: 'harvest',
      worldId: WORLD_ID,
      playerId: actor.cultivatorId,
      placeId,
      amount: request.amount,
      expectedWorldRevision: request.expectedWorldRevision,
      expectedStockRevision: request.expectedStockRevision,
    });
    return this.commands.executeWithLock({
      userId: actor.userId,
      cultivatorId: actor.cultivatorId,
      source: 'world-simulation.harvest',
      requestId: request.requestId,
      allowEmpty: true,
      lock: { context: 'world-simulation:harvest' },
      command: async (tx) => {
        const replay = await getWorldPlayerAction(
          tx,
          actionKey(actor.cultivatorId, 'harvest', request.requestId),
        );
        if (replay) {
          assertReplayFingerprint(replay, fingerprint);
          return { result: harvestResultOf(replay), resourceChanges: [] };
        }

        const world = await lockWorldState(tx, WORLD_ID);
        assertExpectedWorldRevision(
          world.revision,
          request.expectedWorldRevision,
        );
        const { catalog } = await assembleWorldSimulationCatalog(tx);
        if (
          catalog.storyProtection.silentLocations.some((location) =>
            sameWorldLocation(location, FOOTHILL),
          )
        ) {
          throw new WorldPlayerError(
            'WORLD_HARVEST_UNAVAILABLE',
            409,
            '柳坡当前处于剧情静默区，不能采摘。',
          );
        }
        const stock = await lockLocationStock(tx, WORLD_ID, HERB_STOCK_REF);
        if (stock.revision !== request.expectedStockRevision) {
          throw new WorldPlayerError(
            'WORLD_STALE_REVISION',
            409,
            '这片药坡刚刚变过，请刷新后再采。',
          );
        }
        if (parseWorldAmount(stock.amount) < BigInt(request.amount)) {
          throw new WorldPlayerError(
            'WORLD_INSUFFICIENT_STOCK',
            409,
            '柳坡剩下的白节根不够这一把了。',
          );
        }

        await grantInventory(
          actor.cultivatorId,
          [herbGrant(request.amount)],
          tx,
          false,
        );
        const nextAmount = formatWorldAmount(
          parseWorldAmount(stock.amount) - BigInt(request.amount),
        );
        const updatedStock = await updateLocationStockCas(tx, {
          worldId: WORLD_ID,
          stock: HERB_STOCK_REF,
          expectedRevision: stock.revision,
          revision: stock.revision + 1,
          amount: nextAmount,
          capacity: stock.capacity,
          lastSettledTick: stock.lastSettledTick,
        });
        await insertLedgerEntry(tx, {
          worldId: WORLD_ID,
          applicationId: null,
          factIndex: null,
          worldRevision: world.revision + 1,
          resourceId: HERB_STOCK_REF.resourceId,
          from: {
            resourceId: HERB_STOCK_REF.resourceId,
            account: { kind: 'location', location: FOOTHILL },
          },
          to: worldExternalLedgerAccount(
            HERB_STOCK_REF.resourceId,
            WORLD_LEDGER_EXTERNAL_IDS.playerBags,
          ),
          amount: formatWorldAmount(BigInt(request.amount)),
          reason: 'harvest',
        });
        const advanced = await advanceWorldRevision(tx, {
          worldId: WORLD_ID,
          expectedRevision: world.revision,
          nextTick: world.tick,
        });
        if (!advanced) {
          throw new WorldPlayerError(
            'WORLD_STALE_REVISION',
            409,
            '世界已经向前推进，请刷新后再试。',
          );
        }

        await recordWorldPlayerAction(tx, {
          worldId: WORLD_ID,
          player: { kind: 'player', id: actor.cultivatorId },
          actionKind: 'harvest',
          requestId: request.requestId,
          fingerprint,
          worldRevisionBefore: world.revision,
          worldRevisionAfter: world.revision + 1,
          entityRef: {
            version: 1,
            kind: 'stock',
            worldId: WORLD_ID,
            resourceId: HERB_STOCK_REF.resourceId,
            location: FOOTHILL,
          },
          entityRevisionBefore: stock.revision,
          entityRevisionAfter: stock.revision + 1,
          result: {
            version: 1,
            kind: 'harvest',
            granted: [
              {
                itemId: herbGrantView(request.amount).itemId,
                quantity: String(request.amount),
              },
            ],
            stockAmountAfter: updatedStock.amount,
            stockCapacityAfter: updatedStock.capacity,
          },
          evidenceRefs: [
            SOURCE_REFS.placeFoothillPavilion,
            SOURCE_REFS.materialNingxiRoot,
          ],
        });
        return {
          result: { harvested: [herbGrantView(request.amount)] },
          resourceChanges: [bagInvalidate('inventory.world.harvested')],
        };
      },
    });
  }

  async search(
    actor: ActiveCultivatorRef,
    placeId: WorldPlayerPlaceId,
    request: WorldCacheSearchRequestV1,
  ): Promise<CommittedCommand<SearchCommandResult>> {
    const location = playerPlaceLocation(placeId);
    return this.commands.executeWithLock<SearchCommandResult>({
      userId: actor.userId,
      cultivatorId: actor.cultivatorId,
      source: 'world-simulation.cache-search',
      requestId: request.requestId,
      allowEmpty: true,
      lock: { context: 'world-simulation:cache-search' },
      command: async (tx) => {
        const world = await lockWorldState(tx, WORLD_ID);
        assertExpectedWorldRevision(
          world.revision,
          request.expectedWorldRevision,
        );
        if (isSilentPlayerLocation(location)) {
          return { result: { found: false }, resourceChanges: [] };
        }
        const caches = await listCaches(tx, WORLD_ID);
        const cache = caches.find(
          (candidate) =>
            candidate.status === 'available' &&
            sameWorldLocation(candidate.location, location),
        );
        if (!cache) {
          return { result: { found: false }, resourceChanges: [] };
        }
        await insertWorldPlayerDiscoveryIfAbsent(tx, {
          worldId: WORLD_ID,
          player: { kind: 'player', id: actor.cultivatorId },
          subjectKind: 'cache',
          subjectId: cache.cacheId,
          worldRevision: world.revision,
          evidenceRefs: [
            SOURCE_REFS.placeFoothillPavilion,
            SOURCE_REFS.materialNingxiRoot,
          ],
        });
        if (cache.sourceActor.kind === 'npc') {
          await insertWorldPlayerDiscoveryIfAbsent(tx, {
            worldId: WORLD_ID,
            player: { kind: 'player', id: actor.cultivatorId },
            subjectKind: 'npc',
            subjectId: cache.sourceActor.id,
            worldRevision: world.revision,
            evidenceRefs: [
              SOURCE_REFS.placeFoothillPavilion,
              SOURCE_REFS.npcPharmacyKeeper,
            ],
          });
        }
        return {
          result: { found: true, cacheId: cache.cacheId },
          resourceChanges: [],
        };
      },
    });
  }

  async claim(
    actor: ActiveCultivatorRef,
    cacheId: string,
    request: WorldCacheClaimRequestV1,
  ): Promise<CommittedCommand<ClaimCommandResult>> {
    const fingerprint = actionFingerprint({
      actionKind: 'cache.claim',
      worldId: WORLD_ID,
      playerId: actor.cultivatorId,
      cacheId,
      expectedWorldRevision: request.expectedWorldRevision,
      expectedCacheRevision: request.expectedCacheRevision,
    });
    return this.commands.executeWithLock({
      userId: actor.userId,
      cultivatorId: actor.cultivatorId,
      source: 'world-simulation.cache-claim',
      requestId: request.requestId,
      allowEmpty: true,
      lock: { context: 'world-simulation:cache-claim' },
      command: async (tx) => {
        const replay = await getWorldPlayerAction(
          tx,
          actionKey(actor.cultivatorId, 'cache.claim', request.requestId),
        );
        if (replay) {
          assertReplayFingerprint(replay, fingerprint);
          return { result: claimResultOf(replay), resourceChanges: [] };
        }

        const world = await lockWorldState(tx, WORLD_ID);
        assertExpectedWorldRevision(
          world.revision,
          request.expectedWorldRevision,
        );
        const discovery = await getWorldPlayerDiscovery(tx, {
          worldId: WORLD_ID,
          playerId: actor.cultivatorId,
          subjectKind: 'cache',
          subjectId: cacheId,
        });
        if (!discovery) {
          throw new WorldPlayerError(
            'WORLD_CACHE_NOT_DISCOVERED',
            409,
            '你还没有发现这处遗藏。',
          );
        }
        let cache;
        try {
          cache = await lockCache(tx, WORLD_ID, cacheId);
        } catch (error) {
          if (error instanceof WorldSimulationNotFoundError) {
            throw new WorldPlayerError(
              'WORLD_CACHE_NOT_FOUND',
              404,
              '这处遗藏已经不在原来的地方了。',
            );
          }
          throw error;
        }
        if (cache.status !== 'available') {
          throw new WorldPlayerError(
            'WORLD_CACHE_CLAIMED',
            409,
            '遗藏已经被人取走或已经朽坏。',
          );
        }
        if (cache.revision !== request.expectedCacheRevision) {
          throw new WorldPlayerError(
            'WORLD_STALE_REVISION',
            409,
            '遗藏刚刚变过，请刷新后再认领。',
          );
        }
        if (isSilentPlayerLocation(cache.location)) {
          throw new WorldPlayerError(
            'WORLD_CACHE_SILENT',
            409,
            '这处遗藏位于剧情静默区，暂时不能认领。',
          );
        }
        const { grants, views } = cacheItemGrants(cache.items);
        await transferCacheEscrowToPlayerBags(tx, cache, world.revision + 1);
        await grantInventory(actor.cultivatorId, grants, tx, false);
        await claimCacheCas(tx, {
          worldId: WORLD_ID,
          cacheId,
          expectedRevision: cache.revision,
          revision: cache.revision + 1,
          claimant: { kind: 'player', id: actor.cultivatorId },
        });
        const advanced = await advanceWorldRevision(tx, {
          worldId: WORLD_ID,
          expectedRevision: world.revision,
          nextTick: world.tick,
        });
        if (!advanced) {
          throw new WorldPlayerError(
            'WORLD_STALE_REVISION',
            409,
            '世界已经向前推进，请刷新后再试。',
          );
        }
        await recordWorldPlayerAction(tx, {
          worldId: WORLD_ID,
          player: { kind: 'player', id: actor.cultivatorId },
          actionKind: 'cache.claim',
          requestId: request.requestId,
          fingerprint,
          worldRevisionBefore: world.revision,
          worldRevisionAfter: world.revision + 1,
          entityRef: {
            version: 1,
            kind: 'cache',
            worldId: WORLD_ID,
            cacheId,
          },
          entityRevisionBefore: cache.revision,
          entityRevisionAfter: cache.revision + 1,
          result: {
            version: 1,
            kind: 'cache.claim',
            claimedItems: cache.items.map((item) => ({
              itemId: item.itemId,
              quantity: item.quantity,
            })),
          },
          evidenceRefs: [
            SOURCE_REFS.placeFoothillPavilion,
            SOURCE_REFS.materialNingxiRoot,
          ],
        });
        return {
          result: { claimedItems: views },
          resourceChanges: [bagInvalidate('inventory.world.cache-claimed')],
        };
      },
    });
  }

  async refreshRelation(
    actor: ActiveCultivatorRef,
    request: WorldAheRelationRefreshRequestV1,
  ): Promise<CommittedCommand<RelationCommandResult>> {
    return this.commands.executeWithLock({
      userId: actor.userId,
      cultivatorId: actor.cultivatorId,
      source: 'world-simulation.ahe-relation',
      requestId: request.requestId,
      allowEmpty: true,
      lock: { context: 'world-simulation:ahe-relation' },
      command: async (tx) => {
        const world = await lockWorldState(tx, WORLD_ID);
        assertExpectedWorldRevision(
          world.revision,
          request.expectedWorldRevision,
        );
        const progress = await listCultivatorStories(
          actor.cultivatorId,
          'main',
          tx,
        );
        if (worldPlayerAheStoryStateOf(progress)) {
          throw new WorldPlayerError(
            'WORLD_AHE_UNAVAILABLE',
            409,
            '主线剧情中，阿禾暂不闲谈。',
          );
        }
        const placeLocation = playerPlaceLocation(request.placeId);
        const ahe = await getNpcState(tx, WORLD_ID, AHE_RELATION_POLICY.npc);
        if (
          !ahe ||
          ahe.status !== 'active' ||
          !sameWorldLocation(ahe.location, placeLocation)
        ) {
          throw new WorldPlayerError(
            'WORLD_AHE_UNAVAILABLE',
            409,
            '阿禾此刻不在这里，先看看他今日的船期。',
          );
        }
        const existing = await getWorldPlayerNpcRelation(
          tx,
          WORLD_ID,
          actor.cultivatorId,
          AHE_RELATION_POLICY.npc,
        );
        const completed = new Set(
          progress
            .filter((entry) => entry.status === 'completed')
            .map((entry) => entry.storyId),
        );
        const applicable = AHE_RELATION_POLICY.progressScores.filter(
          (entry) =>
            entry.progressRef.source === 'story-beat' &&
            completed.has(entry.progressRef.refId),
        );
        if (applicable.length === 0) {
          return {
            result: { relation: worldPlayerRelationViewOf(existing) },
            resourceChanges: [],
          };
        }
        const target = maxScores(applicable.map((entry) => entry.scores));
        if (existing && coversScores(existing.scores, target)) {
          return {
            result: { relation: worldPlayerRelationViewOf(existing) },
            resourceChanges: [],
          };
        }
        const scores = existing ? maxScores([existing.scores, target]) : target;
        const evidenceRefs = mergeEvidenceRefs(
          existing?.evidenceRefs ?? [],
          applicable.map((entry) => entry.progressRef),
        );
        const relation = await upsertNpcPlayerRelationCas(tx, {
          worldId: WORLD_ID,
          npc: AHE_RELATION_POLICY.npc,
          player: { kind: 'player', id: actor.cultivatorId },
          scores,
          evidenceRefs,
          expectedRevision: existing?.revision ?? 0,
          revision: existing ? existing.revision + 1 : 1,
        });
        return {
          result: { relation: worldPlayerRelationViewOf(relation) },
          resourceChanges: [],
        };
      },
    });
  }
}
