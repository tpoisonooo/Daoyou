import { z } from 'zod';

import {
  WorldActorRefSchema,
  WorldAmountSchema,
  WorldCacheV1Schema,
  WorldDoctrineRevisionV1Schema,
  WorldLocationStockV1Schema,
  WorldNpcPlayerRelationV1Schema,
  WorldNpcStateV1Schema,
  WorldPlayerActorRefSchema,
  WorldPopulationCohortV1Schema,
  WorldResourceLedgerAccountRefSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldStateV1Schema,
  WorldTickSchema,
  WorldTransitionIntentSchema,
  WorldWorldIdSchema,
  worldActorKey,
  worldLocationKey,
  worldResourceLedgerAccountKey,
  worldStockKey,
  type WorldDoctrineRevisionV1,
  type WorldNpcActorRef,
  type WorldResourceId,
  type WorldStableId,
} from '@daoyou/game-domain/world-simulation';

import type { WorldSimulationCatalogIndex } from './catalog.js';
import {
  compareWorldSimulationKeys,
  worldCohortKey,
  worldRelationKey,
} from './keys.js';
import {
  createWorldSimulationRejection,
  type WorldSimulationRejection,
} from './rejections.js';

export const WorldSimulationLedgerBalanceV1Schema = z
  .strictObject({
    version: z.literal(1),
    endpoint: WorldResourceLedgerAccountRefSchema,
    amount: WorldAmountSchema,
  })
  .superRefine((balance, ctx) => {
    const kind = balance.endpoint.account.kind;
    if (kind !== 'actor' && kind !== 'escrow' && kind !== 'external') {
      ctx.addIssue({
        code: 'custom',
        message:
          'Only actor, escrow and external accounts hold ledger balances',
        path: ['endpoint', 'account', 'kind'],
      });
    }
  });

export const WorldSimulationScheduleV1Schema = z.strictObject({
  version: z.literal(1),
  worldId: WorldWorldIdSchema,
  scheduleId: WorldStableIdSchema,
  dueTick: WorldTickSchema,
  repeatEveryTicks: z.number().int().min(1).max(3650).nullable().optional(),
  handlerKey: WorldStableIdSchema.nullable().optional(),
  actor: WorldActorRefSchema,
  intent: WorldTransitionIntentSchema,
  createdRevision: WorldRevisionSchema,
});

export const WorldSimulationStateV1Schema = z
  .strictObject({
    version: z.literal(1),
    world: WorldStateV1Schema,
    stocks: z.array(WorldLocationStockV1Schema).max(512),
    cohorts: z.array(WorldPopulationCohortV1Schema).max(256),
    caches: z.array(WorldCacheV1Schema).max(512),
    npcStates: z.array(WorldNpcStateV1Schema).max(256),
    relations: z.array(WorldNpcPlayerRelationV1Schema).max(4096),
    doctrines: z.array(WorldDoctrineRevisionV1Schema).max(4096),
    schedules: z.array(WorldSimulationScheduleV1Schema).max(1024),
    ledger: z.array(WorldSimulationLedgerBalanceV1Schema).max(4096),
  })
  .superRefine((state, ctx) => {
    const worldId = state.world.worldId;
    const checkWorldId = (value: string, path: (string | number)[]) => {
      if (value !== worldId) {
        ctx.addIssue({
          code: 'custom',
          message: 'World simulation state mixes multiple world ids',
          path,
        });
      }
    };

    const stockKeys = state.stocks.map((stock) => worldStockKey(stock.stock));
    if (new Set(stockKeys).size !== stockKeys.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Location stocks must use distinct resource and location keys',
        path: ['stocks'],
      });
    }
    const cohortKeys = state.cohorts.map((cohort) =>
      worldCohortKey(cohort.cohort),
    );
    if (new Set(cohortKeys).size !== cohortKeys.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Population cohorts must be unique',
        path: ['cohorts'],
      });
    }
    const cacheIds = state.caches.map((cache) => cache.cacheId);
    if (new Set(cacheIds).size !== cacheIds.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Caches must use distinct ids',
        path: ['caches'],
      });
    }
    const npcStateKeys = state.npcStates.map((npcState) =>
      worldActorKey(npcState.npc),
    );
    if (new Set(npcStateKeys).size !== npcStateKeys.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'NPC states must be unique per NPC',
        path: ['npcStates'],
      });
    }
    const relationKeys = state.relations.map((relation) =>
      worldRelationKey(relation.npc, relation.player),
    );
    if (new Set(relationKeys).size !== relationKeys.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'NPC relations must be unique per NPC and player',
        path: ['relations'],
      });
    }
    const doctrineIds = state.doctrines.map((doctrine) => doctrine.revisionId);
    if (new Set(doctrineIds).size !== doctrineIds.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Doctrine revision ids must be globally unique',
        path: ['doctrines'],
      });
    }
    const scheduleIds = state.schedules.map((schedule) => schedule.scheduleId);
    if (new Set(scheduleIds).size !== scheduleIds.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Schedules must use distinct ids',
        path: ['schedules'],
      });
    }
    const ledgerKeys = state.ledger.map((balance) =>
      worldResourceLedgerAccountKey(balance.endpoint),
    );
    if (new Set(ledgerKeys).size !== ledgerKeys.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Ledger balances must be unique per resource account',
        path: ['ledger'],
      });
    }

    for (const [index, stock] of state.stocks.entries()) {
      checkWorldId(stock.worldId, ['stocks', index, 'worldId']);
      if (stock.lastSettledTick > state.world.tick) {
        ctx.addIssue({
          code: 'custom',
          message: 'Stock settlement cannot be ahead of the world clock',
          path: ['stocks', index, 'lastSettledTick'],
        });
      }
    }
    for (const [index, cohort] of state.cohorts.entries()) {
      checkWorldId(cohort.worldId, ['cohorts', index, 'worldId']);
    }
    for (const [index, cache] of state.caches.entries()) {
      checkWorldId(cache.worldId, ['caches', index, 'worldId']);
    }
    for (const [index, npcState] of state.npcStates.entries()) {
      checkWorldId(npcState.worldId, ['npcStates', index, 'worldId']);
    }
    for (const [index, relation] of state.relations.entries()) {
      checkWorldId(relation.worldId, ['relations', index, 'worldId']);
    }
    for (const [index, doctrine] of state.doctrines.entries()) {
      checkWorldId(doctrine.worldId, ['doctrines', index, 'worldId']);
      if (doctrine.worldRevision > state.world.revision) {
        ctx.addIssue({
          code: 'custom',
          message:
            'Doctrine revisions cannot reference a future world revision',
          path: ['doctrines', index, 'worldRevision'],
        });
      }
    }
    for (const [index, schedule] of state.schedules.entries()) {
      checkWorldId(schedule.worldId, ['schedules', index, 'worldId']);
      if (schedule.createdRevision > state.world.revision) {
        ctx.addIssue({
          code: 'custom',
          message: 'Schedules cannot reference a future world revision',
          path: ['schedules', index, 'createdRevision'],
        });
      }
    }
  });

export type WorldSimulationLedgerBalanceV1 = z.infer<
  typeof WorldSimulationLedgerBalanceV1Schema
>;
export type WorldSimulationScheduleV1 = z.infer<
  typeof WorldSimulationScheduleV1Schema
>;
export type WorldSimulationStateV1 = z.infer<
  typeof WorldSimulationStateV1Schema
>;

export const WorldSimulationStateDeltasV1Schema = z.strictObject({
  version: z.literal(1),
  world: WorldStateV1Schema,
  stocks: z.array(WorldLocationStockV1Schema).max(512),
  cohorts: z.array(WorldPopulationCohortV1Schema).max(256),
  caches: z.array(WorldCacheV1Schema).max(512),
  npcStates: z.array(WorldNpcStateV1Schema).max(256),
  relations: z.array(WorldNpcPlayerRelationV1Schema).max(4096),
  doctrines: z.array(WorldDoctrineRevisionV1Schema).max(64),
  schedules: z.array(WorldSimulationScheduleV1Schema).max(64),
  ledger: z.array(WorldSimulationLedgerBalanceV1Schema).max(4096),
});

export type WorldSimulationStateDeltasV1 = z.infer<
  typeof WorldSimulationStateDeltasV1Schema
>;

export type WorldSimulationStateIndex = {
  stocks: Map<string, z.infer<typeof WorldLocationStockV1Schema>>;
  cohorts: Map<string, z.infer<typeof WorldPopulationCohortV1Schema>>;
  caches: Map<string, z.infer<typeof WorldCacheV1Schema>>;
  npcStates: Map<string, z.infer<typeof WorldNpcStateV1Schema>>;
  relations: Map<string, z.infer<typeof WorldNpcPlayerRelationV1Schema>>;
  doctrines: WorldDoctrineRevisionV1[];
  doctrineIds: Set<WorldStableId>;
  schedules: Map<string, WorldSimulationScheduleV1>;
  ledger: Map<string, WorldSimulationLedgerBalanceV1>;
};

export function buildWorldSimulationStateIndex(
  state: WorldSimulationStateV1,
): WorldSimulationStateIndex {
  return {
    stocks: new Map(
      state.stocks.map((stock) => [worldStockKey(stock.stock), stock]),
    ),
    cohorts: new Map(
      state.cohorts.map((cohort) => [worldCohortKey(cohort.cohort), cohort]),
    ),
    caches: new Map(state.caches.map((cache) => [cache.cacheId, cache])),
    npcStates: new Map(
      state.npcStates.map((npcState) => [
        worldActorKey(npcState.npc),
        npcState,
      ]),
    ),
    relations: new Map(
      state.relations.map((relation) => [
        worldRelationKey(relation.npc, relation.player),
        relation,
      ]),
    ),
    doctrines: [...state.doctrines],
    doctrineIds: new Set(
      state.doctrines.map((doctrine) => doctrine.revisionId),
    ),
    schedules: new Map(
      state.schedules.map((schedule) => [schedule.scheduleId, schedule]),
    ),
    ledger: new Map(
      state.ledger.map((balance) => [
        worldResourceLedgerAccountKey(balance.endpoint),
        balance,
      ]),
    ),
  };
}

export function findWorldDoctrineHead(
  index: WorldSimulationStateIndex,
  npc: WorldNpcActorRef,
  doctrineRef: WorldStableId,
): WorldDoctrineRevisionV1 | undefined {
  const npcKey = worldActorKey(npc);
  for (
    let position = index.doctrines.length - 1;
    position >= 0;
    position -= 1
  ) {
    const revision = index.doctrines[position];
    if (!revision) continue;
    if (
      revision.doctrineRef === doctrineRef &&
      worldActorKey(revision.npc) === npcKey
    ) {
      return revision;
    }
  }
  return undefined;
}

function stateRejection(message: string): WorldSimulationRejection {
  return createWorldSimulationRejection('apply', 'invalid_state', message);
}

export function validateWorldSimulationState(
  state: WorldSimulationStateV1,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (state.world.worldId !== catalogIndex.catalog.worldId) {
    return createWorldSimulationRejection(
      'apply',
      'world_mismatch',
      'State world id does not match the catalog world id',
    );
  }

  for (const [index, stock] of state.stocks.entries()) {
    const locationKey = worldLocationKey(stock.stock.location);
    if (!catalogIndex.locationKeys.has(locationKey)) {
      return stateRejection(
        `Stock[${index}] references an unknown location: ${locationKey}`,
      );
    }
    const resource = catalogIndex.resourceById.get(stock.stock.resourceId);
    if (!resource) {
      return stateRejection(
        `Stock[${index}] references an unknown resource: ${stock.stock.resourceId}`,
      );
    }
    if (
      BigInt(stock.capacity) > BigInt(resource.maxAmount) ||
      BigInt(stock.amount) > BigInt(resource.maxAmount)
    ) {
      return stateRejection(
        `Stock[${index}] exceeds the registered resource maximum`,
      );
    }
  }

  for (const [index, cohort] of state.cohorts.entries()) {
    if (!catalogIndex.actorKeys.has(worldActorKey(cohort.cohort.actor))) {
      return stateRejection(
        `Cohort[${index}] references an unknown aggregate actor`,
      );
    }
    if (
      !catalogIndex.locationKeys.has(worldLocationKey(cohort.cohort.location))
    ) {
      return stateRejection(`Cohort[${index}] references an unknown location`);
    }
    const resource = catalogIndex.resourceById.get(cohort.resourceId);
    if (!resource) {
      return stateRejection(
        `Cohort[${index}] references an unknown resource: ${cohort.resourceId}`,
      );
    }
    if (resource.transferable) {
      return stateRejection(
        `Cohort[${index}] uses a transferable resource: ${cohort.resourceId}`,
      );
    }
    if (
      BigInt(cohort.size) > BigInt(resource.maxAmount) ||
      BigInt(cohort.capacity) > BigInt(resource.maxAmount)
    ) {
      return stateRejection(
        `Cohort[${index}] exceeds the registered resource maximum`,
      );
    }
  }

  for (const [index, cache] of state.caches.entries()) {
    if (!catalogIndex.locationKeys.has(worldLocationKey(cache.location))) {
      return stateRejection(`Cache[${index}] references an unknown location`);
    }
    if (
      cache.sourceActor.kind !== 'world' &&
      !catalogIndex.actorKeys.has(worldActorKey(cache.sourceActor))
    ) {
      return stateRejection(
        `Cache[${index}] references an unknown source actor`,
      );
    }
    if (
      cache.claimedBy &&
      cache.claimedBy.kind !== 'world' &&
      (cache.claimedBy.kind === 'player'
        ? !WorldPlayerActorRefSchema.safeParse(cache.claimedBy).success
        : !catalogIndex.actorKeys.has(worldActorKey(cache.claimedBy)))
    ) {
      return stateRejection(`Cache[${index}] references an unknown claimant`);
    }
    for (const item of cache.items) {
      if (!catalogIndex.itemIds.has(item.itemId)) {
        return stateRejection(
          `Cache[${index}] references an unregistered item: ${item.itemId}`,
        );
      }
    }
  }

  for (const [index, npcState] of state.npcStates.entries()) {
    if (!catalogIndex.actorKeys.has(worldActorKey(npcState.npc))) {
      return stateRejection(`NPC state[${index}] references an unknown NPC`);
    }
    if (!catalogIndex.locationKeys.has(worldLocationKey(npcState.location))) {
      return stateRejection(
        `NPC state[${index}] references an unknown location`,
      );
    }
  }

  for (const [index, relation] of state.relations.entries()) {
    if (!catalogIndex.actorKeys.has(worldActorKey(relation.npc))) {
      return stateRejection(`Relation[${index}] references an unknown NPC`);
    }
    if (!WorldPlayerActorRefSchema.safeParse(relation.player).success) {
      return stateRejection(`Relation[${index}] references an invalid player`);
    }
  }

  for (const [index, doctrine] of state.doctrines.entries()) {
    if (!catalogIndex.actorKeys.has(worldActorKey(doctrine.npc))) {
      return stateRejection(`Doctrine[${index}] references an unknown NPC`);
    }
  }

  for (const [index, schedule] of state.schedules.entries()) {
    if (
      schedule.actor.kind !== 'world' &&
      !catalogIndex.actorKeys.has(worldActorKey(schedule.actor))
    ) {
      return stateRejection(`Schedule[${index}] references an unknown actor`);
    }
  }

  for (const [index, balance] of state.ledger.entries()) {
    const endpoint = balance.endpoint;
    if (!catalogIndex.resourceById.has(endpoint.resourceId)) {
      return stateRejection(
        `Ledger[${index}] references an unknown resource: ${endpoint.resourceId}`,
      );
    }
    const account = endpoint.account;
    if (account.kind === 'actor') {
      if (account.actor.kind === 'world') {
        if (account.actor.id !== catalogIndex.catalog.worldId) {
          return stateRejection(
            `Ledger[${index}] references another world actor`,
          );
        }
      } else if (!catalogIndex.actorKeys.has(worldActorKey(account.actor))) {
        return stateRejection(`Ledger[${index}] references an unknown actor`);
      }
    } else if (account.kind === 'escrow') {
      if (!catalogIndex.escrowIds.has(account.escrowId)) {
        return stateRejection(`Ledger[${index}] references an unknown escrow`);
      }
    } else if (account.kind === 'external') {
      if (!catalogIndex.externalIds.has(account.externalId)) {
        return stateRejection(
          `Ledger[${index}] references an unknown external`,
        );
      }
    } else {
      return stateRejection(
        `Ledger[${index}] uses an account kind that cannot hold a balance`,
      );
    }
    const resource = catalogIndex.resourceById.get(endpoint.resourceId);
    if (resource && BigInt(balance.amount) > BigInt(resource.maxAmount)) {
      return stateRejection(
        `Ledger[${index}] exceeds the registered resource maximum`,
      );
    }
  }

  return null;
}

export function applyWorldSimulationDeltas(
  state: WorldSimulationStateV1,
  deltas: WorldSimulationStateDeltasV1,
): WorldSimulationStateV1 {
  if (deltas.world.worldId !== state.world.worldId) {
    throw new Error('Cannot apply deltas from another world');
  }
  if (deltas.world.revision !== state.world.revision + 1) {
    throw new Error('Deltas must advance the world revision by exactly one');
  }
  if (deltas.world.tick < state.world.tick) {
    throw new Error('Deltas cannot move the world clock backwards');
  }

  const stocks = new Map(
    state.stocks.map((stock) => [worldStockKey(stock.stock), stock]),
  );
  for (const stock of deltas.stocks) {
    stocks.set(worldStockKey(stock.stock), stock);
  }
  const cohorts = new Map(
    state.cohorts.map((cohort) => [worldCohortKey(cohort.cohort), cohort]),
  );
  for (const cohort of deltas.cohorts) {
    cohorts.set(worldCohortKey(cohort.cohort), cohort);
  }
  const caches = new Map(state.caches.map((cache) => [cache.cacheId, cache]));
  for (const cache of deltas.caches) {
    caches.set(cache.cacheId, cache);
  }
  const npcStates = new Map(
    state.npcStates.map((npcState) => [worldActorKey(npcState.npc), npcState]),
  );
  for (const npcState of deltas.npcStates) {
    npcStates.set(worldActorKey(npcState.npc), npcState);
  }
  const relations = new Map(
    state.relations.map((relation) => [
      worldRelationKey(relation.npc, relation.player),
      relation,
    ]),
  );
  for (const relation of deltas.relations) {
    relations.set(worldRelationKey(relation.npc, relation.player), relation);
  }
  const schedules = new Map(
    state.schedules.map((schedule) => [schedule.scheduleId, schedule]),
  );
  for (const schedule of deltas.schedules) {
    schedules.set(schedule.scheduleId, schedule);
  }
  const ledger = new Map(
    state.ledger.map((balance) => [
      worldResourceLedgerAccountKey(balance.endpoint),
      balance,
    ]),
  );
  for (const balance of deltas.ledger) {
    ledger.set(worldResourceLedgerAccountKey(balance.endpoint), balance);
  }

  const doctrineIds = new Set(
    state.doctrines.map((doctrine) => doctrine.revisionId),
  );
  for (const doctrine of deltas.doctrines) {
    if (doctrineIds.has(doctrine.revisionId)) {
      throw new Error(`Duplicate doctrine revision: ${doctrine.revisionId}`);
    }
    doctrineIds.add(doctrine.revisionId);
  }

  return {
    version: 1,
    world: deltas.world,
    stocks: [...stocks.values()].sort((left, right) =>
      compareWorldSimulationKeys(
        worldStockKey(left.stock),
        worldStockKey(right.stock),
      ),
    ),
    cohorts: [...cohorts.values()].sort((left, right) =>
      compareWorldSimulationKeys(
        worldCohortKey(left.cohort),
        worldCohortKey(right.cohort),
      ),
    ),
    caches: [...caches.values()].sort((left, right) =>
      compareWorldSimulationKeys(left.cacheId, right.cacheId),
    ),
    npcStates: [...npcStates.values()].sort((left, right) =>
      compareWorldSimulationKeys(
        worldActorKey(left.npc),
        worldActorKey(right.npc),
      ),
    ),
    relations: [...relations.values()].sort((left, right) =>
      compareWorldSimulationKeys(
        worldRelationKey(left.npc, left.player),
        worldRelationKey(right.npc, right.player),
      ),
    ),
    doctrines: [...state.doctrines, ...deltas.doctrines],
    schedules: [...schedules.values()].sort((left, right) =>
      compareWorldSimulationKeys(left.scheduleId, right.scheduleId),
    ),
    ledger: [...ledger.values()].sort((left, right) =>
      compareWorldSimulationKeys(
        worldResourceLedgerAccountKey(left.endpoint),
        worldResourceLedgerAccountKey(right.endpoint),
      ),
    ),
  };
}

/** Total on-ledger stock for one resource. Mint and burn are not balances. */
export function worldResourceTotal(
  state: WorldSimulationStateV1,
  resourceId: WorldResourceId,
): bigint {
  let total = 0n;
  for (const stock of state.stocks) {
    if (stock.stock.resourceId === resourceId) {
      total += BigInt(stock.amount);
    }
  }
  for (const balance of state.ledger) {
    if (balance.endpoint.resourceId === resourceId) {
      total += BigInt(balance.amount);
    }
  }
  return total;
}
