import { describe, expect, it } from 'vitest';

import {
  WORLD_APPLIED_FACT_REF_KINDS,
  WORLD_SIMULATION_APPLIED_FACT_SUBJECT,
  WORLD_SIMULATION_CONTRACT_VERSION,
  WORLD_SIMULATION_DESTINATIONS,
  WORLD_SIMULATION_MAX_COMPACT_FACT_REFS,
  WORLD_SIMULATION_MAX_PROGRAM_WIRE_BYTES,
  WORLD_SIMULATION_MESSAGE_DEFINITIONS,
  WORLD_SIMULATION_WAKE_SUBJECT,
  WorldAppliedFactRefV1Schema,
  WorldSimulationSnapshotV1Schema,
  WorldSimulationWakeV1Schema,
  WorldTransitionApplicationReceiptV1Schema,
  WorldTransitionProposalStatusV1Schema,
  WorldTransitionProposalSubmissionV1Schema,
  WorldTransitionRecordSnapshotV1Schema,
  WorldTransitionVerdictRecordV1Schema,
  parseWorldAppliedFactPublished,
  parseWorldSimulationSnapshot,
  parseWorldSimulationWake,
  parseWorldTransitionApplicationReceipt,
  parseWorldTransitionProposalStatus,
  parseWorldTransitionProposalSubmission,
  parseWorldTransitionRecordSnapshot,
  parseWorldTransitionVerdictRecord,
} from '../public/world-simulation.js';

const FERRY = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-ferry',
} as const;
const TOWN = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-town',
} as const;
const FOOTHILL = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'foothill-pavilion',
} as const;

const WORLD_ID = 'world.baishui';
const HERB = 'herb.baijie-root';
const PROPOSAL_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_PROPOSAL_ID = '12111111-1111-4111-8111-111111111111';
const VERDICT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_VERDICT_ID = '23222222-2222-4222-8222-222222222222';
const RECEIPT_ID = '33333333-3333-4333-8333-333333333333';
const STALE_RECEIPT_ID = '44444444-4444-4444-8444-444444444444';
const WAKE_ID = '55555555-5555-4555-8555-555555555555';
const EVENT_ID = '66666666-6666-4666-8666-666666666666';
const LEDGER_ID = '77777777-7777-4777-8777-777777777777';
const ORIGINAL_HASH = `sha256:${'a'.repeat(64)}`;
const REVISED_HASH = `sha256:${'b'.repeat(64)}`;
const SEED_HASH = `sha256:${'c'.repeat(64)}`;
const AT = '2026-12-06T08:00:00.000+08:00';

const originalProgram = {
  version: 1,
  kind: 'world.mutation.program',
  ops: [{ op: 'assert.worldRevision', expectedRevision: 5 }],
};

const revisedProgram = {
  version: 1,
  kind: 'world.mutation.program',
  ops: [
    { op: 'assert.worldRevision', expectedRevision: 5 },
    {
      op: 'stock.grow',
      stock: { location: FERRY, resourceId: HERB },
      growthRuleId: 'growth.baijie-root.spring',
      amount: '10',
    },
  ],
};

function makeOversizedProgram(opCount = 23) {
  return {
    version: 1,
    kind: 'world.mutation.program',
    ops: Array.from({ length: opCount }, (_, index) => ({
      op: 'schedule.create' as const,
      scheduleId: `schedule.oversized.${index}`,
      dueTick: 120 + index,
      actor: { kind: 'faction' as const, id: 'wanqiao' },
      intent: {
        summary: '长'.repeat(500),
        rationale: '因'.repeat(2000),
        knowledgeRefs: Array.from({ length: 32 }, (_, refIndex) => ({
          source: 'observation' as const,
          refId: `obs.${index}.${refIndex}.${'x'.repeat(80)}`,
        })),
      },
    })),
  };
}

const proposal = {
  version: 1,
  kind: 'world.transition.proposed',
  proposalId: PROPOSAL_ID,
  worldId: WORLD_ID,
  tick: 100,
  baseWorldRevision: 5,
  actor: { kind: 'faction', id: 'wanqiao' },
  intent: {
    summary: '在白水渡补种白节根',
    rationale: '渡口库存低于季节均值。',
    knowledgeRefs: [{ source: 'observation', refId: 'obs.baishui-ferry' }],
  },
  originalProgram,
  originalProgramHash: ORIGINAL_HASH,
  idempotencyKey: 'wanqiao:proposal:001',
  createdAt: AT,
};

const approvedVerdict = {
  version: 1,
  kind: 'world.transition.verdict',
  verdictId: VERDICT_ID,
  proposalId: PROPOSAL_ID,
  worldId: WORLD_ID,
  originalProgramHash: ORIGINAL_HASH,
  decision: 'approved',
  rationale: '程序符合世界状态。',
  changes: [],
  adjudicatedProgram: originalProgram,
  adjudicatedProgramHash: ORIGINAL_HASH,
};

const revisedVerdict = {
  ...approvedVerdict,
  decision: 'revised',
  rationale: '允许补种，但把增量降为十份。',
  changes: [
    {
      kind: 'replaced',
      summary: '降低生长增量',
      originalOpIndices: [0],
      adjudicatedOpIndices: [0],
    },
  ],
  adjudicatedProgram: revisedProgram,
  adjudicatedProgramHash: REVISED_HASH,
};

const rejectedVerdict = {
  version: 1,
  kind: 'world.transition.verdict',
  verdictId: VERDICT_ID,
  proposalId: PROPOSAL_ID,
  worldId: WORLD_ID,
  originalProgramHash: ORIGINAL_HASH,
  decision: 'rejected',
  rationale: '当前季节没有可用的生长规则证据。',
  changes: [],
};

const applied = {
  version: 1,
  kind: 'world.transition.applied',
  proposalId: PROPOSAL_ID,
  verdictId: VERDICT_ID,
  worldId: WORLD_ID,
  originalProgramHash: ORIGINAL_HASH,
  adjudicatedProgramHash: REVISED_HASH,
  fromWorldRevision: 5,
  toWorldRevision: 6,
  tick: 101,
  facts: [
    {
      kind: 'stock.grown',
      stock: { location: FERRY, resourceId: HERB },
      amount: '10',
      amountAfter: '25',
    },
  ],
  ledgerRefs: [{ entryId: LEDGER_ID }],
};

const appliedReceipt = {
  version: 1,
  kind: 'world.transition.application.receipt',
  status: 'applied',
  receiptId: RECEIPT_ID,
  appliedAt: AT,
  applied,
};

const staleReceipt = {
  version: 1,
  kind: 'world.transition.application.receipt',
  status: 'stale',
  receiptId: STALE_RECEIPT_ID,
  observedAt: AT,
  worldId: WORLD_ID,
  proposalId: PROPOSAL_ID,
  verdictId: VERDICT_ID,
  originalProgramHash: ORIGINAL_HASH,
  adjudicatedProgramHash: REVISED_HASH,
  expectedWorldRevision: 5,
  actualWorldRevision: 6,
  reason: '世界版本已前移，拒绝部分执行。',
};

const approvedVerdictRecord = {
  version: 1,
  kind: 'world.transition.verdict.record',
  decidedBy: 'rules',
  decidedAt: AT,
  decidedAtWorldRevision: 5,
  verdict: approvedVerdict,
};

const revisedVerdictRecord = {
  version: 1,
  kind: 'world.transition.verdict.record',
  decidedBy: 'heaven',
  decidedAt: AT,
  decidedAtWorldRevision: 5,
  verdict: revisedVerdict,
};

const worldState = {
  version: 1,
  worldId: WORLD_ID,
  revision: 6,
  tick: 101,
  seedVersion: 1,
  seedHash: SEED_HASH,
};

const stock = {
  version: 1,
  worldId: WORLD_ID,
  stock: { location: FERRY, resourceId: HERB },
  amount: '25',
  capacity: '40',
  revision: 2,
  lastSettledTick: 100,
};

const population = {
  version: 1,
  worldId: WORLD_ID,
  cohort: {
    cohortId: 'baishui-town.residents',
    actor: { kind: 'aggregate', id: 'baishui-town-populace' },
    location: TOWN,
  },
  resourceId: 'population.residents',
  size: '219',
  capacity: '260',
  revision: 1,
};

const cache = {
  version: 1,
  worldId: WORLD_ID,
  cacheId: 'cache.changqi.foothill-slope',
  location: FOOTHILL,
  sourceActor: { kind: 'npc', id: 'changqi' },
  items: [{ itemId: 'story.herb.ningxi-root', quantity: '3' }],
  status: 'available',
  revision: 1,
};

const npc = {
  version: 1,
  worldId: WORLD_ID,
  npc: { kind: 'npc', id: 'changqi' },
  status: 'dead',
  location: FOOTHILL,
  revision: 2,
};

const worldSnapshot = {
  version: 1,
  kind: 'world.simulation.snapshot',
  worldId: WORLD_ID,
  world: worldState,
  stocks: [stock],
  populations: [population],
  caches: [cache],
  npcs: [npc],
  generatedAt: AT,
};

const transitionSnapshot = {
  version: 1,
  kind: 'world.transition.record.snapshot',
  worldId: WORLD_ID,
  currentWorldRevision: 6,
  currentWorldTick: 101,
  generatedAt: AT,
  proposal,
  verdict: revisedVerdictRecord,
  application: appliedReceipt,
};

const appliedFactPublication = {
  version: 1,
  kind: 'world.transition.applied-fact.published',
  eventId: EVENT_ID,
  subject: WORLD_SIMULATION_APPLIED_FACT_SUBJECT,
  worldId: WORLD_ID,
  proposalId: PROPOSAL_ID,
  verdictId: VERDICT_ID,
  originalProgramHash: ORIGINAL_HASH,
  adjudicatedProgramHash: REVISED_HASH,
  fromWorldRevision: 5,
  toWorldRevision: 6,
  tick: 101,
  occurredAt: AT,
  factCount: 1,
  ledgerCount: 1,
  refsTruncated: false,
  factRefs: [
    {
      kind: 'stock.grown',
      ref: 'area/TN_YUE_01/baishui-ferry#herb.baijie-root',
    },
  ],
};

const wake = {
  version: 1,
  kind: 'world.simulation.wake',
  wakeId: WAKE_ID,
  subject: WORLD_SIMULATION_WAKE_SUBJECT,
  worldId: WORLD_ID,
  worldRevision: 6,
  reason: 'application.pending',
  proposalId: PROPOSAL_ID,
  verdictId: VERDICT_ID,
  observedAt: AT,
};

function expectSchemaFailure(
  schema: { safeParse: (input: unknown) => { success: boolean } },
  input: unknown,
): void {
  expect(schema.safeParse(input).success).toBe(false);
}

describe('world simulation subjects', () => {
  it('keeps destinations and published definitions aligned', () => {
    expect(WORLD_SIMULATION_CONTRACT_VERSION).toBe(1);
    expect(WORLD_SIMULATION_DESTINATIONS.appliedFact).toBe(
      WORLD_SIMULATION_APPLIED_FACT_SUBJECT,
    );
    expect(WORLD_SIMULATION_DESTINATIONS.wake).toBe(
      WORLD_SIMULATION_WAKE_SUBJECT,
    );
    expect(
      WORLD_SIMULATION_MESSAGE_DEFINITIONS[
        'world.transition.applied-fact.published'
      ],
    ).toEqual({
      version: 1,
      subject: WORLD_SIMULATION_APPLIED_FACT_SUBJECT,
    });
    expect(
      WORLD_SIMULATION_MESSAGE_DEFINITIONS['world.simulation.wake'],
    ).toEqual({ version: 1, subject: WORLD_SIMULATION_WAKE_SUBJECT });
    expect(WORLD_APPLIED_FACT_REF_KINDS).toHaveLength(13);
    expect(
      WorldAppliedFactRefV1Schema.parse({
        kind: 'stock.grown',
        ref: 'area/TN_YUE_01/baishui-ferry#herb.baijie-root',
      }).kind,
    ).toBe('stock.grown');
    expect(
      WorldAppliedFactRefV1Schema.parse({
        kind: 'npc.moved',
        ref: 'npc:ahe',
      }).kind,
    ).toBe('npc.moved');
    expect(
      WorldAppliedFactRefV1Schema.parse({
        kind: 'npc.terminated',
        ref: 'npc:changqi',
      }).kind,
    ).toBe('npc.terminated');
    expect(
      WorldAppliedFactRefV1Schema.parse({
        kind: 'cache.decayed',
        ref: 'cache.changqi.foothill-slope',
      }).kind,
    ).toBe('cache.decayed');
    expect(
      WorldAppliedFactRefV1Schema.parse({
        kind: 'activity.observed',
        ref: 'activity.baishui-town.dawn-ferry',
      }).kind,
    ).toBe('activity.observed');
  });
});

describe('world transition proposal submission', () => {
  it('preserves the original program and hash exactly as submitted', () => {
    const submission = parseWorldTransitionProposalSubmission({
      version: 1,
      kind: 'world.transition.proposal.submission',
      proposal,
    });

    expect(submission.proposal.originalProgramHash).toBe(ORIGINAL_HASH);
    expect(submission.proposal.originalProgram).toEqual(originalProgram);
    expect(submission.proposal.baseWorldRevision).toBe(5);
  });

  it('rejects version, kind, unknown fields and malformed revisions', () => {
    const submission = {
      version: 1,
      kind: 'world.transition.proposal.submission',
      proposal,
    };

    for (const invalid of [
      { ...submission, version: 2 },
      { ...submission, kind: 'world.transition.proposed' },
      { ...submission, extra: true },
      {
        ...submission,
        proposal: { ...proposal, originalProgramHash: 'a'.repeat(64) },
      },
      { ...submission, proposal: { ...proposal, baseWorldRevision: -1 } },
      { ...submission, proposal: { ...proposal, baseWorldRevision: 1.5 } },
      { ...submission, proposal: { ...proposal, extra: true } },
      { ...submission, proposal: { ...proposal, createdAt: 'not-a-date' } },
    ]) {
      expectSchemaFailure(WorldTransitionProposalSubmissionV1Schema, invalid);
    }
  });
});

describe('world transition proposal status', () => {
  const status = {
    version: 1,
    kind: 'world.transition.proposal.status',
    worldId: WORLD_ID,
    proposalId: PROPOSAL_ID,
    baseWorldRevision: 5,
    worldRevision: 5,
    originalProgramHash: ORIGINAL_HASH,
    updatedAt: AT,
  };

  it('accepts pending, adjudicated, applied, rejected and stale states', () => {
    const valid = [
      { ...status, status: 'pending' },
      {
        ...status,
        status: 'adjudicated',
        verdictId: VERDICT_ID,
        decision: 'approved',
        adjudicatedProgramHash: ORIGINAL_HASH,
      },
      {
        ...status,
        status: 'applied',
        worldRevision: 6,
        verdictId: VERDICT_ID,
        decision: 'revised',
        adjudicatedProgramHash: REVISED_HASH,
      },
      {
        ...status,
        status: 'rejected',
        verdictId: VERDICT_ID,
        decision: 'rejected',
      },
      {
        ...status,
        status: 'stale',
        worldRevision: 6,
        reason: '世界版本已前移',
      },
      {
        ...status,
        status: 'stale',
        worldRevision: 6,
        verdictId: VERDICT_ID,
        decision: 'approved',
        adjudicatedProgramHash: ORIGINAL_HASH,
        reason: '裁决后世界版本已前移',
      },
    ];

    for (const input of valid) {
      expect(parseWorldTransitionProposalStatus(input).status).toBe(
        (input as { status: string }).status,
      );
    }
  });

  it('rejects verdict fields that contradict the lifecycle state', () => {
    for (const invalid of [
      { ...status, status: 'pending', verdictId: VERDICT_ID },
      {
        ...status,
        status: 'rejected',
        verdictId: VERDICT_ID,
        decision: 'rejected',
        adjudicatedProgramHash: REVISED_HASH,
      },
      {
        ...status,
        status: 'adjudicated',
        decision: 'approved',
        adjudicatedProgramHash: ORIGINAL_HASH,
      },
      {
        ...status,
        status: 'adjudicated',
        verdictId: VERDICT_ID,
        decision: 'approved',
        adjudicatedProgramHash: REVISED_HASH,
      },
      {
        ...status,
        status: 'adjudicated',
        verdictId: VERDICT_ID,
        decision: 'revised',
        adjudicatedProgramHash: ORIGINAL_HASH,
      },
      {
        ...status,
        status: 'applied',
        verdictId: VERDICT_ID,
        decision: 'revised',
        adjudicatedProgramHash: REVISED_HASH,
      },
      {
        ...status,
        status: 'stale',
        worldRevision: 6,
        verdictId: VERDICT_ID,
      },
      { ...status, status: 'stale', worldRevision: 6 },
      { ...status, status: 'unknown' },
      { ...status, status: 'pending', worldRevision: 4 },
      { ...status, status: 'pending', extra: true },
    ]) {
      expectSchemaFailure(WorldTransitionProposalStatusV1Schema, invalid);
    }
  });

  it('requires an advanced world revision for stale statuses with and without a verdict', () => {
    const staleWithoutVerdict = {
      ...status,
      status: 'stale',
      reason: '世界版本已前移',
    };
    const staleWithVerdict = {
      ...status,
      status: 'stale',
      verdictId: VERDICT_ID,
      decision: 'approved',
      adjudicatedProgramHash: ORIGINAL_HASH,
      reason: '裁决后世界版本已前移',
    };

    expectSchemaFailure(
      WorldTransitionProposalStatusV1Schema,
      staleWithoutVerdict,
    );
    expectSchemaFailure(
      WorldTransitionProposalStatusV1Schema,
      staleWithVerdict,
    );
  });
});

describe('world transition verdict records', () => {
  it('keeps original and Heaven-revised adjudicated programs separate', () => {
    const approved = parseWorldTransitionVerdictRecord(approvedVerdictRecord);
    expect(approved.verdict.originalProgramHash).toBe(ORIGINAL_HASH);
    expect(approved.verdict.adjudicatedProgramHash).toBe(ORIGINAL_HASH);

    const revised = parseWorldTransitionVerdictRecord(revisedVerdictRecord);
    expect(revised.decidedBy).toBe('heaven');
    expect(revised.verdict.originalProgramHash).toBe(ORIGINAL_HASH);
    expect(revised.verdict.adjudicatedProgramHash).toBe(REVISED_HASH);
    expect(revised.verdict.adjudicatedProgram).toEqual(revisedProgram);
    expect(revised.verdict.changes).toHaveLength(1);
  });

  it('rejects rule revisions, malformed hashes and illegal verdict shapes', () => {
    for (const invalid of [
      { ...revisedVerdictRecord, decidedBy: 'rules' },
      { ...revisedVerdictRecord, extra: true },
      {
        ...approvedVerdictRecord,
        verdict: {
          ...approvedVerdict,
          originalProgramHash: 'sha256:bad',
        },
      },
      { ...approvedVerdictRecord, decidedAtWorldRevision: -1 },
      {
        ...approvedVerdictRecord,
        verdict: {
          ...approvedVerdict,
          adjudicatedProgramHash: REVISED_HASH,
        },
      },
      {
        ...approvedVerdictRecord,
        verdict: {
          ...approvedVerdict,
          changes: [
            {
              kind: 'replaced',
              summary: '不应有差异',
              originalOpIndices: [0],
              adjudicatedOpIndices: [0],
            },
          ],
        },
      },
    ]) {
      expectSchemaFailure(WorldTransitionVerdictRecordV1Schema, invalid);
    }
  });

  it('rejects an adjudicated program just over the 256 KiB wire bound', () => {
    const adjudicatedProgram = makeOversizedProgram();
    const record = {
      ...revisedVerdictRecord,
      verdict: {
        ...revisedVerdict,
        adjudicatedProgram,
        adjudicatedProgramHash: REVISED_HASH,
      },
    };
    const bytes = new TextEncoder().encode(
      JSON.stringify(adjudicatedProgram),
    ).byteLength;

    expect(bytes).toBeGreaterThan(WORLD_SIMULATION_MAX_PROGRAM_WIRE_BYTES);
    expect(bytes).toBeLessThan(
      WORLD_SIMULATION_MAX_PROGRAM_WIRE_BYTES + 16 * 1024,
    );
    expect(WorldTransitionVerdictRecordV1Schema.safeParse(record).success).toBe(
      true,
    );
    expect(() => parseWorldTransitionVerdictRecord(record)).toThrow(
      /exceeds the 262144 byte limit/,
    );
  });
});

describe('world transition application receipts', () => {
  it('binds applied receipts to both hashes and one world revision step', () => {
    const receipt = parseWorldTransitionApplicationReceipt(appliedReceipt);
    expect(receipt.status).toBe('applied');
    if (receipt.status !== 'applied') return;

    expect(receipt.applied.originalProgramHash).toBe(ORIGINAL_HASH);
    expect(receipt.applied.adjudicatedProgramHash).toBe(REVISED_HASH);
    expect(receipt.applied.fromWorldRevision).toBe(5);
    expect(receipt.applied.toWorldRevision).toBe(6);
    expect(receipt.applied.facts[0]).toMatchObject({ amount: '10' });
  });

  it('keeps bigint amounts as JSON-safe strings', () => {
    expectSchemaFailure(WorldTransitionApplicationReceiptV1Schema, {
      ...appliedReceipt,
      applied: {
        ...applied,
        facts: [{ ...applied.facts[0], amount: 10 }],
      },
    });
  });

  it('records stale receipts only when the observed revision advanced', () => {
    const receipt = parseWorldTransitionApplicationReceipt(staleReceipt);
    expect(receipt.status).toBe('stale');
    if (receipt.status !== 'stale') return;
    expect(receipt.expectedWorldRevision).toBe(5);
    expect(receipt.actualWorldRevision).toBe(6);
  });

  it('rejects non-sequential applications, equal stale revisions and extra fields', () => {
    for (const invalid of [
      {
        ...appliedReceipt,
        applied: { ...applied, toWorldRevision: 7 },
      },
      {
        ...appliedReceipt,
        applied: { ...applied, fromWorldRevision: -1 },
      },
      { ...appliedReceipt, extra: true },
      {
        ...appliedReceipt,
        applied: { ...applied, adjudicatedProgramHash: 'sha256:bad' },
      },
      { ...staleReceipt, actualWorldRevision: 5 },
      {
        ...staleReceipt,
        expectedWorldRevision: 6,
        actualWorldRevision: 5,
      },
      { ...staleReceipt, extra: true },
    ]) {
      expectSchemaFailure(WorldTransitionApplicationReceiptV1Schema, invalid);
    }
  });
});

describe('compact applied fact publication', () => {
  it('publishes compact references with revision and hash identity', () => {
    const message = parseWorldAppliedFactPublished(appliedFactPublication);
    expect(message.factCount).toBe(1);
    expect(message.factRefs).toEqual([
      {
        kind: 'stock.grown',
        ref: 'area/TN_YUE_01/baishui-ferry#herb.baijie-root',
      },
    ]);
    expect(message.originalProgramHash).toBe(ORIGINAL_HASH);
    expect(message.adjudicatedProgramHash).toBe(REVISED_HASH);
    expect(message.toWorldRevision).toBe(message.fromWorldRevision + 1);
  });

  it('publishes an npc.moved compact reference by actor key', () => {
    const message = parseWorldAppliedFactPublished({
      ...appliedFactPublication,
      factRefs: [{ kind: 'npc.moved', ref: 'npc:ahe' }],
    });
    expect(message.factRefs).toEqual([{ kind: 'npc.moved', ref: 'npc:ahe' }]);
    expect(() =>
      parseWorldAppliedFactPublished({
        ...appliedFactPublication,
        factRefs: [{ kind: 'npc.moved', ref: 'bad ref' }],
      }),
    ).toThrow();
  });

  it('publishes a stock.settled compact reference by stock key', () => {
    const ref = 'area/TN_YUE_01/baishui-ferry#herb.baijie-root';
    const message = parseWorldAppliedFactPublished({
      ...appliedFactPublication,
      factRefs: [{ kind: 'stock.settled', ref }],
    });
    expect(message.factRefs).toEqual([{ kind: 'stock.settled', ref }]);
  });

  it('truncates references at the cap while keeping the total count', () => {
    const factRefs = Array.from(
      { length: WORLD_SIMULATION_MAX_COMPACT_FACT_REFS },
      (_, index) => ({ kind: 'stock.grown' as const, ref: `stock/${index}` }),
    );
    const message = parseWorldAppliedFactPublished({
      ...appliedFactPublication,
      factCount: 65,
      ledgerCount: 65,
      factRefs,
      refsTruncated: true,
    });

    expect(message.factCount).toBe(65);
    expect(message.factRefs).toHaveLength(64);
    expect(message.refsTruncated).toBe(true);
  });

  it('rejects subject drift, full programs and malformed compact bounds', () => {
    expect(() =>
      parseWorldAppliedFactPublished({
        ...appliedFactPublication,
        subject: 'daoyou.world-simulation.wrong.v1',
      }),
    ).toThrow('世界模拟消息定义不匹配');
    expect(() =>
      parseWorldAppliedFactPublished({
        ...appliedFactPublication,
        version: 2,
      }),
    ).toThrow('世界模拟消息定义不匹配');

    for (const invalid of [
      { ...appliedFactPublication, originalProgram },
      { ...appliedFactPublication, factRefs: [], factCount: 1 },
      { ...appliedFactPublication, refsTruncated: true },
      { ...appliedFactPublication, toWorldRevision: 7 },
      { ...appliedFactPublication, originalProgramHash: 'sha256:bad' },
      { ...appliedFactPublication, fromWorldRevision: -1 },
      { ...appliedFactPublication, factCount: 257 },
      {
        ...appliedFactPublication,
        factRefs: [{ kind: 'sql.execute', ref: 'world.drop' }],
      },
      {
        ...appliedFactPublication,
        factRefs: [{ kind: 'stock.grown', ref: 'bad ref' }],
      },
      {
        ...appliedFactPublication,
        factRefs: [{ kind: 'stock.grown', ref: 'x'.repeat(193) }],
      },
      { ...appliedFactPublication, extra: true },
    ]) {
      expectSchemaFailure(
        // Reuse the parser so subject/size guards stay covered as well.
        {
          safeParse: (input: unknown) => {
            try {
              parseWorldAppliedFactPublished(input);
              return { success: true };
            } catch {
              return { success: false };
            }
          },
        },
        invalid,
      );
    }
  });
});

describe('world simulation wake signals', () => {
  it.each([
    {
      reason: 'proposal.pending',
      proposalId: PROPOSAL_ID,
      verdictId: undefined,
    },
    {
      reason: 'verdict.recorded',
      proposalId: PROPOSAL_ID,
      verdictId: VERDICT_ID,
    },
    {
      reason: 'application.pending',
      proposalId: PROPOSAL_ID,
      verdictId: VERDICT_ID,
    },
    { reason: 'world.advanced' },
  ] as const)('accepts $reason wakes', (change) => {
    const message = parseWorldSimulationWake({ ...wake, ...change });
    expect(message.reason).toBe(change.reason);
  });

  it('rejects reason-specific identity gaps and subject drift', () => {
    for (const invalid of [
      { ...wake, reason: 'proposal.pending', proposalId: undefined },
      { ...wake, reason: 'proposal.pending' },
      { ...wake, reason: 'verdict.recorded', verdictId: undefined },
      { ...wake, reason: 'application.pending', proposalId: undefined },
      { ...wake, worldRevision: -1 },
      { ...wake, extra: true },
    ]) {
      expectSchemaFailure(WorldSimulationWakeV1Schema, invalid);
    }

    expect(() =>
      parseWorldSimulationWake({
        ...wake,
        subject: 'daoyou.world-simulation.wrong.v1',
      }),
    ).toThrow('世界模拟消息定义不匹配');
    expect(() => parseWorldSimulationWake({ ...wake, version: 2 })).toThrow(
      '世界模拟消息定义不匹配',
    );
  });
});

describe('world simulation read snapshots', () => {
  it('reads one consistent world snapshot with JSON-safe amounts', () => {
    const snapshot = parseWorldSimulationSnapshot(worldSnapshot);
    expect(snapshot.world.revision).toBe(6);
    expect(snapshot.stocks[0]?.amount).toBe('25');
    expect(snapshot.populations[0]?.size).toBe('219');
    expect(snapshot.caches[0]?.cacheId).toBe('cache.changqi.foothill-slope');
    expect(snapshot.npcs[0]?.npc.id).toBe('changqi');
  });

  it('rejects cross-world and duplicate snapshot rows', () => {
    const tooManyStocks = Array.from({ length: 257 }, (_, index) => ({
      ...stock,
      stock: { ...stock.stock, resourceId: `herb.${index}` },
    }));

    for (const invalid of [
      { ...worldSnapshot, worldId: 'world.other' },
      { ...worldSnapshot, stocks: [stock, stock] },
      { ...worldSnapshot, populations: [population, population] },
      { ...worldSnapshot, caches: [cache, cache] },
      { ...worldSnapshot, npcs: [npc, npc] },
      { ...worldSnapshot, stocks: [{ ...stock, worldId: 'world.other' }] },
      { ...worldSnapshot, stocks: tooManyStocks },
      { ...worldSnapshot, world: { ...worldState, revision: -1 } },
      { ...worldSnapshot, extra: true },
    ]) {
      expectSchemaFailure(WorldSimulationSnapshotV1Schema, invalid);
    }
  });

  it('rejects a stock settled after the world tick', () => {
    expectSchemaFailure(WorldSimulationSnapshotV1Schema, {
      ...worldSnapshot,
      stocks: [{ ...stock, lastSettledTick: 102 }],
    });
  });

  it('reads revised and approved verdicts with aligned receipts', () => {
    const revised = parseWorldTransitionRecordSnapshot(transitionSnapshot);
    expect(revised.proposal.originalProgramHash).toBe(ORIGINAL_HASH);
    expect(revised.verdict?.verdict.adjudicatedProgramHash).toBe(REVISED_HASH);
    expect(revised.application?.status).toBe('applied');

    const approved = parseWorldTransitionRecordSnapshot({
      ...transitionSnapshot,
      verdict: approvedVerdictRecord,
      application: { ...staleReceipt, adjudicatedProgramHash: ORIGINAL_HASH },
    });
    expect(approved.verdict?.verdict.decision).toBe('approved');
    expect(approved.application?.status).toBe('stale');
  });

  it('rejects a stale receipt bound to another world', () => {
    expectSchemaFailure(WorldTransitionRecordSnapshotV1Schema, {
      ...transitionSnapshot,
      application: { ...staleReceipt, worldId: 'world.other' },
    });
  });

  it('rejects an applied tick newer than the snapshot tick', () => {
    expectSchemaFailure(WorldTransitionRecordSnapshotV1Schema, {
      ...transitionSnapshot,
      application: {
        ...appliedReceipt,
        applied: { ...applied, tick: 102 },
      },
    });
  });

  it('rejects nested programs just over the 256 KiB wire bound', () => {
    const oversizedProgram = makeOversizedProgram();
    const oversizedProposal = {
      ...transitionSnapshot,
      proposal: { ...proposal, originalProgram: oversizedProgram },
    };
    const oversizedAdjudication = {
      ...transitionSnapshot,
      verdict: {
        ...revisedVerdictRecord,
        verdict: {
          ...revisedVerdict,
          adjudicatedProgram: oversizedProgram,
          adjudicatedProgramHash: REVISED_HASH,
        },
      },
    };

    expect(
      WorldTransitionRecordSnapshotV1Schema.safeParse(oversizedProposal)
        .success,
    ).toBe(true);
    expect(() => parseWorldTransitionRecordSnapshot(oversizedProposal)).toThrow(
      /exceeds the 262144 byte limit/,
    );
    expect(
      WorldTransitionRecordSnapshotV1Schema.safeParse(oversizedAdjudication)
        .success,
    ).toBe(true);
    expect(() =>
      parseWorldTransitionRecordSnapshot(oversizedAdjudication),
    ).toThrow(/exceeds the 262144 byte limit/);
  });

  it('rejects an applied receipt decided at a later revision than its start', () => {
    expectSchemaFailure(WorldTransitionRecordSnapshotV1Schema, {
      ...transitionSnapshot,
      verdict: {
        ...revisedVerdictRecord,
        decidedAtWorldRevision: 6,
      },
    });
  });

  it('allows a stale receipt when the verdict was decided after the proposal base', () => {
    const snapshot = parseWorldTransitionRecordSnapshot({
      ...transitionSnapshot,
      verdict: {
        ...revisedVerdictRecord,
        decidedAtWorldRevision: 6,
      },
      application: staleReceipt,
    });

    expect(snapshot.application?.status).toBe('stale');
    expect(snapshot.verdict?.decidedAtWorldRevision).toBe(6);
  });

  it('rejects a stale receipt observed before the verdict decision revision', () => {
    const inverted = {
      ...transitionSnapshot,
      currentWorldRevision: 7,
      verdict: {
        ...revisedVerdictRecord,
        decidedAtWorldRevision: 7,
      },
      application: staleReceipt,
    };

    expectSchemaFailure(WorldTransitionRecordSnapshotV1Schema, inverted);
    expect(() => parseWorldTransitionRecordSnapshot(inverted)).toThrow();
  });

  it('rejects proposal, hash, verdict and revision identity drift', () => {
    const forgedApprovedVerdict = {
      ...approvedVerdict,
      adjudicatedProgram: revisedProgram,
      adjudicatedProgramHash: ORIGINAL_HASH,
    };
    const forgedRevisedVerdict = {
      ...revisedVerdict,
      adjudicatedProgram: originalProgram,
    };

    for (const invalid of [
      {
        ...transitionSnapshot,
        proposal: { ...proposal, originalProgramHash: REVISED_HASH },
      },
      {
        ...transitionSnapshot,
        currentWorldTick: 99,
      },
      {
        ...transitionSnapshot,
        verdict: {
          ...revisedVerdictRecord,
          verdict: {
            ...revisedVerdict,
            proposalId: OTHER_PROPOSAL_ID,
          },
        },
      },
      {
        ...transitionSnapshot,
        verdict: {
          ...revisedVerdictRecord,
          verdict: {
            ...revisedVerdict,
            originalProgramHash: REVISED_HASH,
          },
        },
      },
      {
        ...transitionSnapshot,
        verdict: {
          ...revisedVerdictRecord,
          decidedAtWorldRevision: 4,
        },
      },
      {
        ...transitionSnapshot,
        verdict: {
          ...revisedVerdictRecord,
          decidedAtWorldRevision: 7,
        },
      },
      {
        ...transitionSnapshot,
        application: {
          ...appliedReceipt,
          applied: { ...applied, fromWorldRevision: 4 },
        },
      },
      {
        ...transitionSnapshot,
        application: {
          ...appliedReceipt,
          applied: { ...applied, toWorldRevision: 7 },
        },
      },
      {
        ...transitionSnapshot,
        application: {
          ...appliedReceipt,
          applied: { ...applied, verdictId: OTHER_VERDICT_ID },
        },
      },
      {
        ...transitionSnapshot,
        application: {
          ...appliedReceipt,
          applied: { ...applied, originalProgramHash: REVISED_HASH },
        },
      },
      {
        ...transitionSnapshot,
        application: { ...staleReceipt, expectedWorldRevision: 4 },
      },
      {
        ...transitionSnapshot,
        verdict: approvedVerdictRecord,
        application: appliedReceipt,
      },
      {
        ...transitionSnapshot,
        verdict: undefined,
        application: appliedReceipt,
      },
      {
        ...transitionSnapshot,
        verdict: { ...approvedVerdictRecord, verdict: rejectedVerdict },
        application: appliedReceipt,
      },
      {
        ...transitionSnapshot,
        verdict: {
          ...approvedVerdictRecord,
          verdict: forgedApprovedVerdict,
        },
        application: undefined,
      },
      {
        ...transitionSnapshot,
        verdict: {
          ...revisedVerdictRecord,
          verdict: forgedRevisedVerdict,
        },
        application: undefined,
      },
      { ...transitionSnapshot, extra: true },
    ]) {
      expectSchemaFailure(WorldTransitionRecordSnapshotV1Schema, invalid);
    }
  });
});
