import {
  WorldFactV1Schema,
  WorldTransitionAppliedV1Schema,
  canonicalizeWorldSimulationJson,
  sameWorldResourceLedgerAccount,
  type WorldFactV1,
  type WorldLedgerRef,
  type WorldResourceLedgerAccountRef,
  type WorldTransitionAppliedV1,
} from '@daoyou/game-domain/world-simulation';
import type { DbExecutor, DbTransaction } from '@server/lib/drizzle/db.js';
import {
  worldSimulationApplications,
  worldSimulationAppliedFacts,
  worldSimulationVerdicts,
} from '@server/lib/drizzle/schema.js';
import { randomUUID } from 'crypto';
import { and, asc, eq, gte } from 'drizzle-orm';
import {
  worldRevisionFromDb,
  worldRevisionToDb,
  worldTickFromDb,
  worldTickToDb,
} from './codec.js';
import {
  WorldSimulationConflictError,
  WorldSimulationNotFoundError,
  isWorldSimulationUniqueViolation,
} from './errors.js';
import {
  insertLedgerEntry,
  type WorldLedgerMovement,
  type WorldStockTransferReason,
} from './ledgerRepository.js';
import { getProposal } from './proposalRepository.js';
import { getWorldState } from './worldStateRepository.js';

export interface WorldReceiptLedgerMovement {
  factIndex: number;
  entryId: string;
  resourceId: string;
  from: WorldResourceLedgerAccountRef;
  to: WorldResourceLedgerAccountRef;
  amount: string;
  reason: WorldStockTransferReason;
}

export interface WorldTransitionReceiptInput {
  proposalId: string;
  verdictId: string;
  worldId: string;
  originalProgramHash: string;
  adjudicatedProgramHash: string;
  fromWorldRevision: number;
  toWorldRevision: number;
  tick: number;
  facts: WorldFactV1[];
  ledgerTransfers: WorldReceiptLedgerMovement[];
}

export interface WorldAppliedFactRow {
  factId: string;
  applicationId: string;
  factIndex: number;
  kind: WorldFactV1['kind'];
  fact: WorldFactV1;
  worldRevision: number;
  tick: number;
}

type ApplicationRow = typeof worldSimulationApplications.$inferSelect;
type AppliedFactRow = typeof worldSimulationAppliedFacts.$inferSelect;

function toAppliedTransition(row: ApplicationRow): WorldTransitionAppliedV1 {
  return WorldTransitionAppliedV1Schema.parse({
    version: row.modelVersion,
    kind: 'world.transition.applied',
    proposalId: row.proposalId,
    verdictId: row.verdictId,
    worldId: row.worldId,
    originalProgramHash: row.originalProgramHash,
    adjudicatedProgramHash: row.adjudicatedProgramHash,
    fromWorldRevision: worldRevisionFromDb(row.fromWorldRevision),
    toWorldRevision: worldRevisionFromDb(row.toWorldRevision),
    tick: worldTickFromDb(row.tick),
    facts: row.facts,
    ledgerRefs: row.ledgerRefs,
  });
}

function toAppliedFact(row: AppliedFactRow): WorldAppliedFactRow {
  return {
    factId: row.factId,
    applicationId: row.applicationId,
    factIndex: row.factIndex,
    kind: row.fact.kind,
    fact: WorldFactV1Schema.parse(row.fact),
    worldRevision: worldRevisionFromDb(row.worldRevision),
    tick: worldTickFromDb(row.tick),
  };
}

function assertReceiptFacts(input: WorldTransitionReceiptInput) {
  if (input.facts.length > 256) {
    throw new Error('Applied transitions cannot exceed 256 facts');
  }
  const movementFactIndices = new Set<number>();
  const movementEntryIds = new Set<string>();
  for (const movement of input.ledgerTransfers) {
    if (
      !Number.isInteger(movement.factIndex) ||
      movement.factIndex < 0 ||
      movement.factIndex >= input.facts.length
    ) {
      throw new Error('Ledger movement factIndex does not reference a fact');
    }
    if (movementFactIndices.has(movement.factIndex)) {
      throw new Error('A fact can only produce one ledger transfer');
    }
    movementFactIndices.add(movement.factIndex);
    if (movementEntryIds.has(movement.entryId)) {
      throw new Error('Ledger movement entry ids must be unique');
    }
    movementEntryIds.add(movement.entryId);
  }
  input.facts.forEach((fact, factIndex) => {
    if (fact.kind !== 'stock.transferred') return;
    const movement = input.ledgerTransfers.find(
      (candidate) => candidate.factIndex === factIndex,
    );
    if (
      !movement ||
      movement.resourceId !== fact.from.resourceId ||
      !sameWorldResourceLedgerAccount(movement.from, fact.from) ||
      !sameWorldResourceLedgerAccount(movement.to, fact.to) ||
      movement.amount !== fact.amount ||
      movement.reason !== fact.reason
    ) {
      throw new Error(
        'Every stock transfer fact requires a matching ledger transfer',
      );
    }
  });
}

/**
 * Record the durable receipt, compact facts and ledger movements for an
 * applied transition. The caller must already hold the world row lock and have
 * advanced the world to `toWorldRevision` in this transaction.
 */
export async function recordWorldTransitionReceipt(
  tx: DbTransaction,
  input: WorldTransitionReceiptInput,
): Promise<{
  created: boolean;
  applicationId: string;
  applied: WorldTransitionAppliedV1;
}> {
  assertReceiptFacts(input);
  const facts = input.facts.map((fact) => WorldFactV1Schema.parse(fact));
  const preparedMovements = input.ledgerTransfers;
  const ledgerRefs: WorldLedgerRef[] = preparedMovements.map((movement) => ({
    entryId: movement.entryId,
  }));
  const applied = WorldTransitionAppliedV1Schema.parse({
    version: 1,
    kind: 'world.transition.applied',
    proposalId: input.proposalId,
    verdictId: input.verdictId,
    worldId: input.worldId,
    originalProgramHash: input.originalProgramHash,
    adjudicatedProgramHash: input.adjudicatedProgramHash,
    fromWorldRevision: input.fromWorldRevision,
    toWorldRevision: input.toWorldRevision,
    tick: input.tick,
    facts,
    ledgerRefs,
  });

  const [replayRow] = await tx
    .select()
    .from(worldSimulationApplications)
    .where(
      and(
        eq(worldSimulationApplications.worldId, input.worldId),
        eq(worldSimulationApplications.proposalId, input.proposalId),
      ),
    )
    .limit(1);
  if (replayRow) {
    const existing = toAppliedTransition(replayRow);
    if (
      canonicalizeWorldSimulationJson(existing) !==
      canonicalizeWorldSimulationJson(applied)
    ) {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'stored receipt differs from the requested transition',
      );
    }
    return {
      created: false,
      applicationId: replayRow.applicationId,
      applied: existing,
    };
  }

  const [verdict] = await tx
    .select()
    .from(worldSimulationVerdicts)
    .where(eq(worldSimulationVerdicts.verdictId, input.verdictId))
    .limit(1);
  if (!verdict) {
    throw new WorldSimulationNotFoundError('verdict', input.verdictId);
  }
  if (
    verdict.proposalId !== input.proposalId ||
    verdict.worldId !== input.worldId ||
    verdict.decision === 'rejected' ||
    verdict.originalProgramHash !== input.originalProgramHash ||
    verdict.adjudicatedProgramHash !== input.adjudicatedProgramHash
  ) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'verdict identity does not match the applied transition',
    );
  }
  const proposal = await getProposal(tx, input.proposalId);
  if (!proposal) {
    throw new WorldSimulationNotFoundError('proposal', input.proposalId);
  }
  if (
    proposal.worldId !== input.worldId ||
    proposal.originalProgramHash !== input.originalProgramHash
  ) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'proposal identity does not match the applied transition',
    );
  }
  if (input.fromWorldRevision !== proposal.baseWorldRevision) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'receipt must start at the proposal base world revision',
    );
  }
  if (input.tick < proposal.tick) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'receipt tick precedes the proposal tick',
    );
  }
  const world = await getWorldState(tx, input.worldId);
  if (!world) {
    throw new WorldSimulationNotFoundError('world', input.worldId);
  }
  if (world.revision !== input.toWorldRevision) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'world revision has not advanced to the receipt revision',
    );
  }
  if (input.tick > world.tick) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'receipt tick is ahead of the current world tick',
    );
  }

  const applicationId = randomUUID();
  let created = false;
  try {
    const [inserted] = await tx
      .insert(worldSimulationApplications)
      .values({
        applicationId,
        worldId: input.worldId,
        proposalId: input.proposalId,
        verdictId: input.verdictId,
        originalProgramHash: input.originalProgramHash,
        adjudicatedProgramHash: input.adjudicatedProgramHash,
        fromWorldRevision: worldRevisionToDb(input.fromWorldRevision),
        toWorldRevision: worldRevisionToDb(input.toWorldRevision),
        tick: worldTickToDb(input.tick),
        facts,
        ledgerRefs,
        modelVersion: applied.version,
      })
      .onConflictDoNothing()
      .returning();
    created = Boolean(inserted);
  } catch (error) {
    if (!isWorldSimulationUniqueViolation(error)) throw error;
  }

  if (!created) {
    const [existingRow] = await tx
      .select()
      .from(worldSimulationApplications)
      .where(
        and(
          eq(worldSimulationApplications.worldId, input.worldId),
          eq(worldSimulationApplications.proposalId, input.proposalId),
        ),
      )
      .limit(1);
    if (!existingRow) {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'a different transition already owns this world revision',
      );
    }
    const existing = toAppliedTransition(existingRow);
    if (
      canonicalizeWorldSimulationJson(existing) !==
      canonicalizeWorldSimulationJson(applied)
    ) {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'stored receipt differs from the requested transition',
      );
    }
    return {
      created: false,
      applicationId: existingRow.applicationId,
      applied: existing,
    };
  }

  if (facts.length > 0) {
    await tx
      .insert(worldSimulationAppliedFacts)
      .values(
        facts.map((fact, factIndex) => ({
          worldId: input.worldId,
          applicationId,
          factIndex,
          kind: fact.kind,
          fact,
          worldRevision: worldRevisionToDb(input.toWorldRevision),
          tick: worldTickToDb(input.tick),
        })),
      )
      .onConflictDoNothing({
        target: [
          worldSimulationAppliedFacts.applicationId,
          worldSimulationAppliedFacts.factIndex,
        ],
      });
  }

  for (const movement of preparedMovements) {
    const entry: WorldLedgerMovement = {
      entryId: movement.entryId,
      worldId: input.worldId,
      applicationId,
      factIndex: movement.factIndex,
      worldRevision: input.toWorldRevision,
      resourceId: movement.resourceId,
      from: movement.from,
      to: movement.to,
      amount: movement.amount,
      reason: movement.reason,
    };
    await insertLedgerEntry(tx, entry);
  }

  return { created: true, applicationId, applied };
}

export async function getAppliedTransition(
  executor: DbExecutor,
  worldId: string,
  proposalId: string,
): Promise<WorldTransitionAppliedV1 | null> {
  const [row] = await executor
    .select()
    .from(worldSimulationApplications)
    .where(
      and(
        eq(worldSimulationApplications.worldId, worldId),
        eq(worldSimulationApplications.proposalId, proposalId),
      ),
    )
    .limit(1);
  return row ? toAppliedTransition(row) : null;
}

export async function listAppliedFacts(
  executor: DbExecutor,
  worldId: string,
  filter: { fromWorldRevision?: number; limit?: number } = {},
): Promise<WorldAppliedFactRow[]> {
  const limit = Math.min(Math.max(filter.limit ?? 100, 1), 1000);
  const rows = await executor
    .select()
    .from(worldSimulationAppliedFacts)
    .where(
      and(
        eq(worldSimulationAppliedFacts.worldId, worldId),
        filter.fromWorldRevision === undefined
          ? undefined
          : gte(
              worldSimulationAppliedFacts.worldRevision,
              worldRevisionToDb(filter.fromWorldRevision),
            ),
      ),
    )
    .orderBy(
      asc(worldSimulationAppliedFacts.worldRevision),
      asc(worldSimulationAppliedFacts.factIndex),
    )
    .limit(limit);
  return rows.map(toAppliedFact);
}
