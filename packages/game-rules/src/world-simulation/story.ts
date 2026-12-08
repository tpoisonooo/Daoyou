import {
  sameWorldActor,
  worldActorKey,
  worldLocationKey,
  type WorldActorRef,
  type WorldMutationOperation,
  type WorldNpcActorRef,
} from '@daoyou/game-domain/world-simulation';

import type { WorldSimulationCatalogIndex } from './catalog.js';
import {
  createWorldSimulationRejection,
  type WorldSimulationRejection,
} from './rejections.js';

function isSilentLocation(
  location: Parameters<typeof worldLocationKey>[0],
  catalogIndex: WorldSimulationCatalogIndex,
): boolean {
  return catalogIndex.silentLocationKeys.has(worldLocationKey(location));
}

function isProtectedActor(
  actor: WorldActorRef,
  catalogIndex: WorldSimulationCatalogIndex,
): boolean {
  return catalogIndex.protectedActorKeys.has(worldActorKey(actor));
}

/**
 * For NPCs the catalog's stewarded locations are resolved by the host from the
 * identity home, initial location and story-guard required locations, so they
 * are the approved story footprint a protected NPC may move within.
 */
function approvedNpcLocationKeys(
  npc: WorldNpcActorRef,
  catalogIndex: WorldSimulationCatalogIndex,
): ReadonlySet<string> | undefined {
  return catalogIndex.stewardedLocationKeysByActor.get(worldActorKey(npc));
}

/**
 * Story protection is a server-side refusal, never a clamped value. The host
 * supplies the currently protected actors and silent locations; an empty guard
 * means no active story window.
 */
export function checkWorldStoryProtection(input: {
  op: WorldMutationOperation;
  opIndex: number;
  proposer: WorldActorRef;
  catalogIndex: WorldSimulationCatalogIndex;
}): WorldSimulationRejection | null {
  const { op, opIndex, proposer, catalogIndex } = input;
  const context = { opIndex, op: op.op };

  switch (op.op) {
    case 'cache.create':
      if (isProtectedActor(op.sourceActor, catalogIndex)) {
        return createWorldSimulationRejection(
          'validation',
          'story_protected_actor',
          'A story-protected actor cannot source a cache',
          context,
        );
      }
      if (isSilentLocation(op.location, catalogIndex)) {
        return createWorldSimulationRejection(
          'validation',
          'silent_location',
          'A cache cannot be created inside a silent story location',
          context,
        );
      }
      return null;
    case 'cache.claim':
      if (catalogIndex.nonClaimantActorKeys.has(worldActorKey(op.claimant))) {
        return createWorldSimulationRejection(
          'validation',
          'story_protected_actor',
          'This actor is not allowed to claim caches',
          context,
        );
      }
      return null;
    case 'stock.transfer': {
      if (
        op.to.account.kind === 'location' &&
        isSilentLocation(op.to.account.location, catalogIndex)
      ) {
        return createWorldSimulationRejection(
          'validation',
          'silent_location',
          'Stock cannot move into a silent story location',
          context,
        );
      }
      if (
        op.from.account.kind === 'location' &&
        isSilentLocation(op.from.account.location, catalogIndex)
      ) {
        // A harvest is a world proposal that removes herbs from the silent
        // ferry into a normal location; the story window protects the place,
        // not the resource leaving it.
        const worldHarvest =
          proposer.kind === 'world' && op.reason === 'harvest';
        if (!worldHarvest) {
          return createWorldSimulationRejection(
            'validation',
            'silent_location',
            'Stock cannot move out of a silent story location',
            context,
          );
        }
      }
      if (
        op.from.account.kind === 'actor' &&
        isProtectedActor(op.from.account.actor, catalogIndex) &&
        !sameWorldActor(op.from.account.actor, proposer)
      ) {
        return createWorldSimulationRejection(
          'validation',
          'story_protected_actor',
          'Another actor cannot debit a story-protected actor',
          context,
        );
      }
      return null;
    }
    case 'population.transition':
      if (isSilentLocation(op.cohort.location, catalogIndex)) {
        return createWorldSimulationRejection(
          'validation',
          'silent_location',
          'Population transitions cannot occur in a silent story location',
          context,
        );
      }
      return null;
    case 'npc.move':
      if (isProtectedActor(op.npc, catalogIndex)) {
        const approved = approvedNpcLocationKeys(op.npc, catalogIndex);
        if (!approved?.has(worldLocationKey(op.toLocation))) {
          return createWorldSimulationRejection(
            'validation',
            'story_protected_actor',
            'A story-protected NPC cannot leave its approved story locations',
            context,
          );
        }
        // The approved story footprint owns these places, so a protected NPC
        // may keep its route through a location that is silent to everyone
        // else (e.g. Ahe's ferry delivery inside the whole-place guard).
        return null;
      }
      if (isSilentLocation(op.toLocation, catalogIndex)) {
        return createWorldSimulationRejection(
          'validation',
          'silent_location',
          'An NPC cannot move into a silent story location',
          context,
        );
      }
      return null;
    case 'npc.terminal':
      if (isProtectedActor(op.npc, catalogIndex)) {
        return createWorldSimulationRejection(
          'validation',
          'story_protected_actor',
          'A story-protected NPC cannot die',
          context,
        );
      }
      if (isSilentLocation(op.location, catalogIndex)) {
        return createWorldSimulationRejection(
          'validation',
          'silent_location',
          'An NPC cannot die inside a silent story location',
          context,
        );
      }
      return null;
    case 'activity.observe':
      // A visible activity moves nothing. The world may still record the
      // public ferry/patrol/search schedules that pass a silent place, because
      // their content already keeps clear of the protected facility window.
      // Free-form custom narration stays rejected inside a silent location.
      if (
        isSilentLocation(op.location, catalogIndex) &&
        op.category === 'custom'
      ) {
        return createWorldSimulationRejection(
          'validation',
          'silent_location',
          'A silent story location only accepts public schedule activities',
          context,
        );
      }
      return null;
    case 'stock.grow':
    case 'stock.settle':
    case 'cache.decay':
      return null;
    case 'assert.worldRevision':
    case 'assert.stockRevision':
    case 'assert.stockAtLeast':
    case 'assert.cacheAvailable':
    case 'relation.upsert':
    case 'doctrine.revise':
    case 'schedule.create':
      return null;
  }
}
