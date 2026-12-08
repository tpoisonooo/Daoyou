import type { WorldMutationOpKind } from '@daoyou/game-domain/world-simulation';

export const WORLD_SIMULATION_REJECTION_CODES = [
  'invalid_catalog',
  'invalid_program',
  'invalid_state',
  'invalid_transition',
  'invalid_validation_input',
  'world_mismatch',
  'unknown_actor',
  'unauthorized_actor',
  'op_not_allowed',
  'transfer_reason_not_allowed',
  'unknown_resource',
  'resource_not_transferable',
  'resource_not_growth_capable',
  'resource_not_destructible',
  'growth_rule_mismatch',
  'growth_rule_empty',
  'unknown_location',
  'unknown_item',
  'unknown_ledger_account',
  'unknown_stock',
  'unknown_cohort',
  'mint_source_forbidden',
  'budget_exceeded',
  'story_protected_actor',
  'silent_location',
  'evidence_unknown',
  'evidence_invalid_source',
  'evidence_duplicate',
  'duplicate_identifier',
  'hash_invalid',
  'hash_mismatch',
  'hash_provider_invalid',
  'stale_world_revision',
  'tick_regression',
  'world_revision_overflow',
  'stock_revision_overflow',
  'revision_overflow',
  'stale_stock_revision',
  'stock_assertion_failed',
  'insufficient_stock',
  'insufficient_balance',
  'capacity_exceeded',
  'capacity_not_full',
  'cache_already_exists',
  'cache_unavailable',
  'stale_cache_revision',
  'unknown_npc_state',
  'npc_not_active',
  'npc_location_mismatch',
  'stale_npc_revision',
  'claimant_not_present',
  'population_insufficient',
  'population_capacity_exceeded',
  'stale_population_revision',
  'doctrine_basis_invalid',
  'doctrine_duplicate',
  'stale_relation_revision',
  'relation_revision_invalid',
  'schedule_exists',
  'schedule_tick_invalid',
  'invalid_world_day_length',
] as const;

export type WorldSimulationRejectionCode =
  (typeof WORLD_SIMULATION_REJECTION_CODES)[number];

export type WorldSimulationRejectionStage = 'validation' | 'apply';

export type WorldSimulationRejection = {
  version: 1;
  ok: false;
  stage: WorldSimulationRejectionStage;
  code: WorldSimulationRejectionCode;
  message: string;
  opIndex?: number;
  op?: WorldMutationOpKind;
};

export function createWorldSimulationRejection(
  stage: WorldSimulationRejectionStage,
  code: WorldSimulationRejectionCode,
  message: string,
  context: { opIndex?: number; op?: WorldMutationOpKind } = {},
): WorldSimulationRejection {
  return {
    version: 1,
    ok: false,
    stage,
    code,
    message,
    ...(context.opIndex === undefined ? {} : { opIndex: context.opIndex }),
    ...(context.op === undefined ? {} : { op: context.op }),
  };
}
