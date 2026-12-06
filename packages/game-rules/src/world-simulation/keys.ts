import {
  worldActorKey,
  worldLocationKey,
  type WorldKnowledgeRef,
  type WorldLocationRef,
  type WorldNpcActorRef,
  type WorldPlayerActorRef,
  type WorldPopulationCohortRef,
  type WorldResourceId,
  type WorldStableId,
} from '@daoyou/game-domain/world-simulation';

export function worldEvidenceRefKey(ref: WorldKnowledgeRef): string {
  return `${ref.source}:${ref.refId}`;
}

export function worldCohortKey(cohort: WorldPopulationCohortRef): string {
  return `${cohort.cohortId}#${worldActorKey(cohort.actor)}#${worldLocationKey(cohort.location)}`;
}

export function worldRelationKey(
  npc: WorldNpcActorRef,
  player: WorldPlayerActorRef,
): string {
  return `${worldActorKey(npc)}#${worldActorKey(player)}`;
}

export function worldDoctrineKey(
  npc: WorldNpcActorRef,
  doctrineRef: WorldStableId,
): string {
  return `${worldActorKey(npc)}#${doctrineRef}`;
}

export function worldGrowthRuleLookupKey(
  resourceId: WorldResourceId,
  location: WorldLocationRef,
  growthRuleId: WorldStableId,
): string {
  return `${resourceId}#${worldLocationKey(location)}#${growthRuleId}`;
}

export function compareWorldSimulationKeys(
  left: string,
  right: string,
): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
