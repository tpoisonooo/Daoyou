import {
  WorldDoctrineRevisionDraftSchema,
  WorldIdempotencyKeySchema,
  WorldMutationProgramV1Schema,
  WorldStableIdSchema,
  WorldTransitionIntentSchema,
  WorldTransitionProposalV1Schema,
  type WorldKnowledgeRef,
  type WorldMutationProgramV1,
  type WorldTransitionProposalV1,
} from '@daoyou/game-domain/world-simulation';
import { stableCompactStringify } from '@server/utils/llmPayload.js';
import { createHash } from 'node:crypto';
import { hashWorldMutationProgram } from '../application/programHash.js';
import { parseWorldEvidenceKey } from './actorView.js';
import { WorldSimulationAgentOutputError } from './errors.js';
import type {
  WorldAgentPlan,
  WorldAgentProvider,
  WorldAgentViewV1,
} from './types.js';

const WORLD_AGENT_EPOCH_MS = Date.UTC(2026, 0, 1);
const WORLD_AGENT_UUID_NAMESPACE = Buffer.from(
  '6ba7b8109dad11d180b400c04fd430c8',
  'hex',
);

function planFingerprint(plan: WorldAgentPlan): string {
  return createHash('sha256')
    .update(stableCompactStringify(plan), 'utf8')
    .digest('hex')
    .slice(0, 16);
}

export function deterministicWorldAgentUuid(name: string): string {
  const digest = createHash('sha1')
    .update(WORLD_AGENT_UUID_NAMESPACE)
    .update(name, 'utf8')
    .digest();
  digest[6] = (digest[6]! & 0x0f) | 0x50;
  digest[8] = (digest[8]! & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function simulationCreatedAt(view: WorldAgentViewV1): string {
  return new Date(
    WORLD_AGENT_EPOCH_MS + view.world.tick * 86_400_000,
  ).toISOString();
}

function resolveEvidenceRefs(
  view: WorldAgentViewV1,
  keys: readonly string[],
): WorldKnowledgeRef[] {
  const allowed = new Map(view.knownEvidence.map((entry) => [entry.key, entry]));
  const refs = new Map<string, WorldKnowledgeRef>();
  for (const key of keys) {
    const entry = allowed.get(key);
    if (!entry) {
      throw new WorldSimulationAgentOutputError(
        `The agent cited evidence outside its clipped knowledge: ${key}`,
      );
    }
    const ref = parseWorldEvidenceKey(key);
    if (!ref) {
      throw new WorldSimulationAgentOutputError(
        `The agent produced an invalid evidence reference key: ${key}`,
      );
    }
    refs.set(key, ref);
  }
  return [...refs.values()];
}

function buildScheduleProgram(input: {
  view: WorldAgentViewV1;
  plan: Extract<WorldAgentPlan, { kind: 'schedule.self' }>;
  intent: ReturnType<typeof WorldTransitionIntentSchema.parse>;
  fingerprint: string;
}): WorldMutationProgramV1 {
  const { view, plan, intent, fingerprint } = input;
  const location = view.visibleLocations.find(
    (candidate) => candidate.key === plan.locationKey,
  );
  if (!location) {
    throw new WorldSimulationAgentOutputError(
      `The agent scheduled action at an unknown or invisible location: ${plan.locationKey}`,
    );
  }
  const dueTick = view.world.tick + plan.dueTickOffset;
  const scheduleId = WorldStableIdSchema.parse(
    `schedule.agent.${view.actor.kind}.${view.actor.id}.schedule.r${view.world.revision}.t${view.world.tick}.${fingerprint}`,
  );
  return WorldMutationProgramV1Schema.parse({
    version: 1,
    kind: 'world.mutation.program',
    ops: [
      {
        op: 'assert.worldRevision',
        expectedRevision: view.world.revision,
      },
      {
        op: 'schedule.create',
        scheduleId,
        dueTick,
        actor: view.actor,
        intent: WorldTransitionIntentSchema.parse({
          ...intent,
          summary: plan.summary,
          rationale: plan.rationale,
          knowledgeRefs: intent.knowledgeRefs,
        }),
      },
    ],
  });
}

function buildDoctrineProgram(input: {
  view: WorldAgentViewV1;
  plan: Extract<WorldAgentPlan, { kind: 'doctrine.revise' }>;
  evidenceRefs: WorldKnowledgeRef[];
  fingerprint: string;
}): WorldMutationProgramV1 {
  const { view, plan, evidenceRefs, fingerprint } = input;
  if (view.actor.kind !== 'npc') {
    throw new WorldSimulationAgentOutputError(
      'Only NPC actors may revise their own doctrine',
    );
  }
  const revisionId = WorldStableIdSchema.parse(
    `doctrine.rev.${view.actor.id}.r${view.world.revision}.t${view.world.tick}.${fingerprint}`,
  );
  const revision = WorldDoctrineRevisionDraftSchema.parse({
    revisionId,
    ...(view.ownDoctrineHead
      ? { basedOnRevisionId: view.ownDoctrineHead.revisionId }
      : {}),
    doctrineRef: view.doctrine.doctrineRef,
    evidenceRefs,
    summary: plan.summary,
  });
  return WorldMutationProgramV1Schema.parse({
    version: 1,
    kind: 'world.mutation.program',
    ops: [
      {
        op: 'assert.worldRevision',
        expectedRevision: view.world.revision,
      },
      {
        op: 'doctrine.revise',
        npc: { kind: 'npc', id: view.actor.id },
        revision,
      },
    ],
  });
}

export function buildWorldAgentProposal(
  view: WorldAgentViewV1,
  plan: WorldAgentPlan,
  provider: WorldAgentProvider,
): WorldTransitionProposalV1 {
  const evidenceRefs = resolveEvidenceRefs(view, plan.evidenceRefKeys);
  const actionTag = plan.kind === 'schedule.self' ? 'schedule' : 'doctrine';
  const fingerprint = planFingerprint(plan);
  const idempotencyKey = WorldIdempotencyKeySchema.parse(
    `agent.${provider}.${view.actorKey}.${actionTag}.r${view.world.revision}.t${view.world.tick}.${fingerprint}`,
  );
  const intent = WorldTransitionIntentSchema.parse({
    summary: plan.summary.slice(0, 500),
    rationale: plan.rationale,
    knowledgeRefs: evidenceRefs,
  });
  const originalProgram =
    plan.kind === 'schedule.self'
      ? buildScheduleProgram({ view, plan, intent, fingerprint })
      : buildDoctrineProgram({
          view,
          plan,
          evidenceRefs,
          fingerprint,
        });
  return WorldTransitionProposalV1Schema.parse({
    version: 1,
    kind: 'world.transition.proposed',
    proposalId: deterministicWorldAgentUuid(idempotencyKey),
    worldId: view.world.worldId,
    tick: view.world.tick,
    baseWorldRevision: view.world.revision,
    actor: view.actor,
    intent,
    originalProgram,
    originalProgramHash: hashWorldMutationProgram(originalProgram),
    idempotencyKey,
    createdAt: simulationCreatedAt(view),
  });
}
