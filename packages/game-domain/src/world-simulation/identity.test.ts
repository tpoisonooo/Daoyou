import { describe, expect, it } from 'vitest';

import {
  WorldActorRefSchema,
  WorldLocationRefSchema,
  WorldRevisionSchema,
  WorldWorldIdSchema,
  sameWorldLocation,
  worldActorKey,
  worldLocationKey,
} from './identity.js';

const foothillPavilion = {
  kind: 'area',
  areaId: 'TN_YUE_01',
  placeId: 'foothill-pavilion',
} as const;

const villageFerry = {
  kind: 'area',
  areaId: 'TN_MINE_VALLEY',
  placeId: 'village-ferry',
} as const;

describe('world location identity', () => {
  it('uses composite area identities instead of bare place ids', () => {
    expect(WorldLocationRefSchema.parse(foothillPavilion)).toEqual(
      foothillPavilion,
    );
    expect(
      WorldLocationRefSchema.parse({ kind: 'node', nodeId: 'TN_YUE_01' }),
    ).toEqual({ kind: 'node', nodeId: 'TN_YUE_01' });
    expect(worldLocationKey(foothillPavilion)).toBe(
      'area/TN_YUE_01/foothill-pavilion',
    );
    expect(worldLocationKey(villageFerry)).toBe(
      'area/TN_MINE_VALLEY/village-ferry',
    );
    expect(worldLocationKey({ kind: 'node', nodeId: 'TN_YUE_01' })).toBe(
      'node/TN_YUE_01',
    );
    expect(
      sameWorldLocation(foothillPavilion, {
        ...foothillPavilion,
      }),
    ).toBe(true);
    expect(sameWorldLocation(foothillPavilion, villageFerry)).toBe(false);
  });

  it('rejects bare place references and unknown location shapes', () => {
    for (const invalid of [
      { placeId: 'foothill-pavilion' },
      {
        kind: 'place',
        areaId: 'TN_YUE_01',
        placeId: 'foothill-pavilion',
      },
      { kind: 'area', areaId: 'TN_YUE_01' },
      {
        kind: 'area',
        areaId: 'TN_YUE_01',
        placeId: 'foothill-pavilion',
        nodeId: 'TN_YUE_01',
      },
      { kind: 'node', nodeId: 'TN YUE' },
      { kind: 'node', nodeId: '' },
    ]) {
      expect(() => WorldLocationRefSchema.parse(invalid)).toThrow();
    }
  });
});

describe('world actor identity', () => {
  it('discriminates faction, npc, aggregate, player and world actors', () => {
    const playerId = '2f0c4b7a-0d1e-4a6f-8b2c-9d3e5f607182';
    expect(
      WorldActorRefSchema.parse({ kind: 'faction', id: 'wanqiao' }),
    ).toEqual({ kind: 'faction', id: 'wanqiao' });
    expect(WorldActorRefSchema.parse({ kind: 'npc', id: 'ahe' })).toEqual({
      kind: 'npc',
      id: 'ahe',
    });
    expect(
      WorldActorRefSchema.parse({
        kind: 'aggregate',
        id: 'baishui-town-populace',
      }),
    ).toEqual({ kind: 'aggregate', id: 'baishui-town-populace' });
    expect(WorldActorRefSchema.parse({ kind: 'player', id: playerId })).toEqual(
      { kind: 'player', id: playerId },
    );
    expect(
      WorldActorRefSchema.parse({ kind: 'world', id: 'world.main' }),
    ).toEqual({ kind: 'world', id: 'world.main' });
    expect(worldActorKey({ kind: 'faction', id: 'wanqiao' })).toBe(
      'faction:wanqiao',
    );
  });

  it('rejects unknown kinds, non-uuid players and extra fields', () => {
    for (const invalid of [
      { kind: 'beast', id: 'ahe' },
      { kind: 'player', id: 'not-a-uuid' },
      { kind: 'faction', id: 'wan qiao' },
      { kind: 'faction', id: 'wanqiao', name: '万窍山' },
    ]) {
      expect(() => WorldActorRefSchema.parse(invalid)).toThrow();
    }
  });
});

describe('world revision identity', () => {
  it('accepts canonical world ids and non-negative safe revisions', () => {
    expect(WorldWorldIdSchema.parse('world.main')).toBe('world.main');
    expect(WorldRevisionSchema.parse(0)).toBe(0);
    expect(WorldRevisionSchema.parse(Number.MAX_SAFE_INTEGER)).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });

  it('rejects malformed world ids and invalid revisions', () => {
    for (const invalid of ['main', 'world.', 'World.main', 'world.']) {
      expect(() => WorldWorldIdSchema.parse(invalid)).toThrow();
    }
    for (const invalid of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => WorldRevisionSchema.parse(invalid)).toThrow();
    }
  });
});
