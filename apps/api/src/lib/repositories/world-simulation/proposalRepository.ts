import {
  WorldTransitionVerdictRecordV1Schema,
  type WorldTransitionVerdictRecordV1,
} from '@daoyou/contracts/world-simulation';
import {
  WorldIdempotencyKeySchema,
  WorldMutationProgramV1Schema,
  WorldProgramHashSchema,
  WorldRevisionSchema,
  WorldSystemActorRefSchema,
  WorldTickSchema,
  WorldTransitionIntentSchema,
  WorldTransitionProposalV1Schema,
  WorldWorldIdSchema,
  canonicalizeWorldSimulationJson,
  type WorldTransitionProposalV1,
} from '@daoyou/game-domain/world-simulation';
import { z } from 'zod';
import type {
  DbExecutor,
  DbTransaction,
} from '@server/lib/drizzle/db.js';
import {
  worldSimulationProposals,
  worldSimulationVerdicts,
} from '@server/lib/drizzle/schema.js';
import {
  and,
  asc,
  eq,
  inArray,
  isNull,
  like,
  lt,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import {
  worldActorKeyOf,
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
import { getWorldState } from './worldStateRepository.js';

type ProposalRow = typeof worldSimulationProposals.$inferSelect;
type VerdictRow = typeof worldSimulationVerdicts.$inferSelect;

export interface ClaimedWorldProposal {
  proposal: WorldProposalV1;
  claimedBy: string;
  leaseUntil: Date;
  attempts: number;
}

/**
 * Internal-only proposal shape for deterministic system/world events. The
 * public proposal schema deliberately rejects the world actor; callers of this
 * schema must be server-side executors and must never expose it to players or
 * agents. The persisted actor is always world:<worldId>.
 */
export const WorldSystemTransitionProposalV1Schema = z
  .strictObject({
    version: z.literal(1),
    kind: z.literal('world.transition.proposed'),
    proposalId: z.uuid(),
    worldId: WorldWorldIdSchema,
    tick: WorldTickSchema,
    baseWorldRevision: WorldRevisionSchema,
    actor: WorldSystemActorRefSchema,
    intent: WorldTransitionIntentSchema,
    originalProgram: WorldMutationProgramV1Schema,
    originalProgramHash: WorldProgramHashSchema,
    idempotencyKey: WorldIdempotencyKeySchema,
    createdAt: z.iso.datetime({ offset: true }),
  })
  .superRefine((proposal, ctx) => {
    if (proposal.actor.id !== proposal.worldId) {
      ctx.addIssue({
        code: 'custom',
        message: 'A system proposal must act as its own world',
        path: ['actor', 'id'],
      });
    }
  });

export type WorldSystemTransitionProposalV1 = z.infer<
  typeof WorldSystemTransitionProposalV1Schema
>;
export type WorldProposalV1 =
  | WorldTransitionProposalV1
  | WorldSystemTransitionProposalV1;

function canonicalProposal(proposal: WorldProposalV1): string {
  return canonicalizeWorldSimulationJson({
    ...proposal,
    createdAt: new Date(proposal.createdAt).toISOString(),
  });
}

function toProposal(row: ProposalRow): WorldProposalV1 {
  const proposal = {
    version: row.modelVersion,
    kind: 'world.transition.proposed' as const,
    proposalId: row.proposalId,
    worldId: row.worldId,
    tick: worldTickFromDb(row.tick),
    baseWorldRevision: worldRevisionFromDb(row.baseWorldRevision),
    actor: row.actor,
    intent: row.intent,
    originalProgram: row.originalProgram,
    originalProgramHash: row.originalProgramHash,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt.toISOString(),
  };
  return row.actor.kind === 'world'
    ? WorldSystemTransitionProposalV1Schema.parse(proposal)
    : WorldTransitionProposalV1Schema.parse(proposal);
}

function toVerdictRecord(row: VerdictRow): WorldTransitionVerdictRecordV1 {
  return WorldTransitionVerdictRecordV1Schema.parse({
    version: row.modelVersion,
    kind: 'world.transition.verdict.record',
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt.toISOString(),
    decidedAtWorldRevision: worldRevisionFromDb(row.decidedAtWorldRevision),
    verdict: {
      version: row.modelVersion,
      kind: 'world.transition.verdict',
      verdictId: row.verdictId,
      proposalId: row.proposalId,
      worldId: row.worldId,
      originalProgramHash: row.originalProgramHash,
      decision: row.decision,
      rationale: row.rationale,
      changes: row.changes,
      ...(row.adjudicatedProgram
        ? { adjudicatedProgram: row.adjudicatedProgram }
        : {}),
      ...(row.adjudicatedProgramHash
        ? { adjudicatedProgramHash: row.adjudicatedProgramHash }
        : {}),
    },
  });
}

function canonicalVerdictRecord(record: WorldTransitionVerdictRecordV1): string {
  return canonicalizeWorldSimulationJson({
    ...record,
    decidedAt: new Date(record.decidedAt).toISOString(),
  });
}

export async function getProposal(
  executor: DbExecutor,
  proposalId: string,
): Promise<WorldProposalV1 | null> {
  const [row] = await executor
    .select()
    .from(worldSimulationProposals)
    .where(eq(worldSimulationProposals.proposalId, proposalId))
    .limit(1);
  return row ? toProposal(row) : null;
}

/**
 * Deterministic system jobs use a stable idempotency-key prefix to prove that
 * their canonical program already ran. The prefix is caller-owned, bounded
 * input and is only used by internal cron paths.
 */
export async function listWorldProposalsByIdempotencyPrefix(
  executor: DbExecutor,
  worldId: string,
  prefix: string,
  limit = 32,
): Promise<WorldProposalV1[]> {
  const world = WorldWorldIdSchema.parse(worldId);
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(prefix)) {
    throw new Error('The idempotency prefix is not a stable bounded key');
  }
  const bounded = Math.min(Math.max(limit, 1), 64);
  const rows = await executor
    .select()
    .from(worldSimulationProposals)
    .where(
      and(
        eq(worldSimulationProposals.worldId, world),
        like(worldSimulationProposals.idempotencyKey, `${prefix}%`),
      ),
    )
    .orderBy(
      asc(worldSimulationProposals.createdAt),
      asc(worldSimulationProposals.proposalId),
    )
    .limit(bounded);
  return rows.map(toProposal);
}

async function insertProposalRow(
  executor: DbExecutor,
  parsed: WorldProposalV1,
): Promise<{
  created: boolean;
  proposal: WorldProposalV1;
}> {
  const actor = parsed.actor;
  const [inserted] = await executor
    .insert(worldSimulationProposals)
    .values({
      proposalId: parsed.proposalId,
      worldId: parsed.worldId,
      tick: worldTickToDb(parsed.tick),
      baseWorldRevision: worldRevisionToDb(parsed.baseWorldRevision),
      actorKind: actor.kind,
      actorId: actor.id,
      actorKey: worldActorKeyOf(actor),
      actor,
      intent: parsed.intent,
      originalProgram: parsed.originalProgram,
      originalProgramHash: parsed.originalProgramHash,
      idempotencyKey: parsed.idempotencyKey,
      modelVersion: parsed.version,
      createdAt: new Date(parsed.createdAt),
    })
    .onConflictDoNothing()
    .returning();
  if (inserted) return { created: true, proposal: toProposal(inserted) };

  const [existingRow] = await executor
    .select()
    .from(worldSimulationProposals)
    .where(
      and(
        eq(worldSimulationProposals.worldId, parsed.worldId),
        eq(worldSimulationProposals.idempotencyKey, parsed.idempotencyKey),
      ),
    )
    .limit(1);
  if (existingRow) {
    const existing = toProposal(existingRow);
    if (canonicalProposal(existing) !== canonicalProposal(parsed)) {
      throw new WorldSimulationConflictError(
        'proposal idempotency key',
        `${parsed.worldId}/${parsed.idempotencyKey}`,
        'the key is already bound to a different proposal payload',
      );
    }
    return { created: false, proposal: existing };
  }

  const duplicateId = await getProposal(executor, parsed.proposalId);
  if (duplicateId) {
    throw new WorldSimulationConflictError(
      'proposal',
      parsed.proposalId,
      'the proposal id exists under a different idempotency key',
    );
  }
  throw new Error('Proposal insert was ignored without an existing row');
}

/**
 * Idempotent public/agent proposal insert keyed by (worldId, idempotencyKey).
 * Re-submitting the same proposal returns the stored row; any content drift is
 * a conflict. The world actor is reserved for the internal system path.
 */
export async function insertProposalIdempotent(
  executor: DbExecutor,
  proposal: WorldTransitionProposalV1,
): Promise<{
  created: boolean;
  proposal: WorldTransitionProposalV1;
}> {
  const parsed = WorldTransitionProposalV1Schema.parse(proposal);
  if (parsed.actor.kind === 'world') {
    throw new Error('The world actor cannot submit transition proposals');
  }
  const result = await insertProposalRow(executor, parsed);
  return {
    created: result.created,
    proposal: result.proposal as WorldTransitionProposalV1,
  };
}

/**
 * Internal system/world proposal insert. Deterministic growth, clock and
 * terminal programs use actor world:<worldId>; the caller must never route
 * player or agent input through this function.
 */
export async function insertSystemProposalIdempotent(
  executor: DbExecutor,
  proposal: WorldSystemTransitionProposalV1,
): Promise<{
  created: boolean;
  proposal: WorldSystemTransitionProposalV1;
}> {
  const parsed = WorldSystemTransitionProposalV1Schema.parse(proposal);
  const result = await insertProposalRow(executor, parsed);
  return {
    created: result.created,
    proposal: result.proposal as WorldSystemTransitionProposalV1,
  };
}

/**
 * Claim up to `limit` adjudication-pending proposals with row locks that are
 * released at transaction end. The persisted lease prevents a second worker
 * from picking the proposal up while the LLM adjudicates outside the tx.
 */
export async function claimProposalsForAdjudication(
  tx: DbTransaction,
  input: {
    worldId: string;
    claimedBy: string;
    limit: number;
    leaseMs: number;
    now?: Date;
  },
): Promise<ClaimedWorldProposal[]> {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 64) {
    throw new Error('Proposal claim limit must be between 1 and 64');
  }
  if (!Number.isFinite(input.leaseMs) || input.leaseMs <= 0) {
    throw new Error('Proposal claim lease must be positive');
  }
  const now = input.now ?? new Date();
  const leaseUntil = new Date(now.getTime() + input.leaseMs);
  const candidates = await tx
    .select({ proposalId: worldSimulationProposals.proposalId })
    .from(worldSimulationProposals)
    .where(
      and(
        eq(worldSimulationProposals.worldId, input.worldId),
        notExists(
          tx
            .select({ one: sql`1` })
            .from(worldSimulationVerdicts)
            .where(
              eq(
                worldSimulationVerdicts.proposalId,
                worldSimulationProposals.proposalId,
              ),
            ),
        ),
        or(
          isNull(worldSimulationProposals.adjudicationLeaseUntil),
          lt(worldSimulationProposals.adjudicationLeaseUntil, now),
        ),
      ),
    )
    .orderBy(
      asc(worldSimulationProposals.createdAt),
      asc(worldSimulationProposals.proposalId),
    )
    .limit(input.limit)
    .for('update', { skipLocked: true });
  if (candidates.length === 0) return [];

  const rows = await tx
    .update(worldSimulationProposals)
    .set({
      adjudicationClaimedBy: input.claimedBy,
      adjudicationClaimedAt: now,
      adjudicationLeaseUntil: leaseUntil,
      adjudicationAttempts: sql`${worldSimulationProposals.adjudicationAttempts} + 1`,
    })
    .where(
      inArray(
        worldSimulationProposals.proposalId,
        candidates.map((candidate) => candidate.proposalId),
      ),
    )
    .returning();
  return rows.map((row) => ({
    proposal: toProposal(row),
    claimedBy: input.claimedBy,
    leaseUntil,
    attempts: row.adjudicationAttempts,
  }));
}

export async function getVerdictForProposal(
  executor: DbExecutor,
  proposalId: string,
): Promise<WorldTransitionVerdictRecordV1 | null> {
  const [row] = await executor
    .select()
    .from(worldSimulationVerdicts)
    .where(eq(worldSimulationVerdicts.proposalId, proposalId))
    .limit(1);
  return row ? toVerdictRecord(row) : null;
}

/**
 * Persist exactly one verdict per proposal. An executable verdict must bind
 * the proposal's original hash and its own adjudicated program hash.
 */
export async function insertVerdictIdempotent(
  tx: DbTransaction,
  record: WorldTransitionVerdictRecordV1,
): Promise<{ created: boolean; verdict: WorldTransitionVerdictRecordV1 }> {
  const parsed = WorldTransitionVerdictRecordV1Schema.parse(record);
  const verdict = parsed.verdict;
  const proposal = await getProposal(tx, verdict.proposalId);
  if (!proposal) {
    throw new WorldSimulationNotFoundError('proposal', verdict.proposalId);
  }
  const world = await getWorldState(tx, verdict.worldId);
  if (!world) {
    throw new WorldSimulationNotFoundError('world', verdict.worldId);
  }
  if (proposal.worldId !== verdict.worldId) {
    throw new WorldSimulationConflictError(
      'verdict',
      verdict.verdictId,
      'proposal belongs to a different world',
    );
  }
  if (proposal.originalProgramHash !== verdict.originalProgramHash) {
    throw new WorldSimulationConflictError(
      'verdict',
      verdict.verdictId,
      'verdict originalProgramHash does not match the stored proposal',
    );
  }
  if (parsed.decidedAtWorldRevision < proposal.baseWorldRevision) {
    throw new WorldSimulationConflictError(
      'verdict',
      verdict.verdictId,
      'verdict decision revision precedes the proposal base revision',
    );
  }
  if (parsed.decidedAtWorldRevision > world.revision) {
    throw new WorldSimulationConflictError(
      'verdict',
      verdict.verdictId,
      'verdict decision revision is ahead of the world revision',
    );
  }

  try {
    const [inserted] = await tx
      .insert(worldSimulationVerdicts)
      .values({
        verdictId: verdict.verdictId,
        proposalId: verdict.proposalId,
        worldId: verdict.worldId,
        decidedBy: parsed.decidedBy,
        decidedAt: new Date(parsed.decidedAt),
        decidedAtWorldRevision: worldRevisionToDb(
          parsed.decidedAtWorldRevision,
        ),
        originalProgramHash: verdict.originalProgramHash,
        decision: verdict.decision,
        rationale: verdict.rationale,
        changes: verdict.changes,
        adjudicatedProgram: verdict.adjudicatedProgram ?? null,
        adjudicatedProgramHash: verdict.adjudicatedProgramHash ?? null,
        modelVersion: parsed.version,
      })
      .onConflictDoNothing({
        target: worldSimulationVerdicts.proposalId,
      })
      .returning();
    if (inserted) {
      await tx
        .update(worldSimulationProposals)
        .set({
          adjudicationClaimedBy: null,
          adjudicationClaimedAt: null,
          adjudicationLeaseUntil: null,
        })
        .where(eq(worldSimulationProposals.proposalId, verdict.proposalId));
      return { created: true, verdict: toVerdictRecord(inserted) };
    }
  } catch (error) {
    if (isWorldSimulationUniqueViolation(error)) {
      throw new WorldSimulationConflictError(
        'verdict',
        verdict.verdictId,
        'the adjudicated program hash is already bound to another verdict',
      );
    }
    throw error;
  }

  const existing = await getVerdictForProposal(tx, verdict.proposalId);
  if (!existing) {
    throw new Error('Verdict insert was ignored without an existing row');
  }
  if (
    canonicalVerdictRecord(existing) !== canonicalVerdictRecord(parsed)
  ) {
    throw new WorldSimulationConflictError(
      'verdict',
      verdict.proposalId,
      'the proposal already has a different verdict record',
    );
  }
  return { created: false, verdict: existing };
}
