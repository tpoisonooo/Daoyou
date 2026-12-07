import {
  WORLD_SIMULATION_CONTRACT_VERSION,
  WorldTransitionApplicationReceiptV1Schema,
  type WorldTransitionApplicationReceiptV1,
} from '@daoyou/contracts/world-simulation';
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
  type WorldLedgerReason,
} from './ledgerRepository.js';
import { getProposal, getVerdictForProposal } from './proposalRepository.js';
import { getWorldState } from './worldStateRepository.js';

export interface WorldReceiptLedgerMovement {
  factIndex: number;
  entryId: string;
  resourceId: string;
  from: WorldResourceLedgerAccountRef;
  to: WorldResourceLedgerAccountRef;
  amount: string;
  reason: WorldLedgerReason;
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

export interface WorldStaleReceiptInput {
  worldId: string;
  proposalId: string;
  verdictId: string;
  reason: string;
}

export interface WorldReceiptResult {
  created: boolean;
  receipt: WorldTransitionApplicationReceiptV1;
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
  if (
    row.status !== 'applied' ||
    row.fromWorldRevision === null ||
    row.toWorldRevision === null ||
    row.tick === null ||
    row.facts === null ||
    row.ledgerRefs === null
  ) {
    throw new Error('Stored application row is not an applied receipt');
  }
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

function toReceipt(row: ApplicationRow): WorldTransitionApplicationReceiptV1 {
  if (row.status === 'applied') {
    if (row.appliedAt === null) {
      throw new Error('Stored applied receipt has no appliedAt');
    }
    return WorldTransitionApplicationReceiptV1Schema.parse({
      version: WORLD_SIMULATION_CONTRACT_VERSION,
      kind: 'world.transition.application.receipt',
      status: 'applied',
      receiptId: row.applicationId,
      appliedAt: row.appliedAt.toISOString(),
      applied: toAppliedTransition(row),
    });
  }
  if (
    row.observedAt === null ||
    row.expectedWorldRevision === null ||
    row.actualWorldRevision === null ||
    row.reason === null
  ) {
    throw new Error('Stored stale receipt is missing observation fields');
  }
  return WorldTransitionApplicationReceiptV1Schema.parse({
    version: WORLD_SIMULATION_CONTRACT_VERSION,
    kind: 'world.transition.application.receipt',
    status: 'stale',
    receiptId: row.applicationId,
    observedAt: row.observedAt.toISOString(),
    worldId: row.worldId,
    proposalId: row.proposalId,
    verdictId: row.verdictId,
    originalProgramHash: row.originalProgramHash,
    adjudicatedProgramHash: row.adjudicatedProgramHash,
    expectedWorldRevision: worldRevisionFromDb(row.expectedWorldRevision),
    actualWorldRevision: worldRevisionFromDb(row.actualWorldRevision),
    reason: row.reason,
  });
}

function staleReceiptCore(row: ApplicationRow) {
  if (
    row.status !== 'stale' ||
    row.expectedWorldRevision === null ||
    row.actualWorldRevision === null ||
    row.reason === null
  ) {
    throw new Error('Stored application row is not a stale receipt');
  }
  return {
    worldId: row.worldId,
    proposalId: row.proposalId,
    verdictId: row.verdictId,
    originalProgramHash: row.originalProgramHash,
    adjudicatedProgramHash: row.adjudicatedProgramHash,
    expectedWorldRevision: worldRevisionFromDb(row.expectedWorldRevision),
    reason: row.reason,
  };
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
    const movement = input.ledgerTransfers.find(
      (candidate) => candidate.factIndex === factIndex,
    );
    if (fact.kind === 'stock.transferred') {
      if (
        !movement ||
        movement.reason === 'growth' ||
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
      return;
    }
    if (fact.kind === 'stock.grown') {
      const expectedFrom = {
        resourceId: fact.stock.resourceId,
        account: { kind: 'mint' as const },
      };
      const expectedTo = {
        resourceId: fact.stock.resourceId,
        account: { kind: 'location' as const, location: fact.stock.location },
      };
      if (
        !movement ||
        movement.reason !== 'growth' ||
        movement.resourceId !== fact.stock.resourceId ||
        !sameWorldResourceLedgerAccount(movement.from, expectedFrom) ||
        !sameWorldResourceLedgerAccount(movement.to, expectedTo) ||
        movement.amount !== fact.amount
      ) {
        throw new Error(
          'Every stock growth fact requires a matching growth ledger entry',
        );
      }
      return;
    }
    if (movement) {
      throw new Error('Only stock movement facts can produce ledger entries');
    }
  });
}

async function loadProposalAndVerdict(
  tx: DbTransaction,
  input: {
    worldId: string;
    proposalId: string;
    verdictId: string;
  },
) {
  const proposal = await getProposal(tx, input.proposalId);
  if (!proposal) {
    throw new WorldSimulationNotFoundError('proposal', input.proposalId);
  }
  const record = await getVerdictForProposal(tx, input.proposalId);
  if (!record) {
    throw new WorldSimulationNotFoundError('verdict', input.proposalId);
  }
  const verdict = record.verdict;
  if (proposal.worldId !== input.worldId) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'proposal belongs to a different world',
    );
  }
  if (
    verdict.verdictId !== input.verdictId ||
    verdict.worldId !== input.worldId ||
    verdict.proposalId !== input.proposalId ||
    verdict.originalProgramHash !== proposal.originalProgramHash
  ) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'verdict identity does not match the receipt',
    );
  }
  if (record.decidedAtWorldRevision < proposal.baseWorldRevision) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'verdict decision revision precedes the proposal base revision',
    );
  }
  if (verdict.decision === 'rejected') {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'a rejected verdict cannot produce an application receipt',
    );
  }
  return { proposal, record, verdict };
}

async function readReceiptRow(
  tx: DbTransaction,
  worldId: string,
  proposalId: string,
): Promise<ApplicationRow | null> {
  const [row] = await tx
    .select()
    .from(worldSimulationApplications)
    .where(
      and(
        eq(worldSimulationApplications.worldId, worldId),
        eq(worldSimulationApplications.proposalId, proposalId),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Record the durable applied receipt, compact facts and ledger movements for an
 * applied transition. The caller must already hold the world row lock and have
 * advanced the world to `toWorldRevision` in this transaction.
 */
export async function recordWorldTransitionReceipt(
  tx: DbTransaction,
  input: WorldTransitionReceiptInput,
): Promise<WorldReceiptResult> {
  assertReceiptFacts(input);
  const facts = input.facts.map((fact) => WorldFactV1Schema.parse(fact));
  const preparedMovements = input.ledgerTransfers;
  const ledgerRefs: WorldLedgerRef[] = preparedMovements.map((movement) => ({
    entryId: movement.entryId,
  }));
  const applied = WorldTransitionAppliedV1Schema.parse({
    version: WORLD_SIMULATION_CONTRACT_VERSION,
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

  const replayRow = await readReceiptRow(tx, input.worldId, input.proposalId);
  if (replayRow) {
    if (replayRow.status !== 'applied') {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'the proposal already has a stale receipt',
      );
    }
    const existing = toAppliedTransition(replayRow);
    if (
      canonicalizeWorldSimulationJson(existing) !==
      canonicalizeWorldSimulationJson(applied)
    ) {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'stored applied receipt differs from the requested transition',
      );
    }
    return { created: false, receipt: toReceipt(replayRow) };
  }

  const { proposal, record, verdict } = await loadProposalAndVerdict(tx, {
    worldId: input.worldId,
    proposalId: input.proposalId,
    verdictId: input.verdictId,
  });
  if (
    proposal.originalProgramHash !== input.originalProgramHash ||
    verdict.originalProgramHash !== input.originalProgramHash ||
    verdict.adjudicatedProgramHash !== input.adjudicatedProgramHash
  ) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'receipt hashes do not match the proposal and verdict',
    );
  }
  if (input.fromWorldRevision !== proposal.baseWorldRevision) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'receipt must start at the proposal base world revision',
    );
  }
  if (record.decidedAtWorldRevision !== input.fromWorldRevision) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'applied transition must start at the verdict decision revision',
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
  if (verdict.decision === 'rejected') {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'a rejected verdict cannot be applied',
    );
  }

  const appliedAt = new Date();
  let insertedRow: ApplicationRow | undefined;
  try {
    [insertedRow] = await tx
      .insert(worldSimulationApplications)
      .values({
        applicationId: randomUUID(),
        worldId: input.worldId,
        proposalId: input.proposalId,
        verdictId: input.verdictId,
        status: 'applied',
        originalProgramHash: input.originalProgramHash,
        adjudicatedProgramHash: input.adjudicatedProgramHash,
        fromWorldRevision: worldRevisionToDb(input.fromWorldRevision),
        toWorldRevision: worldRevisionToDb(input.toWorldRevision),
        tick: worldTickToDb(input.tick),
        facts,
        ledgerRefs,
        modelVersion: applied.version,
        appliedAt,
      })
      .onConflictDoNothing()
      .returning();
  } catch (error) {
    if (!isWorldSimulationUniqueViolation(error)) throw error;
  }

  if (!insertedRow) {
    const existingRow = await readReceiptRow(
      tx,
      input.worldId,
      input.proposalId,
    );
    if (!existingRow) {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'a different transition already owns this world revision',
      );
    }
    if (existingRow.status !== 'applied') {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'the proposal already has a stale receipt',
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
        'stored applied receipt differs from the requested transition',
      );
    }
    return { created: false, receipt: toReceipt(existingRow) };
  }

  if (facts.length > 0) {
    await tx
      .insert(worldSimulationAppliedFacts)
      .values(
        facts.map((fact, factIndex) => ({
          worldId: input.worldId,
          applicationId: insertedRow.applicationId,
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
      applicationId: insertedRow.applicationId,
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

  return { created: true, receipt: toReceipt(insertedRow) };
}

/**
 * Record a durable stale receipt when the verdict was decided at a later world
 * revision (or the world already advanced past the proposal base). It never
 * advances the world and never writes facts or ledger movements. The first
 * successful observation fixes actualWorldRevision; later retries with the same
 * proposal/verdict/expected-revision/reason return that durable receipt.
 */
export async function recordWorldStaleReceipt(
  tx: DbTransaction,
  input: WorldStaleReceiptInput,
): Promise<WorldReceiptResult> {
  const reason = input.reason.trim();
  if (reason.length < 1 || reason.length > 1000) {
    throw new Error('Stale receipt reason must contain 1-1000 characters');
  }
  const { proposal, record } = await loadProposalAndVerdict(tx, {
    worldId: input.worldId,
    proposalId: input.proposalId,
    verdictId: input.verdictId,
  });
  const adjudicatedProgramHash = record.verdict.adjudicatedProgramHash;
  if (!adjudicatedProgramHash) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'an executable verdict requires an adjudicated program hash',
    );
  }
  const world = await getWorldState(tx, input.worldId);
  if (!world) {
    throw new WorldSimulationNotFoundError('world', input.worldId);
  }
  const expectedWorldRevision = proposal.baseWorldRevision;
  const actualWorldRevision = world.revision;
  if (actualWorldRevision <= expectedWorldRevision) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'stale receipt requires a world revision beyond the proposal base',
    );
  }
  if (actualWorldRevision < record.decidedAtWorldRevision) {
    throw new WorldSimulationConflictError(
      'application receipt',
      `${input.worldId}/${input.proposalId}`,
      'stale receipt cannot observe the world before the verdict decision',
    );
  }
  const core = {
    worldId: input.worldId,
    proposalId: input.proposalId,
    verdictId: input.verdictId,
    originalProgramHash: proposal.originalProgramHash,
    adjudicatedProgramHash,
    expectedWorldRevision,
    reason,
  };

  const replayRow = await readReceiptRow(tx, input.worldId, input.proposalId);
  if (replayRow) {
    if (replayRow.status !== 'stale') {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'the proposal already has an applied receipt',
      );
    }
    if (
      canonicalizeWorldSimulationJson(staleReceiptCore(replayRow)) !==
      canonicalizeWorldSimulationJson(core)
    ) {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'stored stale receipt differs from the requested observation',
      );
    }
    return { created: false, receipt: toReceipt(replayRow) };
  }

  const observedAt = new Date();
  let insertedRow: ApplicationRow | undefined;
  try {
    [insertedRow] = await tx
      .insert(worldSimulationApplications)
      .values({
        applicationId: randomUUID(),
        worldId: input.worldId,
        proposalId: input.proposalId,
        verdictId: input.verdictId,
        status: 'stale',
        originalProgramHash: proposal.originalProgramHash,
        adjudicatedProgramHash,
        expectedWorldRevision: worldRevisionToDb(expectedWorldRevision),
        actualWorldRevision: worldRevisionToDb(actualWorldRevision),
        reason,
        modelVersion: WORLD_SIMULATION_CONTRACT_VERSION,
        observedAt,
      })
      .onConflictDoNothing()
      .returning();
  } catch (error) {
    if (!isWorldSimulationUniqueViolation(error)) throw error;
  }

  if (!insertedRow) {
    const existingRow = await readReceiptRow(
      tx,
      input.worldId,
      input.proposalId,
    );
    if (!existingRow) {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'receipt insert was ignored without an existing row',
      );
    }
    if (
      existingRow.status !== 'stale' ||
      canonicalizeWorldSimulationJson(staleReceiptCore(existingRow)) !==
        canonicalizeWorldSimulationJson(core)
    ) {
      throw new WorldSimulationConflictError(
        'application receipt',
        `${input.worldId}/${input.proposalId}`,
        'stored receipt differs from the requested stale observation',
      );
    }
    return { created: false, receipt: toReceipt(existingRow) };
  }

  return { created: true, receipt: toReceipt(insertedRow) };
}

export async function getApplicationReceipt(
  executor: DbExecutor,
  worldId: string,
  proposalId: string,
): Promise<WorldTransitionApplicationReceiptV1 | null> {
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
  return row ? toReceipt(row) : null;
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
        eq(worldSimulationApplications.status, 'applied'),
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
