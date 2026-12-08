/** Public world-simulation rules. Keep implementation files private. */
export {
  WORLD_SIMULATION_GROWTH_LEDGER_REASON,
  WorldSimulationCacheClaimV1Schema,
  WorldSimulationLedgerMovementV1Schema,
  applyWorldSimulationTransition,
} from '../world-simulation/apply.js';
export type {
  WorldSimulationApplyInput,
  WorldSimulationCacheClaimV1,
  WorldSimulationLedgerMovementV1,
  WorldSimulationPlanV1,
  WorldSimulationRandomSource,
  WorldSimulationResultV1,
} from '../world-simulation/apply.js';
export {
  WorldGrowthRuleV1Schema,
  WorldSimulationCatalogV1Schema,
  WorldStoryProtectionV1Schema,
  buildWorldSimulationCatalogIndex,
  parseWorldSimulationCatalog,
} from '../world-simulation/catalog.js';
export type {
  WorldGrowthRuleV1,
  WorldSimulationCatalogIndex,
  WorldSimulationCatalogParseResult,
  WorldSimulationCatalogV1,
  WorldStoryProtectionV1,
} from '../world-simulation/catalog.js';
export {
  resolveWorldStockGrowthMode,
  settleWorldStockGrowth,
  settleWorldStockGrowthWithModes,
  worldStockGrowthMode,
} from '../world-simulation/growth.js';
export type {
  WorldStockGrowthMode,
  WorldStockGrowthModePolicyV1,
  WorldStockGrowthModeResolution,
  WorldStockGrowthModeSettlement,
  WorldStockGrowthModeSettlementResult,
  WorldStockGrowthSettlement,
  WorldStockGrowthSettlementResult,
} from '../world-simulation/growth.js';
export {
  parseWorldMutationProgram,
  verifyWorldMutationProgramHash,
  verifyWorldTransitionVerdict,
} from '../world-simulation/hash.js';
export type {
  VerifiedWorldTransition,
  WorldProgramHashVerification,
  WorldProgramHasher,
} from '../world-simulation/hash.js';
export {
  WORLD_SIMULATION_REJECTION_CODES,
  createWorldSimulationRejection,
} from '../world-simulation/rejections.js';
export type {
  WorldSimulationRejection,
  WorldSimulationRejectionCode,
  WorldSimulationRejectionStage,
} from '../world-simulation/rejections.js';
export {
  WorldSimulationLedgerBalanceV1Schema,
  WorldSimulationScheduleV1Schema,
  WorldSimulationStateDeltasV1Schema,
  WorldSimulationStateV1Schema,
  applyWorldSimulationDeltas,
  buildWorldSimulationStateIndex,
  findWorldDoctrineHead,
  validateWorldSimulationState,
  worldResourceTotal,
} from '../world-simulation/state.js';
export type {
  WorldSimulationLedgerBalanceV1,
  WorldSimulationScheduleV1,
  WorldSimulationStateDeltasV1,
  WorldSimulationStateIndex,
  WorldSimulationStateV1,
} from '../world-simulation/state.js';
export {
  WORLD_SIMULATION_BUDGETS_V1,
  WORLD_SIMULATION_V1_ALLOWED_OPS,
  WORLD_SIMULATION_V1_ALLOWED_TRANSFER_REASONS,
  validateWorldSimulationProgram,
} from '../world-simulation/validate.js';
export type {
  WorldSimulationBudgetsV1,
  WorldSimulationProgramValidation,
  WorldSimulationProgramValidationInput,
} from '../world-simulation/validate.js';
