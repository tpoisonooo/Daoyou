import {
  WORLD_SIMULATION_APPLIED_FACT_SUBJECT,
  WORLD_SIMULATION_CONTRACT_VERSION,
  WORLD_SIMULATION_MAX_COMPACT_FACT_REFS,
  WorldAppliedFactRefV1Schema,
  parseWorldAppliedFactPublished,
  type WorldAppliedFactRefV1,
} from '@daoyou/contracts/world-simulation';
import {
  worldActorKey,
  worldResourceLedgerAccountKey,
  worldStockKey,
  type WorldFactV1,
  type WorldProgramHash,
  type WorldRevision,
  type WorldTick,
  type WorldWorldId,
} from '@daoyou/game-domain/world-simulation';
import type { DbTransaction } from '@server/lib/drizzle/db.js';
import { createTransactionalMessage } from '@server/lib/repositories/transactionalMessageRepository.js';
import { randomUUID } from 'node:crypto';

export interface WorldAppliedFactOutboxInput {
  worldId: WorldWorldId;
  proposalId: string;
  verdictId: string;
  originalProgramHash: WorldProgramHash;
  adjudicatedProgramHash: WorldProgramHash;
  fromWorldRevision: WorldRevision;
  toWorldRevision: WorldRevision;
  tick: WorldTick;
  occurredAt: string;
  facts: WorldFactV1[];
  ledgerCount: number;
}

/** Stable projection keys, never authoritative fact bodies. */
export function compactWorldFactRef(fact: WorldFactV1): WorldAppliedFactRefV1 {
  let ref: string;
  switch (fact.kind) {
    case 'stock.grown':
    case 'stock.settled':
      ref = worldStockKey(fact.stock);
      break;
    case 'stock.transferred':
      ref = `${worldResourceLedgerAccountKey(fact.from)}>${worldResourceLedgerAccountKey(fact.to)}`;
      break;
    case 'population.transitioned':
      ref = fact.cohort.cohortId;
      break;
    case 'cache.created':
    case 'cache.claimed':
    case 'cache.decayed':
      ref = fact.cacheId;
      break;
    case 'npc.moved':
    case 'npc.terminated':
      ref = worldActorKey(fact.npc);
      break;
    case 'relation.updated':
      ref = `${worldActorKey(fact.npc)}>${fact.player.id}`;
      break;
    case 'doctrine.revised':
      ref = fact.revisionId;
      break;
    case 'schedule.created':
      ref = fact.scheduleId;
      break;
    case 'activity.observed':
      ref = fact.activityId;
      break;
  }
  return WorldAppliedFactRefV1Schema.parse({ kind: fact.kind, ref });
}

export async function appendAppliedFactOutbox(
  tx: DbTransaction,
  input: WorldAppliedFactOutboxInput,
): Promise<{ id: string }> {
  const factRefs = input.facts
    .slice(0, WORLD_SIMULATION_MAX_COMPACT_FACT_REFS)
    .map(compactWorldFactRef);
  const eventId = randomUUID();
  const payload = parseWorldAppliedFactPublished({
    version: WORLD_SIMULATION_CONTRACT_VERSION,
    kind: 'world.transition.applied-fact.published',
    eventId,
    subject: WORLD_SIMULATION_APPLIED_FACT_SUBJECT,
    worldId: input.worldId,
    proposalId: input.proposalId,
    verdictId: input.verdictId,
    originalProgramHash: input.originalProgramHash,
    adjudicatedProgramHash: input.adjudicatedProgramHash,
    fromWorldRevision: input.fromWorldRevision,
    toWorldRevision: input.toWorldRevision,
    tick: input.tick,
    occurredAt: input.occurredAt,
    factCount: input.facts.length,
    ledgerCount: input.ledgerCount,
    refsTruncated: input.facts.length > WORLD_SIMULATION_MAX_COMPACT_FACT_REFS,
    factRefs,
  });
  return createTransactionalMessage(
    {
      id: eventId,
      messageKey: payload.kind,
      destination: payload.subject,
      payload,
      deduplicationKey: `world.applied-fact:${input.worldId}:${input.proposalId}`,
    },
    tx,
  );
}
