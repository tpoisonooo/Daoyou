import type { WorldTransitionVerdictRecordV1 } from '@daoyou/contracts/world-simulation';
import type {
  WorldCacheV1,
  WorldDoctrineRevisionV1,
  WorldKnowledgeRef,
  WorldLocationRef,
  WorldLocationStockV1,
  WorldNpcStateV1,
  WorldPopulationCohortV1,
  WorldResourceKindV1,
  WorldResourceLedgerAccountRef,
  WorldTransitionProposalV1,
  WorldActorRef,
} from '@daoyou/game-domain/world-simulation';
import { WorldMutationProgramV1Schema } from '@daoyou/game-domain/world-simulation';
import type {
  WorldSimulationLedgerBalanceV1,
  WorldSimulationScheduleV1,
  WorldStoryProtectionV1,
} from '@daoyou/game-rules/world-simulation';
import { z } from 'zod';

export const WORLD_AGENT_SUBJECT_IDS = [
  'wanqiao',
  'huangfeng',
  'ahe',
  'baishui-town-populace',
] as const;

export type WorldAgentSubjectId = (typeof WORLD_AGENT_SUBJECT_IDS)[number];

export const WORLD_AGENT_MODES = ['auto', 'fake', 'native'] as const;

export type WorldAgentMode = (typeof WORLD_AGENT_MODES)[number];

export const WORLD_AGENT_PROVIDERS = ['fake', 'native'] as const;

export type WorldAgentProvider = (typeof WORLD_AGENT_PROVIDERS)[number];

export const WORLD_AGENT_FAKE_DECISIONS = [
  'approved',
  'revised',
  'rejected',
] as const;

export type WorldAgentFakeDecision =
  (typeof WORLD_AGENT_FAKE_DECISIONS)[number];

export const WORLD_AGENT_ACTOR_PROPOSAL_LABEL =
  'world-simulation-actor-proposal';
export const WORLD_AGENT_HEAVEN_VERDICT_LABEL =
  'world-simulation-heaven-verdict';
export const WORLD_AGENT_MODEL_ALIAS = 'alibaba.fast';
export const WORLD_AGENT_MAX_SCHEDULE_DUE_TICK_OFFSET = 7;
export const WORLD_AGENT_MAX_EVIDENCE_REFS = 8;
export const WORLD_AGENT_MAX_PROGRAM_OPS = 64;

const WORLD_AGENT_EVIDENCE_KEY_PATTERN =
  /^(applied-fact|domain-event|story-beat|npc-memory|observation|world-snapshot|content):[A-Za-z0-9][A-Za-z0-9._:/>#-]{0,191}$/;

export const WorldAgentEvidenceKeySchema = z
  .string()
  .trim()
  .min(3)
  .max(200)
  .regex(
    WORLD_AGENT_EVIDENCE_KEY_PATTERN,
    'Expected a bounded world evidence reference key',
  );

const WorldAgentSchedulePlanSchema = z.strictObject({
  kind: z.literal('schedule.self'),
  dueTickOffset: z
    .number()
    .int()
    .min(1)
    .max(WORLD_AGENT_MAX_SCHEDULE_DUE_TICK_OFFSET),
  locationKey: z.string().trim().min(1).max(160),
  summary: z.string().trim().min(1).max(500),
  rationale: z.string().trim().min(1).max(2000),
  evidenceRefKeys: z
    .array(WorldAgentEvidenceKeySchema)
    .max(WORLD_AGENT_MAX_EVIDENCE_REFS),
});

const WorldAgentDoctrinePlanSchema = z.strictObject({
  kind: z.literal('doctrine.revise'),
  summary: z.string().trim().min(1).max(1000),
  rationale: z.string().trim().min(1).max(2000),
  evidenceRefKeys: z
    .array(WorldAgentEvidenceKeySchema)
    .min(1)
    .max(WORLD_AGENT_MAX_EVIDENCE_REFS),
});

export const WorldAgentPlanSchema = z.discriminatedUnion('kind', [
  WorldAgentSchedulePlanSchema,
  WorldAgentDoctrinePlanSchema,
]);

export type WorldAgentPlan = z.infer<typeof WorldAgentPlanSchema>;

export const WorldHeavenDecisionSchema = z
  .strictObject({
    decision: z.enum(['approved', 'revised', 'rejected']),
    rationale: z.string().trim().min(1).max(2000),
    revisedProgram: WorldMutationProgramV1Schema.optional(),
  })
  .superRefine((decision, ctx) => {
    if (decision.decision === 'revised') {
      if (!decision.revisedProgram) {
        ctx.addIssue({
          code: 'custom',
          message: 'A revised verdict requires a complete revised program',
          path: ['revisedProgram'],
        });
      }
      return;
    }
    if (decision.revisedProgram) {
      ctx.addIssue({
        code: 'custom',
        message: 'Only a revised verdict may carry a revised program',
        path: ['revisedProgram'],
      });
    }
  });

export type WorldHeavenDecision = z.infer<typeof WorldHeavenDecisionSchema>;

export interface WorldAgentEvidenceView {
  key: string;
  source: WorldKnowledgeRef['source'];
  refId: string;
}

export interface WorldAgentDoctrineView {
  doctrineRef: string;
  displayName: string;
  stableCore: string[];
  publicClaim: string;
  actualStrategy: string[];
  privateDoubt: string;
  sevenSeeds: {
    irreplaceableAdvantage: string;
    externalDependency: string;
    ongoingUpkeep: string;
    bindingObligation: string;
    approachingPressure: string;
    relationToAnotherSubject: string;
    unacknowledgedExit: string;
  };
  knowledgeBoundary: {
    knows: string[];
    unknown: string[];
    inferableButFallible: string[];
  };
  initialPressures: string[];
  failureModes: string[];
  allowedChanges: string[];
  forbiddenChanges: string[];
  storyProtectionConstraints: string[];
}

export interface WorldAgentDoctrinePublicView {
  doctrineRef: string;
  displayName: string;
  stableCore: string[];
  publicClaim: string;
  actualStrategy: string[];
  knowledgeBoundary: WorldAgentDoctrineView['knowledgeBoundary'];
  allowedChanges: string[];
  forbiddenChanges: string[];
  storyProtectionConstraints: string[];
}

export interface WorldAgentVisiblePressure {
  pressureId: string;
  label: string;
  observableClue: string;
}

export interface WorldAgentVisibleLocation {
  key: string;
  location: WorldLocationRef;
  displayName: string;
  role: string;
  observablePressures: WorldAgentVisiblePressure[];
}

export interface WorldAgentVisibleStock {
  locationKey: string;
  location: WorldLocationRef;
  resourceId: string;
  displayName: string;
  amount: string;
  capacity: string;
  revision: number;
  lastSettledTick: number;
}

export interface WorldAgentScheduleView {
  scheduleId: string;
  dueTick: number;
  createdRevision: number;
  summary: string;
  rationale: string;
  evidenceRefKeys: string[];
}

export interface WorldAgentLedgerView {
  resourceId: string;
  account: WorldResourceLedgerAccountRef['account'];
  amount: string;
}

export interface WorldAgentViewV1 {
  version: 1;
  actor: WorldActorRef;
  actorKey: string;
  world: {
    worldId: string;
    revision: number;
    tick: number;
    ticksPerWorldDay: number;
    season: 'spring' | 'summer' | 'autumn' | 'winter';
  };
  identity: {
    displayName: string;
    actorKind: 'faction' | 'npc' | 'aggregate';
    npcRole: 'core' | 'simulated' | null;
    homeLocation: WorldLocationRef;
  };
  doctrine: WorldAgentDoctrineView;
  knownEvidence: WorldAgentEvidenceView[];
  visibleLocations: WorldAgentVisibleLocation[];
  visibleStocks: WorldAgentVisibleStock[];
  ownNpcState: {
    status: WorldNpcStateV1['status'];
    location: WorldLocationRef;
  } | null;
  ownPopulation: {
    cohortId: string;
    resourceId: string;
    size: string;
    capacity: string;
    revision: number;
  } | null;
  ownSchedules: WorldAgentScheduleView[];
  ownDoctrineHead: {
    revisionId: string;
    doctrineRef: string;
    summary: string;
    evidenceRefKeys: string[];
  } | null;
  ownLedger: WorldAgentLedgerView[];
  publicActors: Array<{ actor: WorldActorRef; displayName: string }>;
  resources: Array<{ resourceId: string; displayName: string; unit: string }>;
  limits: {
    maxScheduleDueTickOffset: number;
    maxEvidenceRefs: number;
    maxProgramOps: number;
  };
}

export interface WorldHeavenViewV1 {
  version: 1;
  world: WorldAgentViewV1['world'];
  proposal: WorldTransitionProposalV1;
  resources: WorldResourceKindV1[];
  locations: Array<{
    key: string;
    location: WorldLocationRef;
    displayName: string;
    role: string;
  }>;
  actors: Array<{ actor: WorldActorRef; displayName: string }>;
  externals: string[];
  items: string[];
  storyProtection: WorldStoryProtectionV1;
  stewardedLocationsByActor: Record<string, WorldLocationRef[]>;
  knownEvidenceByActor: Record<string, WorldKnowledgeRef[]>;
  state: {
    stocks: WorldLocationStockV1[];
    cohorts: WorldPopulationCohortV1[];
    caches: WorldCacheV1[];
    npcStates: WorldNpcStateV1[];
    doctrines: WorldDoctrineRevisionV1[];
    schedules: WorldSimulationScheduleV1[];
    ledger: WorldSimulationLedgerBalanceV1[];
    relationsExcluded: true;
  };
  actorDoctrine: WorldAgentDoctrinePublicView | null;
}

export interface WorldAgentProviderInfo {
  provider: WorldAgentProvider | 'rules';
  label: string;
  degraded: boolean;
  degradedReason?: string;
}

export interface WorldAgentGeneratedPlan {
  plan: WorldAgentPlan;
  provider: WorldAgentProviderInfo;
}

export interface WorldAgentGeneratedDecision {
  decision: WorldHeavenDecision;
  provider: WorldAgentProviderInfo;
}

export interface WorldAgentRunInput {
  subject: WorldAgentSubjectId;
  mode: WorldAgentMode;
  fakeDecision?: WorldAgentFakeDecision;
}

export interface WorldAgentAdjudicateInput {
  proposalId: string;
  mode: WorldAgentMode;
  fakeDecision?: WorldAgentFakeDecision;
}

export interface WorldAgentAdjudicatePendingInput {
  mode: WorldAgentMode;
  limit: number;
}

export interface WorldAgentSubmissionResult {
  created: boolean;
  worldRevision: number;
  proposal: WorldTransitionProposalV1;
}

export interface WorldAgentVerdictResult {
  created: boolean;
  verdict: WorldTransitionVerdictRecordV1;
}

export interface WorldAgentRunResult {
  proposal: WorldTransitionProposalV1;
  submission: WorldAgentSubmissionResult;
  verdict: WorldTransitionVerdictRecordV1;
  verdictCreated: boolean;
  proposalProvider: WorldAgentProviderInfo;
  verdictProvider: WorldAgentProviderInfo;
}

export interface WorldAgentAdjudicateResult {
  verdict: WorldTransitionVerdictRecordV1;
  created: boolean;
  provider: WorldAgentProviderInfo;
}

export interface WorldAgentPendingResult {
  claimed: number;
  results: Array<
    | {
        proposalId: string;
        status: 'adjudicated';
        verdict: WorldTransitionVerdictRecordV1;
        created: boolean;
        provider: WorldAgentProviderInfo;
      }
    | {
        proposalId: string;
        status: 'failed';
        error: string;
      }
  >;
}

