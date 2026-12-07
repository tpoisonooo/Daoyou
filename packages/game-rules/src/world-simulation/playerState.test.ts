import { describe, expect, it } from 'vitest';

import type { WorldActorRef } from '@daoyou/game-domain/world-simulation';

import { parseWorldSimulationCatalog } from './catalog.js';
import {
  WorldSimulationStateV1Schema,
  applyWorldSimulationDeltas,
  validateWorldSimulationState,
} from './state.js';
import {
  TEST_WORLD_ID,
  actors,
  cacheId,
  evidence,
  foothill,
  herbItem,
  makeCatalog,
  makeProgram,
  makeState,
  parseState,
  runTransition,
} from './test-helpers.js';
import { validateWorldSimulationProgram } from './validate.js';

const playerClaimantCache = {
  version: 1,
  worldId: TEST_WORLD_ID,
  cacheId,
  location: foothill,
  sourceActor: actors.changqi,
  items: [{ itemId: herbItem, quantity: '3' }],
  status: 'claimed',
  claimedBy: actors.player,
  revision: 1,
};

const playerRelation = {
  version: 1,
  worldId: TEST_WORLD_ID,
  npc: actors.ahe,
  player: actors.player,
  scores: { familiarity: 10, trust: 5, debt: 0, fear: 0 },
  revision: 1,
  evidenceRefs: [evidence.storyBeatMineBaishui],
};

function catalogIndex(input: unknown = makeCatalog()) {
  const parsed = parseWorldSimulationCatalog(input);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed;
}

function playerOwnedState(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return makeState({
    caches: [playerClaimantCache],
    relations: [playerRelation],
    ...overrides,
  });
}

function parseStateOrThrow(input: unknown) {
  return WorldSimulationStateV1Schema.parse(input);
}

describe('player protocol actors', () => {
  it('keeps content actor registration to faction, NPC and aggregate kinds', () => {
    const base = makeCatalog();
    const baseActors = base.actors as unknown[];
    expect(parseWorldSimulationCatalog(base).ok).toBe(true);
    expect(
      parseWorldSimulationCatalog(
        makeCatalog({ actors: [...baseActors, actors.player] }),
      ).ok,
    ).toBe(false);
    expect(
      parseWorldSimulationCatalog(
        makeCatalog({ actors: [...baseActors, actors.world] }),
      ).ok,
    ).toBe(false);
  });

  it('assembles player cache claims and relation players without catalog registration', () => {
    const state = parseStateOrThrow(playerOwnedState());
    expect(
      validateWorldSimulationState(state, catalogIndex().index),
    ).toBeNull();
  });

  it('accepts catalog and player actor kinds side by side', () => {
    const state = parseStateOrThrow(
      playerOwnedState({
        caches: [
          playerClaimantCache,
          {
            ...playerClaimantCache,
            cacheId: 'cache.changqi.reed-berth',
            claimedBy: actors.changqi,
          },
        ],
      }),
    );
    expect(
      validateWorldSimulationState(state, catalogIndex().index),
    ).toBeNull();
  });

  it('rejects non-UUID player identities in state and programs', () => {
    expect(
      WorldSimulationStateV1Schema.safeParse(
        playerOwnedState({
          caches: [
            {
              ...playerClaimantCache,
              claimedBy: { kind: 'player', id: 'not-a-uuid' },
            },
          ],
        }),
      ).success,
    ).toBe(false);
    expect(
      WorldSimulationStateV1Schema.safeParse(
        playerOwnedState({
          relations: [
            {
              ...playerRelation,
              player: { kind: 'player', id: 'not-a-uuid' },
            },
          ],
        }),
      ).success,
    ).toBe(false);

    const invalidClaim = validateWorldSimulationProgram({
      worldId: TEST_WORLD_ID,
      actor: actors.player,
      program: {
        version: 1,
        kind: 'world.mutation.program',
        ops: [
          {
            op: 'cache.claim',
            cacheId,
            expectedRevision: 0,
            claimant: { kind: 'player', id: 'not-a-uuid' },
          },
        ],
      },
      catalog: makeCatalog(),
    });
    expect(invalidClaim.ok).toBe(false);
    if (!invalidClaim.ok) {
      expect(invalidClaim.rejection.code).toBe('invalid_program');
    }

    const invalidActor = runTransition({
      actor: { kind: 'player', id: 'not-a-uuid' } as WorldActorRef,
      program: makeProgram([
        { op: 'assert.worldRevision', expectedRevision: 7 },
      ]),
    });
    expect(invalidActor.ok).toBe(false);
    if (!invalidActor.ok) {
      expect(invalidActor.code).toBe('unknown_actor');
    }
  });

  it('preserves catalog registration for NPC, faction, aggregate and world identities', () => {
    const { index } = catalogIndex();
    const cases: Array<[Record<string, unknown>, string]> = [
      [
        playerOwnedState({
          caches: [
            {
              ...playerClaimantCache,
              claimedBy: { kind: 'faction', id: 'ghost' },
            },
          ],
        }),
        'unknown claimant',
      ],
      [
        playerOwnedState({
          caches: [{ ...playerClaimantCache, sourceActor: actors.player }],
        }),
        'unknown source actor',
      ],
      [
        playerOwnedState({
          relations: [{ ...playerRelation, npc: { kind: 'npc', id: 'ghost' } }],
        }),
        'unknown NPC',
      ],
      [
        playerOwnedState({
          schedules: [
            {
              version: 1,
              worldId: TEST_WORLD_ID,
              scheduleId: 'schedule.player-owned',
              dueTick: 120,
              actor: actors.player,
              intent: {
                summary: '玩家日程。',
                rationale: '第一版不允许玩家拥有世界日程。',
                knowledgeRefs: [evidence.storyBeatMineBaishui],
              },
              createdRevision: 7,
            },
          ],
        }),
        'unknown actor',
      ],
      [
        playerOwnedState({
          ledger: [
            {
              version: 1,
              endpoint: {
                resourceId: 'herb.baijie-root',
                account: { kind: 'actor', actor: actors.player },
              },
              amount: '1',
            },
          ],
        }),
        'unknown actor',
      ],
      [
        playerOwnedState({
          ledger: [
            {
              version: 1,
              endpoint: {
                resourceId: 'herb.baijie-root',
                account: {
                  kind: 'actor',
                  actor: { kind: 'world', id: 'world.other' },
                },
              },
              amount: '1',
            },
          ],
        }),
        'references another world actor',
      ],
      [
        playerOwnedState({
          cohorts: [
            {
              version: 1,
              worldId: TEST_WORLD_ID,
              cohort: {
                cohortId: 'ghost-carried',
                actor: { kind: 'aggregate', id: 'ghost' },
                location: foothill,
              },
              resourceId: 'population.baishui-town',
              size: '1',
              capacity: '1',
              revision: 1,
            },
          ],
        }),
        'unknown aggregate actor',
      ],
    ];
    for (const [input, message] of cases) {
      const rejection = validateWorldSimulationState(
        parseStateOrThrow(input),
        index,
      );
      expect(rejection).not.toBeNull();
      if (rejection) expect(rejection.message).toContain(message);
    }
  });

  it('keeps player actors out of world schedule ownership', () => {
    const result = validateWorldSimulationProgram({
      worldId: TEST_WORLD_ID,
      actor: actors.player,
      program: makeProgram([
        {
          op: 'schedule.create',
          scheduleId: 'schedule.player-owned',
          dueTick: 120,
          actor: actors.player,
          intent: {
            summary: '玩家日程。',
            rationale: '第一版不允许玩家拥有世界日程。',
            knowledgeRefs: [evidence.playerSearch],
          },
        },
      ]),
      catalog: makeCatalog(),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.rejection.code).toBe('unauthorized_actor');
    }
  });

  it('keeps reducer deltas with player claims and relations assembly-valid', () => {
    const created = runTransition({
      actor: actors.changqi,
      program: makeProgram([
        {
          op: 'cache.create',
          cacheId,
          location: foothill,
          sourceActor: actors.changqi,
          items: [{ itemId: herbItem, quantity: '3' }],
        },
      ]),
    });
    if (!created.ok) throw new Error(created.message);
    const afterCreate = applyWorldSimulationDeltas(
      parseState(makeState()),
      created.stateDeltas,
    );

    const claimed = runTransition({
      actor: actors.player,
      program: makeProgram([
        {
          op: 'cache.claim',
          cacheId,
          expectedRevision: 0,
          claimant: actors.player,
        },
      ]),
      state: afterCreate,
    });
    if (!claimed.ok) throw new Error(claimed.message);
    const afterClaim = applyWorldSimulationDeltas(
      afterCreate,
      claimed.stateDeltas,
    );

    const related = runTransition({
      actor: actors.ahe,
      program: makeProgram([
        {
          op: 'relation.upsert',
          npc: actors.ahe,
          player: actors.player,
          expectedRevision: 0,
          scores: { familiarity: 10, trust: 5, debt: 0, fear: 0 },
          evidenceRefs: [evidence.storyBeatMineBaishui],
        },
      ]),
      state: afterClaim,
    });
    if (!related.ok) throw new Error(related.message);
    const afterRelation = applyWorldSimulationDeltas(
      afterClaim,
      related.stateDeltas,
    );

    expect(afterRelation.caches[0]?.claimedBy).toEqual(actors.player);
    expect(afterRelation.relations[0]?.player).toEqual(actors.player);
    expect(
      validateWorldSimulationState(afterRelation, catalogIndex().index),
    ).toBeNull();
  });
});
