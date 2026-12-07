import type {
  WorldTransitionApplicationReceiptV1,
  WorldTransitionVerdictRecordV1,
} from '@daoyou/contracts/world-simulation';
import {
  worldActorKey,
  worldStockKey,
  type WorldMutationProgramV1,
  type WorldProgramHash,
} from '@daoyou/game-domain/world-simulation';
import {
  applyWorldSimulationTransition,
  buildWorldSimulationStateIndex,
  createWorldSimulationRejection,
  type WorldSimulationPlanV1,
  type WorldSimulationStateDeltasV1,
  type WorldSimulationStateV1,
} from '@daoyou/game-rules/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import type { DbClient, DbTransaction } from '@server/lib/drizzle/db.js';
import { publishTransactionalMessage } from '@server/lib/mq/transactionalMessagePublisher.js';
import {
  insertDoctrineRevisionIfAbsent,
  updateNpcStateCas,
  upsertNpcPlayerRelationCas,
} from '@server/lib/repositories/world-simulation/actorRepository.js';
import { applyCacheDelta } from '@server/lib/repositories/world-simulation/cacheRepository.js';
import {
  WorldSimulationConflictError,
  WorldSimulationIntegrityError,
  WorldSimulationNotFoundError,
} from '@server/lib/repositories/world-simulation/errors.js';
import { updatePopulationCohortCas } from '@server/lib/repositories/world-simulation/populationRepository.js';
import {
  getProposal,
  getVerdictForProposal,
  type WorldProposalV1,
} from '@server/lib/repositories/world-simulation/proposalRepository.js';
import { insertScheduleFromApplication } from '@server/lib/repositories/world-simulation/scheduleRepository.js';
import { updateLocationStockCas } from '@server/lib/repositories/world-simulation/stockRepository.js';
import {
  getApplicationReceipt,
  recordWorldStaleReceipt,
  recordWorldTransitionReceipt,
  type WorldReceiptLedgerMovement,
} from '@server/lib/repositories/world-simulation/transitionReceiptRepository.js';
import {
  advanceWorldRevision,
  lockWorldState,
} from '@server/lib/repositories/world-simulation/worldStateRepository.js';
import { randomUUID } from 'node:crypto';
import { assembleWorldSimulationState } from './catalogState.js';
import { WorldSimulationExecutionError } from './errors.js';
import {
  evaluateGrowthSettlement,
  loadGrowthSettlementTicks,
} from './growth.js';
import { appendAppliedFactOutbox } from './outbox.js';
import {
  checkWorldMutationProgramHash,
  sameWorldMutationProgram,
  sha256ProgramHasher,
} from './programHash.js';
import {
  extractSqlState,
  isRetryableTransactionError,
  isUniqueViolationError,
} from './sqlstate.js';

const MAX_TRANSACTION_ATTEMPTS = 3;

type AppliedReceipt = Extract<
  WorldTransitionApplicationReceiptV1,
  { status: 'applied' }
>;
type StaleReceipt = Extract<
  WorldTransitionApplicationReceiptV1,
  { status: 'stale' }
>;

export type WorldApplicationOutcome =
  | {
      status: 'applied';
      receipt: AppliedReceipt;
      verdict: WorldTransitionVerdictRecordV1;
    }
  | {
      status: 'stale';
      receipt: StaleReceipt;
      verdict: WorldTransitionVerdictRecordV1;
    }
  | { status: 'rejected'; verdict: WorldTransitionVerdictRecordV1 };

type EvaluatedTransition =
  | { executable: false }
  | {
      executable: true;
      program: WorldMutationProgramV1;
      programHash: WorldProgramHash;
    };

function evaluateVerdict(
  proposal: WorldProposalV1,
  record: WorldTransitionVerdictRecordV1,
): EvaluatedTransition {
  const verdict = record.verdict;
  if (
    verdict.proposalId !== proposal.proposalId ||
    verdict.worldId !== proposal.worldId ||
    verdict.originalProgramHash !== proposal.originalProgramHash
  ) {
    throw new WorldSimulationIntegrityError(
      'verdict',
      verdict.verdictId,
      'the verdict does not bind the stored proposal',
    );
  }
  const original = checkWorldMutationProgramHash({
    program: proposal.originalProgram,
    expectedHash: proposal.originalProgramHash,
  });
  if (!original.ok) {
    throw new WorldSimulationIntegrityError(
      'proposal',
      proposal.proposalId,
      original.rejection.message,
    );
  }
  if (verdict.decision === 'rejected') return { executable: false };
  if (!verdict.adjudicatedProgram || !verdict.adjudicatedProgramHash) {
    throw new WorldSimulationIntegrityError(
      'verdict',
      verdict.verdictId,
      'an executable verdict has no adjudicated program',
    );
  }
  const adjudicated = checkWorldMutationProgramHash({
    program: verdict.adjudicatedProgram,
    expectedHash: verdict.adjudicatedProgramHash,
  });
  if (!adjudicated.ok) {
    throw new WorldSimulationIntegrityError(
      'verdict',
      verdict.verdictId,
      adjudicated.rejection.message,
    );
  }
  if (verdict.decision === 'approved') {
    if (
      !sameWorldMutationProgram(
        proposal.originalProgram,
        verdict.adjudicatedProgram,
      ) ||
      verdict.adjudicatedProgramHash !== proposal.originalProgramHash
    ) {
      throw new WorldSimulationIntegrityError(
        'verdict',
        verdict.verdictId,
        'an approved verdict must preserve the original program and hash',
      );
    }
  } else if (
    sameWorldMutationProgram(
      proposal.originalProgram,
      verdict.adjudicatedProgram,
    ) ||
    verdict.adjudicatedProgramHash === proposal.originalProgramHash
  ) {
    throw new WorldSimulationIntegrityError(
      'verdict',
      verdict.verdictId,
      'a revised verdict must change the program and hash',
    );
  }
  return {
    executable: true,
    program: verdict.adjudicatedProgram,
    programHash: verdict.adjudicatedProgramHash,
  };
}

function receiptOutcome(
  receipt: WorldTransitionApplicationReceiptV1,
  verdict: WorldTransitionVerdictRecordV1,
): WorldApplicationOutcome {
  return receipt.status === 'applied'
    ? { status: 'applied', receipt, verdict }
    : { status: 'stale', receipt, verdict };
}

function buildLedgerTransfers(
  plan: WorldSimulationPlanV1,
): WorldReceiptLedgerMovement[] {
  const movementFactIndices: number[] = [];
  plan.facts.forEach((fact, factIndex) => {
    if (fact.kind === 'stock.grown' || fact.kind === 'stock.transferred') {
      movementFactIndices.push(factIndex);
    }
  });
  if (movementFactIndices.length !== plan.ledger.length) {
    throw new WorldSimulationIntegrityError(
      'world transition',
      `${plan.worldId}/${plan.fromWorldRevision}`,
      'stock facts and ledger movements do not pair one-to-one',
    );
  }
  return plan.ledger.map((movement, index) => {
    const factIndex = movementFactIndices[index];
    if (factIndex === undefined) {
      throw new WorldSimulationIntegrityError(
        'world transition',
        `${plan.worldId}/${plan.fromWorldRevision}`,
        'a ledger movement is missing its stock fact',
      );
    }
    return {
      factIndex,
      entryId: randomUUID(),
      resourceId: movement.from.resourceId,
      from: movement.from,
      to: movement.to,
      amount: movement.amount,
      reason: movement.reason,
    };
  });
}

function relationKey(relation: {
  npc: { kind: string; id: string };
  player: { id: string };
}): string {
  return `${relation.npc.kind}:${relation.npc.id}#player:${relation.player.id}`;
}

async function persistStateDeltas(
  tx: DbTransaction,
  worldId: string,
  priorState: WorldSimulationStateV1,
  deltas: WorldSimulationStateDeltasV1,
  applicationId: string,
): Promise<void> {
  const priorIndex = buildWorldSimulationStateIndex(priorState);

  for (const stock of deltas.stocks) {
    const prior = priorIndex.stocks.get(worldStockKey(stock.stock));
    if (!prior) {
      throw new WorldSimulationIntegrityError(
        'location stock',
        worldStockKey(stock.stock),
        'a transition delta references an unknown stock',
      );
    }
    await updateLocationStockCas(tx, {
      worldId,
      stock: stock.stock,
      expectedRevision: prior.revision,
      revision: stock.revision,
      amount: stock.amount,
      capacity: stock.capacity,
      lastSettledTick: stock.lastSettledTick,
    });
  }

  for (const cohort of deltas.cohorts) {
    const prior = priorState.cohorts.find(
      (current) => current.cohort.cohortId === cohort.cohort.cohortId,
    );
    if (!prior) {
      throw new WorldSimulationIntegrityError(
        'population cohort',
        cohort.cohort.cohortId,
        'a transition delta references an unknown cohort',
      );
    }
    await updatePopulationCohortCas(tx, {
      worldId,
      cohort: cohort.cohort,
      expectedRevision: prior.revision,
      revision: cohort.revision,
      size: cohort.size,
      capacity: cohort.capacity,
    });
  }

  for (const cache of deltas.caches) {
    const prior = priorIndex.caches.get(cache.cacheId);
    await applyCacheDelta(tx, {
      worldId,
      cache,
      expectedRevision: prior ? prior.revision : null,
      createdWorldRevision: deltas.world.revision,
    });
  }

  for (const npcState of deltas.npcStates) {
    const prior = priorIndex.npcStates.get(worldActorKey(npcState.npc));
    if (!prior) {
      throw new WorldSimulationIntegrityError(
        'npc state',
        worldActorKey(npcState.npc),
        'a transition delta references an unknown NPC state',
      );
    }
    await updateNpcStateCas(tx, {
      worldId,
      npc: npcState.npc,
      expectedRevision: prior.revision,
      revision: npcState.revision,
      status: npcState.status,
      location: npcState.location,
    });
  }

  for (const relation of deltas.relations) {
    const prior = priorState.relations.find(
      (current) => relationKey(current) === relationKey(relation),
    );
    await upsertNpcPlayerRelationCas(tx, {
      worldId,
      npc: relation.npc,
      player: relation.player,
      scores: relation.scores,
      evidenceRefs: relation.evidenceRefs,
      expectedRevision: prior ? prior.revision : 0,
      revision: relation.revision,
    });
  }

  for (const revision of deltas.doctrines) {
    await insertDoctrineRevisionIfAbsent(tx, revision);
  }

  for (const schedule of deltas.schedules) {
    await insertScheduleFromApplication(tx, {
      worldId,
      scheduleId: schedule.scheduleId,
      dueTick: schedule.dueTick,
      actor: schedule.actor,
      intent: schedule.intent,
      sourceApplicationId: applicationId,
      sourceWorldRevision: deltas.world.revision,
    });
  }
}

async function runRetryableTransaction<T>(run: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      if (
        attempt >= MAX_TRANSACTION_ATTEMPTS ||
        !isRetryableTransactionError(error)
      ) {
        throw error;
      }
      console.warn('[world-simulation] retrying transaction after SQLSTATE', {
        sqlState: extractSqlState(error),
        attempt,
        maxAttempts: MAX_TRANSACTION_ATTEMPTS,
      });
      await new Promise((resolve) =>
        setTimeout(
          resolve,
          25 * 2 ** (attempt - 1) + Math.floor(Math.random() * 15),
        ),
      );
    }
  }
  throw lastError;
}

interface TransactionApplyResult {
  outcome: WorldApplicationOutcome;
  outboxMessageId?: string;
}

@Injectable()
export class WorldSimulationExecutorService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: DbClient) {}

  private async applyInTransaction(
    tx: DbTransaction,
    proposalId: string,
  ): Promise<TransactionApplyResult> {
    const proposal = await getProposal(tx, proposalId);
    if (!proposal) {
      throw new WorldSimulationNotFoundError('proposal', proposalId);
    }
    const record = await getVerdictForProposal(tx, proposalId);
    if (!record) {
      throw new WorldSimulationNotFoundError('verdict', proposalId);
    }

    // The world row lock is the ordering authority. Read the application
    // receipt only after acquiring it so a concurrent commit is observed.
    const world = await lockWorldState(tx, proposal.worldId);
    const replay = await getApplicationReceipt(
      tx,
      proposal.worldId,
      proposalId,
    );
    if (replay) {
      return { outcome: receiptOutcome(replay, record) };
    }

    const evaluated = evaluateVerdict(proposal, record);
    if (!evaluated.executable) {
      return { outcome: { status: 'rejected', verdict: record } };
    }
    if (world.revision !== proposal.baseWorldRevision) {
      const stale = await recordWorldStaleReceipt(tx, {
        worldId: proposal.worldId,
        proposalId,
        verdictId: record.verdict.verdictId,
        reason: `World revision ${world.revision} advanced beyond proposal base ${proposal.baseWorldRevision}.`,
      });
      if (stale.receipt.status !== 'stale') {
        throw new WorldSimulationIntegrityError(
          'application receipt',
          proposalId,
          'a stale observation produced a non-stale receipt',
        );
      }
      return {
        outcome: { status: 'stale', receipt: stale.receipt, verdict: record },
      };
    }
    if (world.tick < proposal.tick) {
      throw new WorldSimulationConflictError(
        'proposal',
        proposalId,
        'the world clock is behind the proposal tick',
      );
    }

    const { state, catalog } = await assembleWorldSimulationState(tx);
    if (state.world.revision !== world.revision) {
      throw new WorldSimulationConflictError(
        'world',
        proposal.worldId,
        'state assembly observed an unexpected world revision',
      );
    }
    const settledGrowthTicksByStock = await loadGrowthSettlementTicks(tx, {
      worldId: proposal.worldId,
      tick: world.tick,
      state,
      program: evaluated.program,
    });
    const growth = evaluateGrowthSettlement({
      program: evaluated.program,
      state,
      catalog,
      tick: world.tick,
      settledGrowthTicksByStock,
    });
    if (!growth.ok) {
      throw new WorldSimulationExecutionError(
        createWorldSimulationRejection('apply', growth.code, growth.message, {
          ...(growth.opIndex === undefined ? {} : { opIndex: growth.opIndex }),
          ...(growth.op === undefined ? {} : { op: growth.op }),
        }),
      );
    }
    const plan = applyWorldSimulationTransition({
      worldId: proposal.worldId,
      actor: proposal.actor,
      program: evaluated.program,
      programHash: evaluated.programHash,
      hasher: sha256ProgramHasher,
      expectedWorldRevision: world.revision,
      tick: world.tick,
      state,
      catalog,
      randomness: {
        nextUint32: () => {
          throw new Error('World simulation V1 must not draw randomness');
        },
      },
    });
    if (!plan.ok) {
      throw new WorldSimulationExecutionError(plan);
    }

    const advanced = await advanceWorldRevision(tx, {
      worldId: proposal.worldId,
      expectedRevision: world.revision,
      nextTick: world.tick,
    });
    if (!advanced) {
      throw new WorldSimulationConflictError(
        'world',
        proposal.worldId,
        'the world revision changed while it was locked',
      );
    }

    const receiptResult = await recordWorldTransitionReceipt(tx, {
      proposalId,
      verdictId: record.verdict.verdictId,
      worldId: proposal.worldId,
      originalProgramHash: proposal.originalProgramHash,
      adjudicatedProgramHash: evaluated.programHash,
      fromWorldRevision: plan.fromWorldRevision,
      toWorldRevision: plan.toWorldRevision,
      tick: plan.tick,
      facts: plan.facts,
      ledgerTransfers: buildLedgerTransfers(plan),
    });
    if (!receiptResult.created || receiptResult.receipt.status !== 'applied') {
      throw new WorldSimulationConflictError(
        'application receipt',
        proposalId,
        'the proposal already has an application receipt',
      );
    }
    const receipt = receiptResult.receipt;
    await persistStateDeltas(
      tx,
      proposal.worldId,
      state,
      plan.stateDeltas,
      receipt.receiptId,
    );
    const outbox = await appendAppliedFactOutbox(tx, {
      worldId: proposal.worldId,
      proposalId,
      verdictId: record.verdict.verdictId,
      originalProgramHash: proposal.originalProgramHash,
      adjudicatedProgramHash: evaluated.programHash,
      fromWorldRevision: plan.fromWorldRevision,
      toWorldRevision: plan.toWorldRevision,
      tick: plan.tick,
      occurredAt: receipt.appliedAt,
      facts: plan.facts,
      ledgerCount: plan.ledger.length,
    });
    return {
      outcome: { status: 'applied', receipt, verdict: record },
      outboxMessageId: outbox.id,
    };
  }

  async apply(input: {
    proposalId: string;
    verdictId?: string;
  }): Promise<WorldApplicationOutcome> {
    const proposal = await getProposal(this.db, input.proposalId);
    if (!proposal) {
      throw new WorldSimulationNotFoundError('proposal', input.proposalId);
    }
    const record = await getVerdictForProposal(this.db, input.proposalId);
    if (!record) {
      throw new WorldSimulationNotFoundError('verdict', input.proposalId);
    }
    if (
      input.verdictId !== undefined &&
      input.verdictId !== record.verdict.verdictId
    ) {
      throw new WorldSimulationConflictError(
        'verdict',
        input.verdictId,
        'the supplied verdict does not belong to the proposal',
      );
    }
    const evaluated = evaluateVerdict(proposal, record);
    if (!evaluated.executable) {
      return { status: 'rejected', verdict: record };
    }
    const replay = await getApplicationReceipt(
      this.db,
      proposal.worldId,
      input.proposalId,
    );
    if (replay) return receiptOutcome(replay, record);

    const committed = await (async () => {
      try {
        return await runRetryableTransaction(() =>
          this.db.transaction((tx) =>
            this.applyInTransaction(tx, input.proposalId),
          ),
        );
      } catch (error) {
        if (isUniqueViolationError(error)) {
          throw new WorldSimulationConflictError(
            'world transition',
            input.proposalId,
            'a unique world transition record already exists',
          );
        }
        throw error;
      }
    })();
    if (committed.outboxMessageId) {
      await publishTransactionalMessage(committed.outboxMessageId).catch(
        (error) => {
          console.error(
            '[world-simulation] applied-fact publication failed; outbox relay will retry',
            { proposalId: input.proposalId, error },
          );
        },
      );
    }
    return committed.outcome;
  }
}
