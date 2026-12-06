import {
  WorldMutationProgramV1Schema,
  worldMutationProgramHashInput,
  type WorldActorRef,
  type WorldMutationProgramV1,
  type WorldProgramHash,
  type WorldResourceKindV1,
} from '@daoyou/game-domain/world-simulation';

import {
  applyWorldSimulationTransition,
  type WorldSimulationResultV1,
} from './apply.js';
import type { WorldProgramHasher } from './hash.js';
import {
  WorldSimulationStateV1Schema,
  type WorldSimulationStateV1,
} from './state.js';
import type { WorldSimulationBudgetsV1 } from './validate.js';

export const TEST_WORLD_ID = 'world.baishui';
export const TEST_PLAYER_ID = '2f0c4b7a-0d1e-4a6f-8b2c-9d3e5f607182';
export const HERB = 'herb.baijie-root';
export const POPULATION = 'population.baishui-town';
export const SAND = 'material.river-sand';

export const foothill = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'foothill-pavilion',
} as const;
export const ferry = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-ferry',
} as const;
export const town = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'baishui-town',
} as const;

export const actors = {
  world: { kind: 'world', id: TEST_WORLD_ID },
  wanqiao: { kind: 'faction', id: 'wanqiao' },
  huangfeng: { kind: 'faction', id: 'huangfeng' },
  ahe: { kind: 'npc', id: 'ahe' },
  changqi: { kind: 'npc', id: 'changqi' },
  populace: { kind: 'aggregate', id: 'baishui-town-populace' },
  player: { kind: 'player', id: TEST_PLAYER_ID },
} as const satisfies Record<string, WorldActorRef>;

export const cacheId = 'cache.changqi.foothill-slope';
export const herbItem = 'story.herb.ningxi-root';
export const tallyItem = 'world.item.pharmacy-tally';
export const knifeItem = 'world.item.gatherer-knife';

const seedHash = `sha256:${'c'.repeat(64)}`;

export function testHasher(canonicalJson: string): string {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < canonicalJson.length; index += 1) {
    hash ^= BigInt(canonicalJson.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  const segment = hash.toString(16).padStart(16, '0');
  return `sha256:${segment.repeat(4)}`;
}

export function programHash(program: WorldMutationProgramV1): WorldProgramHash {
  return testHasher(worldMutationProgramHashInput(program)) as WorldProgramHash;
}

export function makeProgram(ops: unknown[]): WorldMutationProgramV1 {
  return WorldMutationProgramV1Schema.parse({
    version: 1,
    kind: 'world.mutation.program',
    ops,
  });
}

export const herbResource: WorldResourceKindV1 = {
  version: 1,
  resourceId: HERB,
  displayName: '白节根',
  accounting: 'renewable',
  unit: '份',
  divisible: false,
  stackable: true,
  transferable: true,
  naturallyGrowing: true,
  destructible: true,
  maxAmount: '10000',
};

export const populationResource: WorldResourceKindV1 = {
  version: 1,
  resourceId: POPULATION,
  displayName: '白水镇民',
  accounting: 'capacity',
  unit: '人',
  divisible: false,
  stackable: false,
  transferable: false,
  naturallyGrowing: true,
  destructible: false,
  maxAmount: '1000',
};

export const sandResource: WorldResourceKindV1 = {
  version: 1,
  resourceId: SAND,
  displayName: '河沙',
  accounting: 'conserved',
  unit: '份',
  divisible: false,
  stackable: true,
  transferable: true,
  naturallyGrowing: false,
  destructible: false,
  maxAmount: '10000',
};

export function makeStoryProtection(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    version: 1,
    protectedActors: [actors.ahe],
    nonClaimantActors: [actors.ahe],
    silentLocations: [],
    ...overrides,
  };
}

export const evidence = {
  storyBeatMineDeparture: { source: 'story-beat', refId: 'mine-departure' },
  storyBeatMineBaishui: { source: 'story-beat', refId: 'mine-baishui' },
  aheDeath: { source: 'observation', refId: 'obs.changqi-death' },
  aheAppliedDeath: { source: 'applied-fact', refId: 'fact.changqi-death' },
  wanqiaoPatrol: { source: 'observation', refId: 'obs.liupo-patrol' },
  huangfengRoundup: { source: 'observation', refId: 'obs.rounded-up' },
  populaceDeath: { source: 'applied-fact', refId: 'fact.changqi-death' },
  playerSearch: { source: 'observation', refId: 'obs.player-search' },
  changqiDebt: { source: 'observation', refId: 'obs.changqi-debt' },
} as const;

export function makeCatalog(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    version: 1,
    worldId: TEST_WORLD_ID,
    resources: [herbResource, populationResource, sandResource],
    growthRules: [
      {
        version: 1,
        growthRuleId: 'growth.baijie-root.spring.foothill',
        resourceId: HERB,
        location: foothill,
        amountPerWorldDay: '2',
        maxAmountPerApplication: '30',
      },
      {
        version: 1,
        growthRuleId: 'growth.baijie-root.spring.ferry',
        resourceId: HERB,
        location: ferry,
        amountPerWorldDay: '10',
        maxAmountPerApplication: '60',
      },
      {
        version: 1,
        growthRuleId: 'growth.baijie-root.dormant.foothill',
        resourceId: HERB,
        location: foothill,
        amountPerWorldDay: '0',
        maxAmountPerApplication: '1',
      },
    ],
    locations: [foothill, ferry, town],
    actors: [
      actors.wanqiao,
      actors.huangfeng,
      actors.ahe,
      actors.changqi,
      actors.populace,
      actors.player,
    ],
    escrows: ['escrow.baishui-ferry'],
    externals: [
      'external.baishui-town-consumption',
      'external.huangfeng-tax',
      'external.wanqiao-order',
      'external.spoilage',
    ],
    items: [herbItem, tallyItem, knifeItem],
    storyProtection: makeStoryProtection(),
    knownEvidenceByActor: {
      'npc:ahe': [
        evidence.storyBeatMineDeparture,
        evidence.storyBeatMineBaishui,
        evidence.aheDeath,
        evidence.aheAppliedDeath,
      ],
      'npc:changqi': [evidence.changqiDebt],
      'faction:wanqiao': [evidence.wanqiaoPatrol],
      'faction:huangfeng': [evidence.huangfengRoundup],
      'aggregate:baishui-town-populace': [evidence.populaceDeath],
      [`player:${TEST_PLAYER_ID}`]: [evidence.playerSearch],
      [`world:${TEST_WORLD_ID}`]: [],
    },
    stewardedLocationsByActor: {
      'faction:wanqiao': [foothill],
      'faction:huangfeng': [ferry],
      'aggregate:baishui-town-populace': [town],
    },
    ...overrides,
  };
}

export function makeState(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    version: 1,
    world: {
      version: 1,
      worldId: TEST_WORLD_ID,
      revision: 7,
      tick: 100,
      seedVersion: 1,
      seedHash,
    },
    stocks: [
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        stock: { location: foothill, resourceId: HERB },
        amount: '18',
        capacity: '40',
        revision: 2,
        lastSettledTick: 90,
      },
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        stock: { location: ferry, resourceId: HERB },
        amount: '72',
        capacity: '150',
        revision: 3,
        lastSettledTick: 90,
      },
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        stock: { location: town, resourceId: HERB },
        amount: '18',
        capacity: '60',
        revision: 1,
        lastSettledTick: 100,
      },
    ],
    cohorts: [
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        cohort: {
          cohortId: 'baishui-town.residents',
          actor: actors.populace,
          location: town,
        },
        resourceId: POPULATION,
        size: '220',
        capacity: '260',
        revision: 4,
      },
    ],
    caches: [],
    npcStates: [
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        npc: actors.ahe,
        status: 'active',
        location: foothill,
        revision: 1,
      },
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        npc: actors.changqi,
        status: 'active',
        location: foothill,
        revision: 1,
      },
    ],
    relations: [],
    doctrines: [
      {
        version: 1,
        worldId: TEST_WORLD_ID,
        npc: actors.ahe,
        revisionId: 'doctrine.ahe.v1',
        doctrineRef: 'doctrine.ahe',
        evidenceRefs: [evidence.storyBeatMineDeparture],
        summary: '船到人安，不接夜渡。',
        worldRevision: 6,
      },
    ],
    schedules: [],
    ledger: [
      {
        version: 1,
        endpoint: {
          resourceId: HERB,
          account: { kind: 'actor', actor: actors.wanqiao },
        },
        amount: '10',
      },
      {
        version: 1,
        endpoint: {
          resourceId: HERB,
          account: { kind: 'actor', actor: actors.huangfeng },
        },
        amount: '5',
      },
    ],
    ...overrides,
  };
}

export function parseState(input: unknown): WorldSimulationStateV1 {
  return WorldSimulationStateV1Schema.parse(input);
}

export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

export function noRandomSource(): { nextUint32: () => number } {
  return {
    nextUint32: () => {
      throw new Error('First-slice rules must not draw randomness');
    },
  };
}

export function runTransition(input: {
  actor: WorldActorRef;
  program: WorldMutationProgramV1;
  state?: unknown;
  catalog?: unknown;
  tick?: number;
  expectedWorldRevision?: number;
  budgets?: WorldSimulationBudgetsV1;
}): WorldSimulationResultV1 {
  const state = input.state ?? makeState();
  const catalog = input.catalog ?? makeCatalog();
  const program = WorldMutationProgramV1Schema.parse(input.program);
  const parsedState = WorldSimulationStateV1Schema.parse(state);
  return applyWorldSimulationTransition({
    worldId: TEST_WORLD_ID,
    actor: input.actor,
    program,
    programHash: programHash(program),
    hasher: testHasher,
    expectedWorldRevision:
      input.expectedWorldRevision ?? parsedState.world.revision,
    tick: input.tick ?? parsedState.world.tick + 1,
    state,
    catalog,
    randomness: noRandomSource(),
    budgets: input.budgets,
  });
}

export const hasher: WorldProgramHasher = testHasher;
