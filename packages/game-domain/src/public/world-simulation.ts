/** Public world-simulation domain models. Keep implementation files private. */
export {
  WORLD_NPC_ALIAS_SOURCE_VALUES,
  WORLD_NPC_ROLE_VALUES,
  WORLD_NPC_STATUS_VALUES,
  WORLD_RELATION_SCORE_MAX,
  WorldDoctrineRevisionDraftSchema,
  WorldDoctrineRevisionV1Schema,
  WorldFactionIdentityV1Schema,
  WorldNpcAliasSchema,
  WorldNpcIdentityV1Schema,
  WorldNpcPlayerRelationV1Schema,
  WorldNpcStateV1Schema,
  WorldRelationScoresSchema,
} from '../world-simulation/actors.js';
export type {
  WorldDoctrineRevisionDraft,
  WorldDoctrineRevisionV1,
  WorldFactionIdentityV1,
  WorldNpcAlias,
  WorldNpcIdentityV1,
  WorldNpcPlayerRelationV1,
  WorldNpcStateV1,
  WorldRelationScores,
} from '../world-simulation/actors.js';
export {
  WORLD_AMOUNT_MAX_DIGITS,
  WORLD_MUTATION_MAX_AMOUNT,
  WORLD_MUTATION_MAX_AMOUNT_DIGITS,
  WorldAmountSchema,
  WorldMutationAmountSchema,
  WorldMutationDeltaSchema,
  WorldPositiveAmountSchema,
  compareWorldAmounts,
  formatWorldAmount,
  isWorldAmount,
  parseWorldAmount,
} from '../world-simulation/amounts.js';
export type {
  WorldAmount,
  WorldMutationAmount,
} from '../world-simulation/amounts.js';
export {
  WORLD_CACHE_DECAY_REASONS,
  WORLD_CACHE_STATUS_VALUES,
  WorldCacheItemSchema,
  WorldCacheV1Schema,
} from '../world-simulation/caches.js';
export type {
  WorldCacheItem,
  WorldCacheV1,
} from '../world-simulation/caches.js';
export {
  canonicalizeWorldSimulationJson,
  worldMutationProgramHashInput,
  worldMutationProgramsEqual,
} from '../world-simulation/canonical.js';
export {
  WORLD_FACT_KINDS,
  WorldActivityObservedFactSchema,
  WorldCacheClaimedFactSchema,
  WorldCacheCreatedFactSchema,
  WorldCacheDecayedFactSchema,
  WorldDoctrineRevisedFactSchema,
  WorldFactV1Schema,
  WorldNpcMovedFactSchema,
  WorldNpcTerminatedFactSchema,
  WorldPopulationTransitionedFactSchema,
  WorldRelationUpdatedFactSchema,
  WorldScheduleCreatedFactSchema,
  WorldStockGrownFactSchema,
  WorldStockSettledFactSchema,
  WorldStockTransferredFactSchema,
} from '../world-simulation/facts.js';
export type { WorldFactV1 } from '../world-simulation/facts.js';
export {
  WORLD_ACTOR_KINDS,
  WORLD_CONTENT_HASH_PATTERN,
  WORLD_KNOWLEDGE_SOURCE_VALUES,
  WORLD_PROGRAM_HASH_PATTERN,
  WORLD_RESOURCE_ID_PATTERN,
  WORLD_STABLE_ID_PATTERN,
  WORLD_WORLD_ID_PATTERN,
  WorldActorRefSchema,
  WorldAggregateActorRefSchema,
  WorldAreaLocationRefSchema,
  WorldContentHashSchema,
  WorldFactionActorRefSchema,
  WorldKnowledgeRefSchema,
  WorldLocationRefSchema,
  WorldNodeLocationRefSchema,
  WorldNpcActorRefSchema,
  WorldPlayerActorRefSchema,
  WorldProgramHashSchema,
  WorldResourceIdSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldSystemActorRefSchema,
  WorldTickSchema,
  WorldWorldIdSchema,
  sameWorldActor,
  sameWorldLocation,
  worldActorKey,
  worldLocationKey,
} from '../world-simulation/identity.js';
export type {
  WorldActorRef,
  WorldAggregateActorRef,
  WorldAreaLocationRef,
  WorldContentHash,
  WorldFactionActorRef,
  WorldKnowledgeRef,
  WorldLocationRef,
  WorldNodeLocationRef,
  WorldNpcActorRef,
  WorldPlayerActorRef,
  WorldProgramHash,
  WorldResourceId,
  WorldRevision,
  WorldStableId,
  WorldSystemActorRef,
  WorldTick,
  WorldWorldId,
} from '../world-simulation/identity.js';
export { WorldTransitionIntentSchema } from '../world-simulation/intent.js';
export type { WorldTransitionIntent } from '../world-simulation/intent.js';
export {
  WorldPopulationCohortRefSchema,
  WorldPopulationCohortV1Schema,
} from '../world-simulation/populations.js';
export type {
  WorldPopulationCohortRef,
  WorldPopulationCohortV1,
} from '../world-simulation/populations.js';
export {
  WORLD_ACTIVITY_CATEGORIES,
  WORLD_ACTIVITY_SUMMARY_MAX_LENGTH,
  WORLD_MUTATION_OP_KINDS,
  WORLD_MUTATION_PROGRAM_VERSION,
  WORLD_STOCK_TRANSFER_REASONS,
  WorldActivityObserveOperationSchema,
  WorldAssertCacheAvailableOperationSchema,
  WorldAssertStockAtLeastOperationSchema,
  WorldAssertStockRevisionOperationSchema,
  WorldAssertWorldRevisionOperationSchema,
  WorldCacheClaimOperationSchema,
  WorldCacheCreateOperationSchema,
  WorldCacheDecayOperationSchema,
  WorldDoctrineReviseOperationSchema,
  WorldMutationOperationSchema,
  WorldMutationProgramV1Schema,
  WorldNpcMoveOperationSchema,
  WorldNpcTerminalOperationSchema,
  WorldPopulationTransitionOperationSchema,
  WorldRelationUpsertOperationSchema,
  WorldScheduleCreateOperationSchema,
  WorldStockGrowOperationSchema,
  WorldStockSettleOperationSchema,
  WorldStockTransferOperationSchema,
} from '../world-simulation/program.js';
export type {
  WorldActivityCategory,
  WorldMutationOpKind,
  WorldMutationOperation,
  WorldMutationProgramV1,
} from '../world-simulation/program.js';
export {
  WORLD_LEDGER_ACCOUNT_KINDS,
  WORLD_RESOURCE_ACCOUNTING_VALUES,
  WorldActorLedgerAccountSchema,
  WorldBurnLedgerAccountSchema,
  WorldEscrowLedgerAccountSchema,
  WorldExternalLedgerAccountSchema,
  WorldLedgerAccountRefSchema,
  WorldLedgerRefSchema,
  WorldLocationLedgerAccountSchema,
  WorldLocationStockV1Schema,
  WorldMintLedgerAccountSchema,
  WorldResourceKindV1Schema,
  WorldResourceLedgerAccountRefSchema,
  WorldStockRefSchema,
  sameWorldResourceLedgerAccount,
  sameWorldStock,
  worldLedgerAccountKey,
  worldResourceLedgerAccountKey,
  worldStockKey,
} from '../world-simulation/resources.js';
export type {
  WorldLedgerAccountRef,
  WorldLedgerRef,
  WorldLocationStockV1,
  WorldResourceKindV1,
  WorldResourceLedgerAccountRef,
  WorldStockRef,
} from '../world-simulation/resources.js';
export {
  WORLD_PROGRAM_CHANGE_KINDS,
  WORLD_TRANSITION_DECISIONS,
  WorldIdempotencyKeySchema,
  WorldProgramChangeSchema,
  WorldTransitionAppliedV1Schema,
  WorldTransitionProposalV1Schema,
  WorldTransitionVerdictV1Schema,
} from '../world-simulation/transition.js';
export type {
  WorldIdempotencyKey,
  WorldProgramChange,
  WorldProgramChangeKind,
  WorldTransitionAppliedV1,
  WorldTransitionDecision,
  WorldTransitionProposalV1,
  WorldTransitionVerdictV1,
} from '../world-simulation/transition.js';
export {
  WORLD_SIMULATION_TICKS_PER_DAY,
  WorldStateV1Schema,
} from '../world-simulation/world.js';
export type { WorldStateV1 } from '../world-simulation/world.js';
