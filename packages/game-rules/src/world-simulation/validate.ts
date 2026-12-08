import {
  WORLD_STOCK_TRANSFER_REASONS,
  WorldPlayerActorRefSchema,
  worldActorKey,
  worldLocationKey,
  worldStockKey,
  type WorldActorRef,
  type WorldAmount,
  type WorldLedgerAccountRef,
  type WorldMutationOpKind,
  type WorldMutationOperation,
  type WorldMutationProgramV1,
  type WorldPlayerActorRef,
  type WorldProgramHash,
  type WorldResourceKindV1,
  type WorldResourceLedgerAccountRef,
  type WorldStockRef,
  type WorldWorldId,
} from '@daoyou/game-domain/world-simulation';

import {
  parseWorldSimulationCatalog,
  type WorldSimulationCatalogIndex,
  type WorldSimulationCatalogV1,
} from './catalog.js';
import {
  checkWorldEvidenceRefs,
  type WorldSimulationOpContext,
} from './evidence.js';
import {
  parseWorldMutationProgram,
  verifyWorldMutationProgramHash,
  type WorldProgramHasher,
} from './hash.js';
import { worldGrowthRuleLookupKey } from './keys.js';
import {
  createWorldSimulationRejection,
  type WorldSimulationRejection,
} from './rejections.js';
import { checkWorldStoryProtection } from './story.js';

export const WORLD_SIMULATION_V1_ALLOWED_OPS = [
  'assert.worldRevision',
  'assert.stockRevision',
  'assert.stockAtLeast',
  'assert.cacheAvailable',
  'stock.grow',
  'stock.settle',
  'stock.transfer',
  'population.transition',
  'cache.create',
  'cache.claim',
  'cache.decay',
  'npc.move',
  'npc.terminal',
  'relation.upsert',
  'doctrine.revise',
  'schedule.create',
  'activity.observe',
] as const satisfies readonly WorldMutationOpKind[];

export const WORLD_SIMULATION_V1_ALLOWED_TRANSFER_REASONS = [
  'harvest',
  'transport',
  'tribute',
  'trade',
  'upkeep',
  'other',
] as const satisfies readonly (typeof WORLD_STOCK_TRANSFER_REASONS)[number][];

export type WorldSimulationBudgetsV1 = {
  maxOpsPerKind: Readonly<Record<WorldMutationOpKind, number>>;
  maxResourceDeltaPerProgram: WorldAmount;
  maxCacheItemsPerProgram: number;
};

export const WORLD_SIMULATION_BUDGETS_V1: WorldSimulationBudgetsV1 = {
  maxOpsPerKind: {
    'assert.worldRevision': 8,
    'assert.stockRevision': 16,
    'assert.stockAtLeast': 16,
    'assert.cacheAvailable': 16,
    'stock.grow': 16,
    'stock.settle': 16,
    'stock.transfer': 32,
    'population.transition': 8,
    'cache.create': 8,
    'cache.claim': 8,
    'cache.decay': 8,
    'npc.move': 8,
    'npc.terminal': 8,
    'relation.upsert': 16,
    'doctrine.revise': 8,
    'schedule.create': 16,
    'activity.observe': 8,
  },
  maxResourceDeltaPerProgram: '9999999999999999',
  maxCacheItemsPerProgram: 64,
};

export type WorldSimulationProgramValidationInput = {
  worldId: WorldWorldId;
  actor: WorldActorRef;
  program: unknown;
  catalog: unknown;
  programHash?: WorldProgramHash;
  hasher?: WorldProgramHasher;
  budgets?: WorldSimulationBudgetsV1;
};

export type WorldSimulationProgramValidation =
  | {
      ok: true;
      program: WorldMutationProgramV1;
      catalog: WorldSimulationCatalogV1;
      catalogIndex: WorldSimulationCatalogIndex;
    }
  | { ok: false; rejection: WorldSimulationRejection };

type ParsedProgramValidationInput = Omit<
  WorldSimulationProgramValidationInput,
  'program' | 'catalog'
> & {
  program: WorldMutationProgramV1;
  catalog: WorldSimulationCatalogV1;
  catalogIndex: WorldSimulationCatalogIndex;
};

type TransferOperation = Extract<
  WorldMutationOperation,
  { op: 'stock.transfer' }
>;

const ALLOWED_OPS = new Set<string>(WORLD_SIMULATION_V1_ALLOWED_OPS);
const ALLOWED_REASONS = new Set<string>(
  WORLD_SIMULATION_V1_ALLOWED_TRANSFER_REASONS,
);

function reject(
  code: Parameters<typeof createWorldSimulationRejection>[1],
  message: string,
  op: WorldMutationOperation,
  opIndex: number,
): WorldSimulationRejection {
  return createWorldSimulationRejection('validation', code, message, {
    opIndex,
    op: op.op,
  });
}

function isWorldActor(actor: WorldActorRef, worldId: WorldWorldId): boolean {
  return actor.kind === 'world' && actor.id === worldId;
}

function checkPlayerActorPresent(
  actor: WorldPlayerActorRef,
  context?: WorldSimulationOpContext,
): WorldSimulationRejection | null {
  const parsed = WorldPlayerActorRefSchema.safeParse(actor);
  return parsed.success
    ? null
    : createWorldSimulationRejection(
        'validation',
        'unknown_actor',
        'A player actor requires a UUID cultivator identity',
        context,
      );
}

function checkActorPresent(
  actor: WorldActorRef,
  catalogIndex: WorldSimulationCatalogIndex,
  context?: WorldSimulationOpContext,
): WorldSimulationRejection | null {
  if (actor.kind === 'world') {
    if (actor.id !== catalogIndex.catalog.worldId) {
      return createWorldSimulationRejection(
        'validation',
        'world_mismatch',
        'The world actor does not match the catalog world',
        context,
      );
    }
    return null;
  }
  if (actor.kind === 'player') {
    return checkPlayerActorPresent(actor, context);
  }
  if (!catalogIndex.actorKeys.has(worldActorKey(actor))) {
    return createWorldSimulationRejection(
      'validation',
      'unknown_actor',
      `Unknown actor ${worldActorKey(actor)}`,
      context,
    );
  }
  return null;
}

function controlsLedgerAccount(
  actor: WorldActorRef,
  account: WorldLedgerAccountRef,
  catalogIndex: WorldSimulationCatalogIndex,
): boolean {
  switch (account.kind) {
    case 'actor':
      return (
        account.actor.kind !== 'world' &&
        worldActorKey(account.actor) === worldActorKey(actor)
      );
    case 'location':
      return (
        catalogIndex.stewardedLocationKeysByActor
          .get(worldActorKey(actor))
          ?.has(worldLocationKey(account.location)) ?? false
      );
    case 'escrow':
    case 'external':
    case 'mint':
    case 'burn':
      return false;
  }
}

function checkActorAuthorityForTransfer(
  actor: WorldActorRef,
  op: TransferOperation,
  catalogIndex: WorldSimulationCatalogIndex,
): boolean {
  return controlsLedgerAccount(actor, op.from.account, catalogIndex);
}

function checkActorAuthority(
  actor: WorldActorRef,
  op: WorldMutationOperation,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (isWorldActor(actor, catalogIndex.catalog.worldId)) return null;
  const context = { opIndex, op: op.op };
  switch (op.op) {
    case 'assert.worldRevision':
    case 'assert.stockRevision':
    case 'assert.stockAtLeast':
    case 'assert.cacheAvailable':
      return null;
    case 'stock.grow':
      return createWorldSimulationRejection(
        'validation',
        'unauthorized_actor',
        'Only the world can grow natural stock',
        context,
      );
    case 'stock.settle':
      return createWorldSimulationRejection(
        'validation',
        'unauthorized_actor',
        'Only the world can settle natural stock',
        context,
      );
    case 'stock.transfer':
      return checkActorAuthorityForTransfer(actor, op, catalogIndex)
        ? null
        : createWorldSimulationRejection(
            'validation',
            'unauthorized_actor',
            'The actor does not control the transfer source',
            context,
          );
    case 'population.transition':
      return worldActorKey(op.cohort.actor) === worldActorKey(actor)
        ? null
        : createWorldSimulationRejection(
            'validation',
            'unauthorized_actor',
            'Only the cohort owner can transition a population',
            context,
          );
    case 'cache.create':
      return worldActorKey(op.sourceActor) === worldActorKey(actor)
        ? null
        : createWorldSimulationRejection(
            'validation',
            'unauthorized_actor',
            'A cache must be sourced by its proposing actor',
            context,
          );
    case 'cache.claim':
      return worldActorKey(op.claimant) === worldActorKey(actor)
        ? null
        : createWorldSimulationRejection(
            'validation',
            'unauthorized_actor',
            'A cache can only be claimed by its proposing actor',
            context,
          );
    case 'cache.decay':
      return createWorldSimulationRejection(
        'validation',
        'unauthorized_actor',
        'Only the world can decay an abandoned cache',
        context,
      );
    case 'npc.move':
      // The catalog has no NPC-to-faction ownership relation, so patrol
      // movement is proposed by the world or by the NPC itself.
      return isWorldActor(actor, catalogIndex.catalog.worldId) ||
        worldActorKey(op.npc) === worldActorKey(actor)
        ? null
        : createWorldSimulationRejection(
            'validation',
            'unauthorized_actor',
            'Only the world or the NPC itself can move an NPC',
            context,
          );
    case 'npc.terminal':
      return isWorldActor(actor, catalogIndex.catalog.worldId) ||
        worldActorKey(op.npc) === worldActorKey(actor)
        ? null
        : createWorldSimulationRejection(
            'validation',
            'unauthorized_actor',
            'Only the world or the NPC itself can terminate an NPC',
            context,
          );
    case 'relation.upsert':
      return worldActorKey(op.npc) === worldActorKey(actor)
        ? null
        : createWorldSimulationRejection(
            'validation',
            'unauthorized_actor',
            'Only the NPC can write their own player relation',
            context,
          );
    case 'doctrine.revise':
      return worldActorKey(op.npc) === worldActorKey(actor)
        ? null
        : createWorldSimulationRejection(
            'validation',
            'unauthorized_actor',
            'Only the NPC can revise their own doctrine',
            context,
          );
    case 'schedule.create':
      return worldActorKey(op.actor) === worldActorKey(actor)
        ? null
        : createWorldSimulationRejection(
            'validation',
            'unauthorized_actor',
            'An actor can only schedule its own future action',
            context,
          );
    case 'activity.observe':
      return createWorldSimulationRejection(
        'validation',
        'unauthorized_actor',
        'Only the world can record a visible world activity',
        context,
      );
  }
}

function checkStockRef(
  stock: WorldStockRef,
  op: WorldMutationOperation,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): { resource: WorldResourceKindV1 } | WorldSimulationRejection {
  const resource = catalogIndex.resourceById.get(stock.resourceId);
  if (!resource) {
    return reject(
      'unknown_resource',
      `Unknown resource ${stock.resourceId}`,
      op,
      opIndex,
    );
  }
  if (!catalogIndex.locationKeys.has(worldLocationKey(stock.location))) {
    return reject('unknown_location', 'Unknown stock location', op, opIndex);
  }
  return { resource };
}

function checkTransferEndpoint(
  endpoint: WorldResourceLedgerAccountRef,
  role: 'from' | 'to',
  op: WorldMutationOperation,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  const resource = catalogIndex.resourceById.get(endpoint.resourceId);
  if (!resource) {
    return reject(
      'unknown_resource',
      `Unknown resource ${endpoint.resourceId}`,
      op,
      opIndex,
    );
  }
  if (!resource.transferable) {
    return reject(
      'resource_not_transferable',
      `Resource ${endpoint.resourceId} cannot be transferred`,
      op,
      opIndex,
    );
  }
  const account = endpoint.account;
  switch (account.kind) {
    case 'location':
      if (!catalogIndex.locationKeys.has(worldLocationKey(account.location))) {
        return reject(
          'unknown_location',
          'Unknown ledger location',
          op,
          opIndex,
        );
      }
      return null;
    case 'actor':
      if (account.actor.kind === 'world') {
        if (account.actor.id !== catalogIndex.catalog.worldId) {
          return reject(
            'unknown_ledger_account',
            'Unknown world ledger account',
            op,
            opIndex,
          );
        }
        return null;
      }
      if (!catalogIndex.actorKeys.has(worldActorKey(account.actor))) {
        return reject(
          'unknown_ledger_account',
          'Unknown actor account',
          op,
          opIndex,
        );
      }
      return null;
    case 'escrow':
      if (!catalogIndex.escrowIds.has(account.escrowId)) {
        return reject(
          'unknown_ledger_account',
          'Unknown escrow account',
          op,
          opIndex,
        );
      }
      return null;
    case 'external':
      if (!catalogIndex.externalIds.has(account.externalId)) {
        return reject(
          'unknown_ledger_account',
          'Unknown external account',
          op,
          opIndex,
        );
      }
      return null;
    case 'mint':
      return role === 'from'
        ? reject(
            'mint_source_forbidden',
            'Stock transfers cannot mint; only growth does',
            op,
            opIndex,
          )
        : reject(
            'unknown_ledger_account',
            'A mint account cannot receive a stock transfer',
            op,
            opIndex,
          );
    case 'burn':
      return role === 'from'
        ? reject(
            'unknown_ledger_account',
            'A burn account cannot source a transfer',
            op,
            opIndex,
          )
        : null;
  }
}

function checkTransfer(
  op: TransferOperation,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (!ALLOWED_REASONS.has(op.reason)) {
    return reject(
      'transfer_reason_not_allowed',
      `Transfer reason ${op.reason} is not enabled in the first slice`,
      op,
      opIndex,
    );
  }
  const fromCheck = checkTransferEndpoint(
    op.from,
    'from',
    op,
    opIndex,
    catalogIndex,
  );
  if (fromCheck) return fromCheck;
  const toCheck = checkTransferEndpoint(op.to, 'to', op, opIndex, catalogIndex);
  if (toCheck) return toCheck;

  const resource = catalogIndex.resourceById.get(op.from.resourceId);
  if (!resource) {
    return reject(
      'unknown_resource',
      `Unknown resource ${op.from.resourceId}`,
      op,
      opIndex,
    );
  }
  if (BigInt(op.amount) > BigInt(resource.maxAmount)) {
    return reject(
      'budget_exceeded',
      `Transfer exceeds the resource maximum for ${resource.resourceId}`,
      op,
      opIndex,
    );
  }
  if (op.to.account.kind === 'burn' && !resource.destructible) {
    return reject(
      'resource_not_destructible',
      `Resource ${resource.resourceId} cannot be destroyed`,
      op,
      opIndex,
    );
  }
  return null;
}

function checkGrowth(
  op: Extract<WorldMutationOperation, { op: 'stock.grow' }>,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  const stockCheck = checkStockRef(op.stock, op, opIndex, catalogIndex);
  if (!('resource' in stockCheck)) return stockCheck;
  const { resource } = stockCheck;
  if (!resource.naturallyGrowing) {
    return reject(
      'resource_not_growth_capable',
      `Resource ${resource.resourceId} does not grow naturally`,
      op,
      opIndex,
    );
  }
  const rule = catalogIndex.growthRuleByKey.get(
    worldGrowthRuleLookupKey(
      op.stock.resourceId,
      op.stock.location,
      op.growthRuleId,
    ),
  );
  if (!rule) {
    return reject(
      'growth_rule_mismatch',
      `Unknown growth rule ${op.growthRuleId} for this stock`,
      op,
      opIndex,
    );
  }
  if (rule.amountPerWorldDay === '0') {
    return reject(
      'growth_rule_empty',
      `Growth rule ${op.growthRuleId} produces nothing`,
      op,
      opIndex,
    );
  }
  if (BigInt(op.amount) > BigInt(rule.maxAmountPerApplication)) {
    return reject(
      'growth_rule_mismatch',
      `Growth exceeds the per-application cap of ${op.growthRuleId}`,
      op,
      opIndex,
    );
  }
  if (BigInt(op.amount) > BigInt(resource.maxAmount)) {
    return reject(
      'budget_exceeded',
      `Growth exceeds the resource maximum for ${resource.resourceId}`,
      op,
      opIndex,
    );
  }
  return null;
}

/**
 * A settlement only advances the cursor of a stock that is already at
 * capacity; it never supplies a growth rule or an amount. The reducer enforces
 * the capacity and freshness invariants.
 */
function checkSettle(
  op: Extract<WorldMutationOperation, { op: 'stock.settle' }>,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  const stockCheck = checkStockRef(op.stock, op, opIndex, catalogIndex);
  if (!('resource' in stockCheck)) return stockCheck;
  const { resource } = stockCheck;
  if (!resource.naturallyGrowing) {
    return reject(
      'resource_not_growth_capable',
      `Resource ${resource.resourceId} does not grow naturally`,
      op,
      opIndex,
    );
  }
  return null;
}

function checkCohort(
  op: Extract<WorldMutationOperation, { op: 'population.transition' }>,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (!catalogIndex.actorKeys.has(worldActorKey(op.cohort.actor))) {
    return reject(
      'unknown_actor',
      `Unknown population actor ${worldActorKey(op.cohort.actor)}`,
      op,
      opIndex,
    );
  }
  if (!catalogIndex.locationKeys.has(worldLocationKey(op.cohort.location))) {
    return reject(
      'unknown_location',
      'Unknown population location',
      op,
      opIndex,
    );
  }
  return null;
}

function checkCacheCreate(
  op: Extract<WorldMutationOperation, { op: 'cache.create' }>,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (!catalogIndex.locationKeys.has(worldLocationKey(op.location))) {
    return reject('unknown_location', 'Unknown cache location', op, opIndex);
  }
  if (
    op.sourceActor.kind !== 'world' &&
    !catalogIndex.actorKeys.has(worldActorKey(op.sourceActor))
  ) {
    return reject(
      'unknown_actor',
      `Unknown cache source actor ${worldActorKey(op.sourceActor)}`,
      op,
      opIndex,
    );
  }
  for (const item of op.items) {
    if (!catalogIndex.itemIds.has(item.itemId)) {
      return reject(
        'unknown_item',
        `Unknown cache item ${item.itemId}`,
        op,
        opIndex,
      );
    }
  }
  return null;
}

function checkCacheClaim(
  op: Extract<WorldMutationOperation, { op: 'cache.claim' }>,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (op.claimant.kind === 'player') {
    return checkPlayerActorPresent(op.claimant, {
      opIndex,
      op: op.op,
    });
  }
  if (!catalogIndex.actorKeys.has(worldActorKey(op.claimant))) {
    return reject(
      'unknown_actor',
      `Unknown cache claimant ${worldActorKey(op.claimant)}`,
      op,
      opIndex,
    );
  }
  return null;
}

function checkNpcMove(
  op: Extract<WorldMutationOperation, { op: 'npc.move' }>,
  opIndex: number,
  actor: WorldActorRef,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (!catalogIndex.actorKeys.has(worldActorKey(op.npc))) {
    return reject(
      'unknown_actor',
      `Unknown moving actor ${worldActorKey(op.npc)}`,
      op,
      opIndex,
    );
  }
  if (!catalogIndex.locationKeys.has(worldLocationKey(op.fromLocation))) {
    return reject('unknown_location', 'Unknown move origin', op, opIndex);
  }
  if (!catalogIndex.locationKeys.has(worldLocationKey(op.toLocation))) {
    return reject('unknown_location', 'Unknown move destination', op, opIndex);
  }
  return checkWorldEvidenceRefs(actor, op.evidenceRefs, catalogIndex, {
    opIndex,
    op: op.op,
  });
}

function checkNpcTerminal(
  op: Extract<WorldMutationOperation, { op: 'npc.terminal' }>,
  opIndex: number,
  actor: WorldActorRef,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (!catalogIndex.actorKeys.has(worldActorKey(op.npc))) {
    return reject(
      'unknown_actor',
      `Unknown terminal actor ${worldActorKey(op.npc)}`,
      op,
      opIndex,
    );
  }
  if (!catalogIndex.locationKeys.has(worldLocationKey(op.location))) {
    return reject('unknown_location', 'Unknown terminal location', op, opIndex);
  }
  return checkWorldEvidenceRefs(actor, op.evidenceRefs, catalogIndex, {
    opIndex,
    op: op.op,
  });
}

function checkRelation(
  op: Extract<WorldMutationOperation, { op: 'relation.upsert' }>,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (!catalogIndex.actorKeys.has(worldActorKey(op.npc))) {
    return reject('unknown_actor', 'Unknown relation NPC', op, opIndex);
  }
  const playerCheck = checkPlayerActorPresent(op.player, {
    opIndex,
    op: op.op,
  });
  if (playerCheck) return playerCheck;
  return checkWorldEvidenceRefs(op.npc, op.evidenceRefs, catalogIndex, {
    opIndex,
    op: op.op,
  });
}

function checkDoctrine(
  op: Extract<WorldMutationOperation, { op: 'doctrine.revise' }>,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (!catalogIndex.actorKeys.has(worldActorKey(op.npc))) {
    return reject('unknown_actor', 'Unknown doctrine NPC', op, opIndex);
  }
  return checkWorldEvidenceRefs(
    op.npc,
    op.revision.evidenceRefs,
    catalogIndex,
    { opIndex, op: op.op },
  );
}

function checkSchedule(
  op: Extract<WorldMutationOperation, { op: 'schedule.create' }>,
  opIndex: number,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  const actorCheck = checkActorPresent(op.actor, catalogIndex, {
    opIndex,
    op: op.op,
  });
  if (actorCheck) return actorCheck;
  if (op.actor.kind === 'player') {
    return reject(
      'unauthorized_actor',
      'A player actor cannot own a world schedule',
      op,
      opIndex,
    );
  }
  return checkWorldEvidenceRefs(
    op.actor,
    op.intent.knowledgeRefs,
    catalogIndex,
    { opIndex, op: op.op },
  );
}

/**
 * A visible activity is provenance, not state: it must point at a registered
 * place and carry world-checkable evidence. The silent-location rule lives in
 * story protection, which keeps the world-only schedule categories exempt.
 */
function checkActivityObserve(
  op: Extract<WorldMutationOperation, { op: 'activity.observe' }>,
  opIndex: number,
  actor: WorldActorRef,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (!catalogIndex.locationKeys.has(worldLocationKey(op.location))) {
    return reject('unknown_location', 'Unknown activity location', op, opIndex);
  }
  return checkWorldEvidenceRefs(actor, op.evidenceRefs, catalogIndex, {
    opIndex,
    op: op.op,
  });
}

function checkStaticOperation(
  op: WorldMutationOperation,
  opIndex: number,
  actor: WorldActorRef,
  catalogIndex: WorldSimulationCatalogIndex,
): WorldSimulationRejection | null {
  if (!ALLOWED_OPS.has(op.op)) {
    return reject(
      'op_not_allowed',
      `Operation ${op.op} is not enabled in the first slice`,
      op,
      opIndex,
    );
  }
  const actorPresent = checkActorPresent(actor, catalogIndex, {
    opIndex,
    op: op.op,
  });
  if (actorPresent) return actorPresent;
  const authority = checkActorAuthority(actor, op, opIndex, catalogIndex);
  if (authority) return authority;
  const story = checkWorldStoryProtection({
    op,
    opIndex,
    proposer: actor,
    catalogIndex,
  });
  if (story) return story;

  switch (op.op) {
    case 'assert.worldRevision':
    case 'assert.cacheAvailable':
      return null;
    case 'assert.stockRevision':
    case 'assert.stockAtLeast': {
      const stockCheck = checkStockRef(op.stock, op, opIndex, catalogIndex);
      return 'resource' in stockCheck ? null : stockCheck;
    }
    case 'stock.grow':
      return checkGrowth(op, opIndex, catalogIndex);
    case 'stock.settle':
      return checkSettle(op, opIndex, catalogIndex);
    case 'stock.transfer':
      return checkTransfer(op, opIndex, catalogIndex);
    case 'population.transition':
      return checkCohort(op, opIndex, catalogIndex);
    case 'cache.create':
      return checkCacheCreate(op, opIndex, catalogIndex);
    case 'cache.claim':
      return checkCacheClaim(op, opIndex, catalogIndex);
    case 'cache.decay':
      return null;
    case 'npc.move':
      return checkNpcMove(op, opIndex, actor, catalogIndex);
    case 'npc.terminal':
      return checkNpcTerminal(op, opIndex, actor, catalogIndex);
    case 'relation.upsert':
      return checkRelation(op, opIndex, catalogIndex);
    case 'doctrine.revise':
      return checkDoctrine(op, opIndex, catalogIndex);
    case 'schedule.create':
      return checkSchedule(op, opIndex, catalogIndex);
    case 'activity.observe':
      return checkActivityObserve(op, opIndex, actor, catalogIndex);
  }
}

function checkProgramBudgets(
  program: WorldMutationProgramV1,
  budgets: WorldSimulationBudgetsV1,
): WorldSimulationRejection | null {
  let maxResourceDelta: bigint;
  try {
    maxResourceDelta = BigInt(budgets.maxResourceDeltaPerProgram);
  } catch {
    return createWorldSimulationRejection(
      'validation',
      'invalid_validation_input',
      'The movement budget must be a canonical integer amount',
    );
  }
  if (maxResourceDelta < 0n) {
    return createWorldSimulationRejection(
      'validation',
      'invalid_validation_input',
      'The movement budget cannot be negative',
    );
  }
  const counts = new Map<string, number>();
  const deltas = new Map<string, bigint>();
  let cacheItems = 0;
  const cacheIds = new Set<string>();
  const decayedCacheIds = new Set<string>();
  const movedNpcKeys = new Set<string>();
  const terminalNpcKeys = new Set<string>();
  const settledStockKeys = new Set<string>();
  const scheduleIds = new Set<string>();
  const doctrineIds = new Set<string>();
  const activityIds = new Set<string>();

  for (const [index, op] of program.ops.entries()) {
    counts.set(op.op, (counts.get(op.op) ?? 0) + 1);
    if ((counts.get(op.op) ?? 0) > (budgets.maxOpsPerKind[op.op] ?? 0)) {
      return reject(
        'budget_exceeded',
        `Program exceeds the ${op.op} operation budget`,
        op,
        index,
      );
    }

    const movement =
      op.op === 'stock.transfer'
        ? { resourceId: op.from.resourceId, amount: op.amount }
        : op.op === 'stock.grow'
          ? { resourceId: op.stock.resourceId, amount: op.amount }
          : null;
    if (movement) {
      const next =
        (deltas.get(movement.resourceId) ?? 0n) + BigInt(movement.amount);
      if (maxResourceDelta < next) {
        return reject(
          'budget_exceeded',
          `Program exceeds the ${movement.resourceId} movement budget`,
          op,
          index,
        );
      }
      deltas.set(movement.resourceId, next);
    }

    if (op.op === 'cache.create') {
      if (cacheIds.has(op.cacheId)) {
        return reject(
          'duplicate_identifier',
          `Cache ${op.cacheId} is created more than once`,
          op,
          index,
        );
      }
      cacheIds.add(op.cacheId);
      cacheItems += op.items.length;
      if (cacheItems > budgets.maxCacheItemsPerProgram) {
        return reject(
          'budget_exceeded',
          'Program exceeds the cache item budget',
          op,
          index,
        );
      }
    }
    if (op.op === 'cache.decay') {
      if (decayedCacheIds.has(op.cacheId)) {
        return reject(
          'duplicate_identifier',
          `Cache ${op.cacheId} is decayed more than once`,
          op,
          index,
        );
      }
      decayedCacheIds.add(op.cacheId);
    }
    if (op.op === 'stock.settle') {
      const stockKey = worldStockKey(op.stock);
      if (settledStockKeys.has(stockKey)) {
        return reject(
          'duplicate_identifier',
          `Stock ${stockKey} is settled more than once`,
          op,
          index,
        );
      }
      settledStockKeys.add(stockKey);
    }
    if (op.op === 'npc.move') {
      const npcKey = worldActorKey(op.npc);
      if (movedNpcKeys.has(npcKey)) {
        return reject(
          'duplicate_identifier',
          `NPC ${npcKey} moves more than once`,
          op,
          index,
        );
      }
      movedNpcKeys.add(npcKey);
    }
    if (op.op === 'npc.terminal') {
      const npcKey = worldActorKey(op.npc);
      if (terminalNpcKeys.has(npcKey)) {
        return reject(
          'duplicate_identifier',
          `NPC ${npcKey} is terminated more than once`,
          op,
          index,
        );
      }
      terminalNpcKeys.add(npcKey);
    }
    if (op.op === 'schedule.create') {
      if (scheduleIds.has(op.scheduleId)) {
        return reject(
          'duplicate_identifier',
          `Schedule ${op.scheduleId} is created more than once`,
          op,
          index,
        );
      }
      scheduleIds.add(op.scheduleId);
    }
    if (op.op === 'doctrine.revise') {
      if (doctrineIds.has(op.revision.revisionId)) {
        return reject(
          'duplicate_identifier',
          `Doctrine revision ${op.revision.revisionId} is applied more than once`,
          op,
          index,
        );
      }
      doctrineIds.add(op.revision.revisionId);
    }
    if (op.op === 'activity.observe') {
      if (activityIds.has(op.activityId)) {
        return reject(
          'duplicate_identifier',
          `Activity ${op.activityId} is observed more than once`,
          op,
          index,
        );
      }
      activityIds.add(op.activityId);
    }
  }
  return null;
}

export function validateParsedWorldSimulationProgram(
  input: ParsedProgramValidationInput,
): WorldSimulationProgramValidation {
  if (input.worldId !== input.catalog.worldId) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'world_mismatch',
        'The program world does not match the catalog world',
      ),
    };
  }
  const actorPresent = checkActorPresent(input.actor, input.catalogIndex);
  if (actorPresent) return { ok: false, rejection: actorPresent };

  if (input.programHash !== undefined) {
    if (!input.hasher) {
      return {
        ok: false,
        rejection: createWorldSimulationRejection(
          'validation',
          'invalid_validation_input',
          'A program hash requires a host hasher',
        ),
      };
    }
    const hashCheck = verifyWorldMutationProgramHash({
      program: input.program,
      expectedHash: input.programHash,
      hasher: input.hasher,
    });
    if (!hashCheck.ok) return { ok: false, rejection: hashCheck.rejection };
  }

  const budgets = input.budgets ?? WORLD_SIMULATION_BUDGETS_V1;
  const budgetCheck = checkProgramBudgets(input.program, budgets);
  if (budgetCheck) return { ok: false, rejection: budgetCheck };

  for (const [index, op] of input.program.ops.entries()) {
    const check = checkStaticOperation(
      op,
      index,
      input.actor,
      input.catalogIndex,
    );
    if (check) return { ok: false, rejection: check };
  }

  return {
    ok: true,
    program: input.program,
    catalog: input.catalog,
    catalogIndex: input.catalogIndex,
  };
}

export function validateWorldSimulationProgram(
  input: WorldSimulationProgramValidationInput,
): WorldSimulationProgramValidation {
  const catalog = parseWorldSimulationCatalog(input.catalog);
  if (!catalog.ok) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'invalid_catalog',
        catalog.message,
      ),
    };
  }
  const program = parseWorldMutationProgram(input.program);
  if (!program.ok) {
    return {
      ok: false,
      rejection: createWorldSimulationRejection(
        'validation',
        'invalid_program',
        program.message,
      ),
    };
  }
  return validateParsedWorldSimulationProgram({
    ...input,
    program: program.program,
    catalog: catalog.catalog,
    catalogIndex: catalog.index,
  });
}
