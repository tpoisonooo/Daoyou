import { describe, expect, it } from 'vitest';

import { worldMutationProgramsEqual } from './canonical.js';
import type { WorldMutationProgramV1 } from './program.js';
import {
  WorldIdempotencyKeySchema,
  WorldProgramChangeSchema,
  WorldTransitionAppliedV1Schema,
  WorldTransitionProposalV1Schema,
  WorldTransitionVerdictV1Schema,
} from './transition.js';

const ferry = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-ferry',
} as const;

const originalProgram = {
  version: 1,
  kind: 'world.mutation.program',
  ops: [{ op: 'assert.worldRevision', expectedRevision: 5 }],
} satisfies WorldMutationProgramV1;

const revisedProgram = {
  version: 1,
  kind: 'world.mutation.program',
  ops: [
    { op: 'assert.worldRevision', expectedRevision: 5 },
    {
      op: 'stock.grow',
      stock: { location: ferry, resourceId: 'herb.baishui' },
      growthRuleId: 'growth.baishui-reed',
      amount: '30',
    },
  ],
} satisfies WorldMutationProgramV1;

const originalHash = `sha256:${'a'.repeat(64)}`;
const revisedHash = `sha256:${'b'.repeat(64)}`;
const proposalId = '11111111-1111-4111-8111-111111111111';
const verdictId = '22222222-2222-4222-8222-222222222222';
const ledgerEntryId = '33333333-3333-4333-8333-333333333333';
const playerId = '2f0c4b7a-0d1e-4a6f-8b2c-9d3e5f607182';

const proposal = {
  version: 1,
  kind: 'world.transition.proposed',
  proposalId,
  worldId: 'world.main',
  tick: 100,
  baseWorldRevision: 5,
  actor: { kind: 'faction', id: 'wanqiao' },
  intent: {
    summary: '在白水渡催生芦苇药草',
    rationale: '渡口本月没有采集记录。',
    knowledgeRefs: [{ source: 'observation', refId: 'obs.baishui-ferry' }],
  },
  originalProgram,
  originalProgramHash: originalHash,
  idempotencyKey: 'wanqiao:proposal:001',
  createdAt: '2026-12-06T08:00:00.000+08:00',
};

function makeVerdict(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    kind: 'world.transition.verdict',
    verdictId,
    proposalId,
    worldId: 'world.main',
    originalProgramHash: originalHash,
    decision: 'approved',
    rationale: '程序与现实一致。',
    changes: [],
    adjudicatedProgram: originalProgram,
    adjudicatedProgramHash: originalHash,
    ...overrides,
  };
}

function makeRejectedVerdict(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    kind: 'world.transition.verdict',
    verdictId,
    proposalId,
    worldId: 'world.main',
    originalProgramHash: originalHash,
    decision: 'rejected',
    rationale: '前置依据不足。',
    changes: [],
    ...overrides,
  };
}

const grownFact = {
  kind: 'stock.grown',
  stock: { location: ferry, resourceId: 'herb.baishui' },
  amount: '10',
  amountAfter: '20',
};

const applied = {
  version: 1,
  kind: 'world.transition.applied',
  proposalId,
  verdictId,
  worldId: 'world.main',
  originalProgramHash: originalHash,
  adjudicatedProgramHash: revisedHash,
  fromWorldRevision: 5,
  toWorldRevision: 6,
  tick: 101,
  facts: [grownFact],
  ledgerRefs: [{ entryId: ledgerEntryId }],
};

describe('world transition proposal', () => {
  it('keeps the original program and hash exactly as submitted', () => {
    const parsed = WorldTransitionProposalV1Schema.parse(proposal);
    expect(parsed.originalProgramHash).toBe(originalHash);
    expect(parsed.baseWorldRevision).toBe(5);
    expect(parsed.originalProgram).toEqual(originalProgram);
    expect(
      worldMutationProgramsEqual(parsed.originalProgram, originalProgram),
    ).toBe(true);
  });

  it('rejects world actors, extra fields, malformed hashes and stale revisions', () => {
    for (const invalid of [
      { ...proposal, actor: { kind: 'world', id: 'world.main' } },
      { ...proposal, extra: true },
      { ...proposal, originalProgramHash: 'a'.repeat(64) },
      { ...proposal, originalProgramHash: `sha256:${'A'.repeat(64)}` },
      { ...proposal, baseWorldRevision: -1 },
      { ...proposal, baseWorldRevision: 1.5 },
      { ...proposal, idempotencyKey: '' },
      { ...proposal, idempotencyKey: 'has space' },
    ]) {
      expect(() => WorldTransitionProposalV1Schema.parse(invalid)).toThrow();
    }
    expect(WorldIdempotencyKeySchema.parse('wanqiao:proposal:001')).toBe(
      'wanqiao:proposal:001',
    );
  });
});

describe('world transition verdict', () => {
  it('keeps the adjudicated program separate from the original proposal', () => {
    const parsedProposal = WorldTransitionProposalV1Schema.parse(proposal);
    const approved = WorldTransitionVerdictV1Schema.parse(makeVerdict());
    expect(approved.decision).toBe('approved');
    expect(approved.adjudicatedProgram).not.toBe(originalProgram);
    expect(approved.adjudicatedProgramHash).toBe(originalHash);
    expect(
      worldMutationProgramsEqual(
        approved.adjudicatedProgram ?? originalProgram,
        parsedProposal.originalProgram,
      ),
    ).toBe(true);

    const revised = WorldTransitionVerdictV1Schema.parse(
      makeVerdict({
        decision: 'revised',
        adjudicatedProgram: revisedProgram,
        adjudicatedProgramHash: revisedHash,
        rationale: '批准增长，但把增量从 30 调整为 20。',
        changes: [
          {
            kind: 'replaced',
            summary: '降低药草增量',
            originalOpIndices: [1],
            adjudicatedOpIndices: [1],
          },
        ],
      }),
    );
    expect(parsedProposal.originalProgramHash).toBe(originalHash);
    expect(
      worldMutationProgramsEqual(
        parsedProposal.originalProgram,
        approved.adjudicatedProgram ?? originalProgram,
      ),
    ).toBe(true);
    expect(
      worldMutationProgramsEqual(
        parsedProposal.originalProgram,
        revised.adjudicatedProgram ?? revisedProgram,
      ),
    ).toBe(false);
  });

  it('enforces approved, revised and rejected verdict consistency', () => {
    expect(() =>
      WorldTransitionVerdictV1Schema.parse(
        makeVerdict({ adjudicatedProgramHash: revisedHash }),
      ),
    ).toThrow();
    expect(() =>
      WorldTransitionVerdictV1Schema.parse(
        makeVerdict({
          changes: [
            {
              kind: 'replaced',
              summary: '不应有差异',
              originalOpIndices: [0],
              adjudicatedOpIndices: [0],
            },
          ],
        }),
      ),
    ).toThrow();
    expect(() =>
      WorldTransitionVerdictV1Schema.parse(
        makeVerdict({
          decision: 'revised',
          adjudicatedProgram: revisedProgram,
          adjudicatedProgramHash: originalHash,
          changes: [
            {
              kind: 'replaced',
              summary: '差异',
              originalOpIndices: [1],
              adjudicatedOpIndices: [1],
            },
          ],
        }),
      ),
    ).toThrow();
    expect(() =>
      WorldTransitionVerdictV1Schema.parse(
        makeVerdict({
          decision: 'revised',
          adjudicatedProgram: revisedProgram,
          adjudicatedProgramHash: revisedHash,
        }),
      ),
    ).toThrow();
    expect(() =>
      WorldTransitionVerdictV1Schema.parse(
        makeRejectedVerdict({ decision: 'unknown' }),
      ),
    ).toThrow();
    expect(() =>
      WorldTransitionVerdictV1Schema.parse(
        makeRejectedVerdict({ adjudicatedProgram: originalProgram }),
      ),
    ).toThrow();
    expect(() =>
      WorldTransitionVerdictV1Schema.parse(
        makeRejectedVerdict({
          changes: [
            {
              kind: 'removed',
              summary: '删除',
              originalOpIndices: [0],
              adjudicatedOpIndices: [],
            },
          ],
        }),
      ),
    ).toThrow();
    expect(
      WorldTransitionVerdictV1Schema.parse(makeRejectedVerdict()).decision,
    ).toBe('rejected');
  });

  it('requires bounded, ordered and kind-consistent program changes', () => {
    expect(
      WorldProgramChangeSchema.parse({
        kind: 'added',
        summary: '新增增长步骤',
        originalOpIndices: [],
        adjudicatedOpIndices: [1],
      }).kind,
    ).toBe('added');
    expect(
      WorldProgramChangeSchema.parse({
        kind: 'removed',
        summary: '移除旧步骤',
        originalOpIndices: [0],
        adjudicatedOpIndices: [],
      }).kind,
    ).toBe('removed');
    expect(
      WorldProgramChangeSchema.parse({
        kind: 'replaced',
        summary: '替换步骤',
        originalOpIndices: [0],
        adjudicatedOpIndices: [0],
      }).kind,
    ).toBe('replaced');
    for (const invalid of [
      {
        kind: 'added',
        summary: '错误引用',
        originalOpIndices: [0],
        adjudicatedOpIndices: [1],
      },
      {
        kind: 'removed',
        summary: '错误引用',
        originalOpIndices: [0],
        adjudicatedOpIndices: [1],
      },
      {
        kind: 'replaced',
        summary: '单边引用',
        originalOpIndices: [],
        adjudicatedOpIndices: [1],
      },
      {
        kind: 'replaced',
        summary: '乱序引用',
        originalOpIndices: [2, 1],
        adjudicatedOpIndices: [1, 2],
      },
      {
        kind: 'replaced',
        summary: '重复引用',
        originalOpIndices: [1, 1],
        adjudicatedOpIndices: [1],
      },
    ]) {
      expect(() => WorldProgramChangeSchema.parse(invalid)).toThrow();
    }
  });
});

describe('world transition application receipt', () => {
  it('binds both program hashes and one world revision step', () => {
    const parsed = WorldTransitionAppliedV1Schema.parse(applied);
    expect(parsed.originalProgramHash).toBe(originalHash);
    expect(parsed.adjudicatedProgramHash).toBe(revisedHash);
    expect(parsed.fromWorldRevision).toBe(5);
    expect(parsed.toWorldRevision).toBe(6);
    expect(parsed.facts).toEqual([grownFact]);
  });

  it('rejects non-sequential, negative or malformed receipts', () => {
    for (const invalid of [
      { ...applied, toWorldRevision: 7 },
      { ...applied, toWorldRevision: 5 },
      { ...applied, fromWorldRevision: -1 },
      { ...applied, extra: true },
      { ...applied, originalProgramHash: 'sha256:bad' },
      { ...applied, verdictId: 'not-a-uuid' },
      { ...applied, ledgerRefs: [{ entryId: 'ledger-1' }] },
      { ...applied, facts: [{ kind: 'stock.grown', amount: '10' }] },
    ]) {
      expect(() => WorldTransitionAppliedV1Schema.parse(invalid)).toThrow();
    }
  });

  it('accepts an empty fact list for assertion-only programs', () => {
    expect(
      WorldTransitionAppliedV1Schema.parse({ ...applied, facts: [] }).facts,
    ).toEqual([]);
  });
});
