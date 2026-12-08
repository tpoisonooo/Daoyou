import {
  WorldTransitionVerdictRecordV1Schema,
  type WorldTransitionVerdictRecordV1,
} from '@daoyou/contracts/world-simulation';
import {
  WorldProgramChangeSchema,
  WorldTransitionVerdictV1Schema,
  canonicalizeWorldSimulationJson,
  type WorldMutationProgramV1,
  type WorldProgramChange,
  type WorldTransitionProposalV1,
} from '@daoyou/game-domain/world-simulation';
import { validateWorldSimulationProgram } from '@daoyou/game-rules/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import type { DbClient, DbExecutor } from '@server/lib/drizzle/db.js';
import { worldSimulationVerdicts } from '@server/lib/drizzle/schema.js';
import {
  WorldSimulationConflictError,
} from '@server/lib/repositories/world-simulation/errors.js';
import {
  getVerdictForProposal,
  insertVerdictIdempotent,
} from '@server/lib/repositories/world-simulation/proposalRepository.js';
import { randomUUID } from 'node:crypto';
import { and, eq, ne } from 'drizzle-orm';
import {
  assembleWorldSimulationState,
  withWorldSimulationStateSnapshot,
} from '../application/catalogState.js';
import {
  evaluateGrowthSettlement,
  loadGrowthSettlementTicks,
} from '../application/growth.js';
import {
  checkWorldMutationProgramHash,
  hashWorldMutationProgram,
  sameWorldMutationProgram,
  sha256ProgramHasher,
} from '../application/programHash.js';
import {
  actorEvidenceAllowlist,
  buildHeavenView,
  checkIntentEvidenceAgainstAllowlist,
  checkProgramEvidenceAgainstAllowlist,
} from './actorView.js';
import { WorldSimulationAgentOutputError } from './errors.js';
import type {
  WorldAgentVerdictResult,
  WorldHeavenDecision,
  WorldHeavenViewV1,
} from './types.js';

export type WorldAgentPrecheck =
  | {
      ok: true;
      worldRevision: number;
      view: WorldHeavenViewV1;
    }
  | { ok: false; worldRevision: number; reason: string };

function truncateRationale(reason: string): string {
  return reason.replace(/\s+/g, ' ').trim().slice(0, 4000);
}

function checkTopLevelIntentEvidence(
  proposal: WorldTransitionProposalV1,
  allowedKeys: ReadonlySet<string>,
): string | null {
  return checkIntentEvidenceAgainstAllowlist(
    proposal.intent.knowledgeRefs,
    allowedKeys,
  );
}

/**
 * NPC movement cites observations exactly like terminal, relation and doctrine
 * operations. The shared actor-view program check covers those operation kinds,
 * so movement evidence is checked here against the same clipped allowlist.
 */
function checkNpcMoveEvidenceAgainstAllowlist(
  program: WorldMutationProgramV1,
  allowedKeys: ReadonlySet<string>,
): string | null {
  for (const [index, op] of program.ops.entries()) {
    if (op.op !== 'npc.move') continue;
    const issue = checkIntentEvidenceAgainstAllowlist(
      op.evidenceRefs,
      allowedKeys,
    );
    if (issue) return `Operation ${index} (${op.op}): ${issue}`;
  }
  return null;
}

function checkExecutableProgramEvidence(
  program: WorldMutationProgramV1,
  allowedKeys: ReadonlySet<string>,
): string | null {
  return (
    checkProgramEvidenceAgainstAllowlist(program, allowedKeys) ??
    checkNpcMoveEvidenceAgainstAllowlist(program, allowedKeys)
  );
}

function programOpKey(op: WorldMutationProgramV1['ops'][number]): string {
  return canonicalizeWorldSimulationJson(op);
}

function chunks(start: number, count: number): Array<{ start: number; count: number }> {
  const result: Array<{ start: number; count: number }> = [];
  for (let offset = 0; offset < count; offset += 16) {
    result.push({ start: start + offset, count: Math.min(16, count - offset) });
  }
  return result;
}

function rangeLabel(start: number, count: number): string {
  return count === 0 ? '-' : `${start}-${start + count - 1}`;
}

function replaceChanges(input: {
  originalStart: number;
  adjudicatedStart: number;
  count: number;
}): WorldProgramChange {
  const originalRange = rangeLabel(input.originalStart, input.count);
  const adjudicatedRange = rangeLabel(input.adjudicatedStart, input.count);
  return WorldProgramChangeSchema.parse({
    kind: 'replaced',
    summary: `Replaced original ops ${originalRange} with adjudicated ops ${adjudicatedRange}.`,
    originalOpIndices: Array.from(
      { length: input.count },
      (_, index) => input.originalStart + index,
    ),
    adjudicatedOpIndices: Array.from(
      { length: input.count },
      (_, index) => input.adjudicatedStart + index,
    ),
  });
}

function removedChanges(start: number, count: number): WorldProgramChange[] {
  return chunks(start, count).map((chunk) =>
    WorldProgramChangeSchema.parse({
      kind: 'removed',
      summary: `Removed original ops ${rangeLabel(chunk.start, chunk.count)}.`,
      originalOpIndices: Array.from(
        { length: chunk.count },
        (_, index) => chunk.start + index,
      ),
      adjudicatedOpIndices: [],
    }),
  );
}

function addedChanges(start: number, count: number): WorldProgramChange[] {
  return chunks(start, count).map((chunk) =>
    WorldProgramChangeSchema.parse({
      kind: 'added',
      summary: `Added adjudicated ops ${rangeLabel(chunk.start, chunk.count)}.`,
      originalOpIndices: [],
      adjudicatedOpIndices: Array.from(
        { length: chunk.count },
        (_, index) => chunk.start + index,
      ),
    }),
  );
}

function gapChanges(input: {
  originalStart: number;
  originalCount: number;
  adjudicatedStart: number;
  adjudicatedCount: number;
}): WorldProgramChange[] {
  const paired = Math.min(input.originalCount, input.adjudicatedCount);
  const changes: WorldProgramChange[] = [];
  for (let offset = 0; offset < paired; offset += 16) {
    changes.push(
      replaceChanges({
        originalStart: input.originalStart + offset,
        adjudicatedStart: input.adjudicatedStart + offset,
        count: Math.min(16, paired - offset),
      }),
    );
  }
  if (input.originalCount > paired) {
    changes.push(
      ...removedChanges(
        input.originalStart + paired,
        input.originalCount - paired,
      ),
    );
  }
  if (input.adjudicatedCount > paired) {
    changes.push(
      ...addedChanges(
        input.adjudicatedStart + paired,
        input.adjudicatedCount - paired,
      ),
    );
  }
  return changes;
}

export function computeWorldProgramChanges(
  original: WorldMutationProgramV1,
  adjudicated: WorldMutationProgramV1,
): WorldProgramChange[] {
  const left = original.ops;
  const right = adjudicated.ops;
  const leftKeys = left.map(programOpKey);
  const rightKeys = right.map(programOpKey);
  const table = Array.from({ length: left.length + 1 }, () =>
    new Array<number>(right.length + 1).fill(0),
  );
  for (let leftIndex = left.length - 1; leftIndex >= 0; leftIndex -= 1) {
    for (let rightIndex = right.length - 1; rightIndex >= 0; rightIndex -= 1) {
      table[leftIndex]![rightIndex] =
        leftKeys[leftIndex] === rightKeys[rightIndex]
          ? table[leftIndex + 1]![rightIndex + 1]! + 1
          : Math.max(
              table[leftIndex + 1]![rightIndex]!,
              table[leftIndex]![rightIndex + 1]!,
            );
    }
  }

  const matches: Array<{ left: number; right: number }> = [];
  let leftIndex = 0;
  let rightIndex = 0;
  while (leftIndex < left.length && rightIndex < right.length) {
    if (leftKeys[leftIndex] === rightKeys[rightIndex]) {
      matches.push({ left: leftIndex, right: rightIndex });
      leftIndex += 1;
      rightIndex += 1;
      continue;
    }
    if (
      table[leftIndex + 1]![rightIndex]! >=
      table[leftIndex]![rightIndex + 1]!
    ) {
      leftIndex += 1;
    } else {
      rightIndex += 1;
    }
  }

  const changes: WorldProgramChange[] = [];
  let originalCursor = 0;
  let adjudicatedCursor = 0;
  for (const match of matches) {
    changes.push(
      ...gapChanges({
        originalStart: originalCursor,
        originalCount: match.left - originalCursor,
        adjudicatedStart: adjudicatedCursor,
        adjudicatedCount: match.right - adjudicatedCursor,
      }),
    );
    originalCursor = match.left + 1;
    adjudicatedCursor = match.right + 1;
  }
  changes.push(
    ...gapChanges({
      originalStart: originalCursor,
      originalCount: left.length - originalCursor,
      adjudicatedStart: adjudicatedCursor,
      adjudicatedCount: right.length - adjudicatedCursor,
    }),
  );
  if (changes.length <= 32) return changes;

  // The verdict contract caps change entries at 32. Coarse whole-program
  // replacement keeps large adversarial revisions auditable and schema-valid.
  const coarse: WorldProgramChange[] = [];
  const paired = Math.min(left.length, right.length);
  for (let offset = 0; offset < paired; offset += 16) {
    coarse.push(
      replaceChanges({
        originalStart: offset,
        adjudicatedStart: offset,
        count: Math.min(16, paired - offset),
      }),
    );
  }
  if (left.length > paired) {
    coarse.push(...removedChanges(paired, left.length - paired));
  }
  if (right.length > paired) {
    coarse.push(...addedChanges(paired, right.length - paired));
  }
  return coarse.slice(0, 32);
}

@Injectable()
export class WorldSimulationHeavenService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: DbClient) {}

  private async findExecutableVerdictForHash(
    executor: DbExecutor,
    worldId: string,
    adjudicatedProgramHash: string,
  ): Promise<{ proposalId: string; verdictId: string } | null> {
    const [row] = await executor
      .select({
        proposalId: worldSimulationVerdicts.proposalId,
        verdictId: worldSimulationVerdicts.verdictId,
      })
      .from(worldSimulationVerdicts)
      .where(
        and(
          eq(worldSimulationVerdicts.worldId, worldId),
          ne(worldSimulationVerdicts.decision, 'rejected'),
          eq(
            worldSimulationVerdicts.adjudicatedProgramHash,
            adjudicatedProgramHash,
          ),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  private rulesRejectedRecord(
    proposal: WorldTransitionProposalV1,
    decidedAtWorldRevision: number,
    reason: string,
  ): WorldTransitionVerdictRecordV1 {
    const verdict = WorldTransitionVerdictV1Schema.parse({
      version: 1,
      kind: 'world.transition.verdict',
      verdictId: randomUUID(),
      proposalId: proposal.proposalId,
      worldId: proposal.worldId,
      originalProgramHash: proposal.originalProgramHash,
      decision: 'rejected',
      rationale: truncateRationale(reason),
      changes: [],
    });
    return WorldTransitionVerdictRecordV1Schema.parse({
      version: 1,
      kind: 'world.transition.verdict.record',
      decidedBy: 'rules',
      decidedAt: new Date().toISOString(),
      decidedAtWorldRevision,
      verdict,
    });
  }

  private heavenRecord(input: {
    proposal: WorldTransitionProposalV1;
    decision: WorldHeavenDecision;
    decidedAtWorldRevision: number;
    adjudicatedProgram?: WorldMutationProgramV1;
    adjudicatedProgramHash?: string;
  }): WorldTransitionVerdictRecordV1 {
    const { proposal, decision, decidedAtWorldRevision } = input;
    const changes =
      decision.decision === 'revised' && input.adjudicatedProgram
        ? computeWorldProgramChanges(
            proposal.originalProgram,
            input.adjudicatedProgram,
          )
        : [];
    if (decision.decision === 'revised' && changes.length === 0) {
      throw new WorldSimulationAgentOutputError(
        'A revised verdict must change the adjudicated program',
      );
    }
    const verdict = WorldTransitionVerdictV1Schema.parse({
      version: 1,
      kind: 'world.transition.verdict',
      verdictId: randomUUID(),
      proposalId: proposal.proposalId,
      worldId: proposal.worldId,
      originalProgramHash: proposal.originalProgramHash,
      decision: decision.decision,
      rationale: truncateRationale(decision.rationale),
      changes,
      ...(decision.decision === 'rejected'
        ? {}
        : {
            adjudicatedProgram: input.adjudicatedProgram,
            adjudicatedProgramHash: input.adjudicatedProgramHash,
          }),
    });
    return WorldTransitionVerdictRecordV1Schema.parse({
      version: 1,
      kind: 'world.transition.verdict.record',
      decidedBy: 'heaven',
      decidedAt: new Date().toISOString(),
      decidedAtWorldRevision,
      verdict,
    });
  }

  async precheck(
    proposal: WorldTransitionProposalV1,
  ): Promise<WorldAgentPrecheck> {
    return withWorldSimulationStateSnapshot(this.db, async (tx) => {
      const assembly = await assembleWorldSimulationState(tx);
      const world = assembly.world;
      const reject = (reason: string): WorldAgentPrecheck => ({
        ok: false,
        worldRevision: world.revision,
        reason,
      });
      if (proposal.worldId !== world.worldId) {
        return reject(
          `Proposal world ${proposal.worldId} does not match world ${world.worldId}.`,
        );
      }
      if (proposal.baseWorldRevision > world.revision) {
        return reject(
          `Proposal base revision ${proposal.baseWorldRevision} is ahead of world revision ${world.revision}.`,
        );
      }
      if (proposal.baseWorldRevision !== world.revision) {
        return reject(
          `Proposal base revision ${proposal.baseWorldRevision} is stale; the world is at revision ${world.revision}.`,
        );
      }
      if (proposal.tick > world.tick) {
        return reject(
          `Proposal tick ${proposal.tick} is ahead of world tick ${world.tick}.`,
        );
      }
      const allowlist = actorEvidenceAllowlist(assembly, proposal.actor);
      const intentIssue = checkTopLevelIntentEvidence(
        proposal,
        allowlist.keys,
      );
      if (intentIssue) return reject(intentIssue);
      const hashCheck = checkWorldMutationProgramHash({
        program: proposal.originalProgram,
        expectedHash: proposal.originalProgramHash,
      });
      if (!hashCheck.ok) {
        return reject(
          `The stored program does not match its original hash: ${hashCheck.rejection.message}`,
        );
      }
      const validation = validateWorldSimulationProgram({
        worldId: proposal.worldId,
        actor: proposal.actor,
        program: proposal.originalProgram,
        catalog: assembly.catalog,
        programHash: proposal.originalProgramHash,
        hasher: sha256ProgramHasher,
      });
      if (!validation.ok) {
        return reject(
          `Rules rejected ${validation.rejection.code}: ${validation.rejection.message}`,
        );
      }
      const strictProgramIssue = checkExecutableProgramEvidence(
        proposal.originalProgram,
        allowlist.keys,
      );
      if (strictProgramIssue) {
        return reject(
          `The original program cites evidence outside the actor's clipped knowledge: ${strictProgramIssue}`,
        );
      }
      const settledGrowthTicksByStock = await loadGrowthSettlementTicks(tx, {
        worldId: world.worldId,
        tick: world.tick,
        state: assembly.state,
        program: proposal.originalProgram,
      });
      const growth = evaluateGrowthSettlement({
        program: proposal.originalProgram,
        state: assembly.state,
        catalog: assembly.catalog,
        tick: world.tick,
        settledGrowthTicksByStock,
      });
      if (!growth.ok) {
        return reject(`Rules rejected ${growth.code}: ${growth.message}`);
      }
      const duplicate = await this.findExecutableVerdictForHash(
        tx,
        world.worldId,
        proposal.originalProgramHash,
      );
      if (duplicate && duplicate.proposalId !== proposal.proposalId) {
        return reject(
          `An executable verdict ${duplicate.verdictId} already exists for adjudicated program hash ${proposal.originalProgramHash}.`,
        );
      }
      return {
        ok: true,
        worldRevision: world.revision,
        view: buildHeavenView(assembly, proposal),
      };
    });
  }

  private async persist(
    record: WorldTransitionVerdictRecordV1,
  ): Promise<WorldAgentVerdictResult> {
    try {
      return await this.db.transaction((tx) =>
        insertVerdictIdempotent(tx, record),
      );
    } catch (error) {
      if (error instanceof WorldSimulationConflictError) {
        const existing = await getVerdictForProposal(
          this.db,
          record.verdict.proposalId,
        );
        if (existing) return { created: false, verdict: existing };
      }
      throw error;
    }
  }

  async rejectWithRules(input: {
    proposal: WorldTransitionProposalV1;
    worldRevision: number;
    reason: string;
  }): Promise<WorldAgentVerdictResult> {
    return this.persist(
      this.rulesRejectedRecord(
        input.proposal,
        input.worldRevision,
        input.reason,
      ),
    );
  }

  async finalize(input: {
    proposal: WorldTransitionProposalV1;
    decision: WorldHeavenDecision;
  }): Promise<WorldAgentVerdictResult> {
    const record = await withWorldSimulationStateSnapshot(this.db, async (tx) => {
      const assembly = await assembleWorldSimulationState(tx);
      const world = assembly.world;
      const reject = (reason: string) =>
        this.rulesRejectedRecord(input.proposal, world.revision, reason);
      if (input.proposal.worldId !== world.worldId) {
        return reject(
          `Proposal world ${input.proposal.worldId} does not match world ${world.worldId}.`,
        );
      }
      if (input.proposal.baseWorldRevision !== world.revision) {
        return reject(
          `World revision advanced to ${world.revision} after proposal base ${input.proposal.baseWorldRevision}; the proposal is stale.`,
        );
      }
      if (input.proposal.tick > world.tick) {
        return reject(
          `Proposal tick ${input.proposal.tick} is ahead of world tick ${world.tick}.`,
        );
      }
      const allowlist = actorEvidenceAllowlist(
        assembly,
        input.proposal.actor,
      );
      const intentIssue = checkTopLevelIntentEvidence(
        input.proposal,
        allowlist.keys,
      );
      if (intentIssue) return reject(intentIssue);
      if (input.decision.decision === 'rejected') {
        return this.heavenRecord({
          proposal: input.proposal,
          decision: input.decision,
          decidedAtWorldRevision: world.revision,
        });
      }
      const program =
        input.decision.decision === 'approved'
          ? input.proposal.originalProgram
          : input.decision.revisedProgram;
      if (!program) {
        return reject('The verdict has no executable program.');
      }
      if (input.decision.decision === 'approved') {
        if (!sameWorldMutationProgram(program, input.proposal.originalProgram)) {
          return reject(
            'An approved verdict must preserve the original program unchanged.',
          );
        }
      } else if (
        sameWorldMutationProgram(program, input.proposal.originalProgram)
      ) {
        return reject(
          'A revised verdict must change the adjudicated program.',
        );
      }
      const programHash = hashWorldMutationProgram(program);
      if (
        input.decision.decision === 'approved' &&
        programHash !== input.proposal.originalProgramHash
      ) {
        return reject(
          'An approved verdict must preserve the original program hash.',
        );
      }
      const validation = validateWorldSimulationProgram({
        worldId: input.proposal.worldId,
        actor: input.proposal.actor,
        program,
        catalog: assembly.catalog,
        programHash,
        hasher: sha256ProgramHasher,
      });
      if (!validation.ok) {
        return reject(
          `The adjudicated program failed rules validation: ${validation.rejection.code}: ${validation.rejection.message}`,
        );
      }
      const strictProgramIssue = checkExecutableProgramEvidence(
        program,
        allowlist.keys,
      );
      if (strictProgramIssue) {
        return reject(
          `The adjudicated program cites evidence outside the actor's clipped knowledge: ${strictProgramIssue}`,
        );
      }
      const settledGrowthTicksByStock = await loadGrowthSettlementTicks(tx, {
        worldId: world.worldId,
        tick: world.tick,
        state: assembly.state,
        program,
      });
      const growth = evaluateGrowthSettlement({
        program,
        state: assembly.state,
        catalog: assembly.catalog,
        tick: world.tick,
        settledGrowthTicksByStock,
      });
      if (!growth.ok) {
        return reject(
          `The adjudicated program failed growth settlement: ${growth.code}: ${growth.message}`,
        );
      }
      const duplicateOriginal = await this.findExecutableVerdictForHash(
        tx,
        world.worldId,
        input.proposal.originalProgramHash,
      );
      if (
        duplicateOriginal &&
        duplicateOriginal.proposalId !== input.proposal.proposalId
      ) {
        return reject(
          `An executable verdict ${duplicateOriginal.verdictId} already exists for original program hash ${input.proposal.originalProgramHash}.`,
        );
      }
      if (input.decision.decision === 'revised') {
        const duplicateAdjudicated = await this.findExecutableVerdictForHash(
          tx,
          world.worldId,
          programHash,
        );
        if (
          duplicateAdjudicated &&
          duplicateAdjudicated.proposalId !== input.proposal.proposalId
        ) {
          return reject(
            `An executable verdict ${duplicateAdjudicated.verdictId} already exists for adjudicated program hash ${programHash}.`,
          );
        }
      }
      return this.heavenRecord({
        proposal: input.proposal,
        decision: input.decision,
        decidedAtWorldRevision: world.revision,
        adjudicatedProgram: program,
        adjudicatedProgramHash: programHash,
      });
    });

    try {
      return await this.persist(record);
    } catch (error) {
      if (
        error instanceof WorldSimulationConflictError &&
        record.verdict.decision !== 'rejected'
      ) {
        const existing = await getVerdictForProposal(
          this.db,
          record.verdict.proposalId,
        );
        if (existing) return { created: false, verdict: existing };
        const rejected = this.rulesRejectedRecord(
          input.proposal,
          record.decidedAtWorldRevision,
          'A duplicate executable adjudicated program hash could not be bound.',
        );
        return this.persist(rejected);
      }
      throw error;
    }
  }
}
