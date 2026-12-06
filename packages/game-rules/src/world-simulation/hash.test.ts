import { describe, expect, it } from 'vitest';

import {
  verifyWorldMutationProgramHash,
  verifyWorldTransitionVerdict,
} from './hash.js';
import {
  HERB,
  TEST_WORLD_ID,
  actors,
  foothill,
  makeProgram,
  programHash,
  testHasher,
} from './test-helpers.js';

const originalProgram = makeProgram([
  { op: 'assert.worldRevision', expectedRevision: 7 },
]);
const revisedProgram = makeProgram([
  { op: 'assert.worldRevision', expectedRevision: 7 },
  {
    op: 'stock.grow',
    stock: { location: foothill, resourceId: HERB },
    growthRuleId: 'growth.baijie-root.spring.foothill',
    amount: '2',
  },
]);
const originalHash = programHash(originalProgram);
const revisedHash = programHash(revisedProgram);
const proposalId = '11111111-1111-4111-8111-111111111111';
const verdictId = '22222222-2222-4222-8222-222222222222';

function makeProposal(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    kind: 'world.transition.proposed',
    proposalId,
    worldId: TEST_WORLD_ID,
    tick: 100,
    baseWorldRevision: 7,
    actor: actors.wanqiao,
    intent: {
      summary: '在白水渡采药',
      rationale: '渡口仍有存量。',
      knowledgeRefs: [],
    },
    originalProgram,
    originalProgramHash: originalHash,
    idempotencyKey: 'wanqiao:proposal:001',
    createdAt: '2026-12-06T08:00:00.000+08:00',
    ...overrides,
  };
}

function makeVerdict(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    kind: 'world.transition.verdict',
    verdictId,
    proposalId,
    worldId: TEST_WORLD_ID,
    originalProgramHash: originalHash,
    decision: 'approved',
    rationale: '程序与现实一致。',
    changes: [],
    adjudicatedProgram: originalProgram,
    adjudicatedProgramHash: originalHash,
    ...overrides,
  };
}

describe('host-facing program hash verification', () => {
  it('accepts a matching canonical hash', () => {
    const result = verifyWorldMutationProgramHash({
      program: originalProgram,
      expectedHash: originalHash,
      hasher: testHasher,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.hash).toBe(originalHash);
  });

  it('rejects a mismatched hash', () => {
    const result = verifyWorldMutationProgramHash({
      program: originalProgram,
      expectedHash: revisedHash,
      hasher: testHasher,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.rejection.code).toBe('hash_mismatch');
  });

  it('rejects malformed expected hashes and malformed hasher output', () => {
    const malformed = verifyWorldMutationProgramHash({
      program: originalProgram,
      expectedHash: 'not-a-hash' as never,
      hasher: testHasher,
    });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.rejection.code).toBe('hash_invalid');

    const badOutput = verifyWorldMutationProgramHash({
      program: originalProgram,
      expectedHash: originalHash,
      hasher: () => 'sha256:not-hex',
    });
    expect(badOutput.ok).toBe(false);
    if (!badOutput.ok) {
      expect(badOutput.rejection.code).toBe('hash_provider_invalid');
    }

    const thrown = verifyWorldMutationProgramHash({
      program: originalProgram,
      expectedHash: originalHash,
      hasher: () => {
        throw new Error('boom');
      },
    });
    expect(thrown.ok).toBe(false);
    if (!thrown.ok) {
      expect(thrown.rejection.code).toBe('hash_provider_invalid');
    }
  });
});

describe('original versus adjudicated transition verification', () => {
  it('returns the original program for an approved verdict', () => {
    const result = verifyWorldTransitionVerdict({
      proposal: makeProposal(),
      verdict: makeVerdict(),
      hasher: testHasher,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || !result.executable)
      throw new Error('expected executable');
    expect(result.decision).toBe('approved');
    expect(result.program).toEqual(originalProgram);
    expect(result.programHash).toBe(originalHash);
  });

  it('returns only the adjudicated program for a revised verdict', () => {
    const result = verifyWorldTransitionVerdict({
      proposal: makeProposal(),
      verdict: makeVerdict({
        decision: 'revised',
        adjudicatedProgram: revisedProgram,
        adjudicatedProgramHash: revisedHash,
        changes: [
          {
            kind: 'added',
            summary: '限制生长量',
            originalOpIndices: [],
            adjudicatedOpIndices: [1],
          },
        ],
      }),
      hasher: testHasher,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || !result.executable)
      throw new Error('expected executable');
    expect(result.decision).toBe('revised');
    expect(result.program).toEqual(revisedProgram);
    expect(result.programHash).toBe(revisedHash);
    expect(result.verdict.originalProgramHash).toBe(originalHash);
  });

  it('reports a rejected verdict without any program', () => {
    const result = verifyWorldTransitionVerdict({
      proposal: makeProposal(),
      verdict: makeVerdict({
        decision: 'rejected',
        changes: [],
        adjudicatedProgram: undefined,
        adjudicatedProgramHash: undefined,
      }),
      hasher: testHasher,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected a rejection verdict');
    expect(result.executable).toBe(false);
    expect(result.decision).toBe('rejected');
  });

  it('rejects a tampered proposal hash', () => {
    const result = verifyWorldTransitionVerdict({
      proposal: makeProposal({ originalProgramHash: revisedHash }),
      verdict: makeVerdict(),
      hasher: testHasher,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.rejection.code).toBe('hash_mismatch');
  });

  it('rejects a verdict that references another original hash', () => {
    const result = verifyWorldTransitionVerdict({
      proposal: makeProposal(),
      verdict: makeVerdict({
        originalProgramHash: revisedHash,
        adjudicatedProgramHash: revisedHash,
      }),
      hasher: testHasher,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.rejection.code).toBe('hash_mismatch');
  });

  it('rejects a verdict for another proposal', () => {
    const result = verifyWorldTransitionVerdict({
      proposal: makeProposal(),
      verdict: makeVerdict({
        proposalId: '33333333-3333-4333-8333-333333333333',
      }),
      hasher: testHasher,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.rejection.code).toBe('invalid_transition');
  });

  it('does not accept a revised program under the approved original hash', () => {
    const result = verifyWorldTransitionVerdict({
      proposal: makeProposal(),
      verdict: makeVerdict({
        adjudicatedProgram: revisedProgram,
        adjudicatedProgramHash: originalHash,
      }),
      hasher: testHasher,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.rejection.code).toBe('hash_mismatch');
  });

  it('does not accept an unchanged program under a revised hash', () => {
    const result = verifyWorldTransitionVerdict({
      proposal: makeProposal(),
      verdict: makeVerdict({
        decision: 'revised',
        adjudicatedProgram: originalProgram,
        adjudicatedProgramHash: revisedHash,
        changes: [
          {
            kind: 'replaced',
            summary: '未真正改写',
            originalOpIndices: [0],
            adjudicatedOpIndices: [0, 1],
          },
        ],
      }),
      hasher: testHasher,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.rejection.code).toBe('hash_mismatch');
  });
});
