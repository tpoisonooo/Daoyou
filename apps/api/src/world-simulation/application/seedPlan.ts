import {
  BAISHUI_SCHEDULE_HANDLERS,
  WORLD_SIMULATION_INITIAL_REVISION,
  WORLD_SIMULATION_SEED_HASH,
  WORLD_SIMULATION_SEED_HASH_INPUT,
  WORLD_SIMULATION_SEED_METADATA,
  WORLD_SIMULATION_SEED_PAYLOAD,
  WORLD_SIMULATION_SEED_STATE,
  WORLD_SIMULATION_SEED_VERSION,
  WORLD_SIMULATION_WORLD_ID,
  type WorldDoctrineSeedV1,
  type WorldFactionSeedV1,
  type WorldNpcSeedV1,
  type WorldScheduleSeedV1,
} from '@daoyou/game-content/world-simulation';
import {
  WORLD_SIMULATION_TICKS_PER_DAY,
  WorldDoctrineRevisionV1Schema,
  WorldLocationRefSchema,
  WorldStateV1Schema,
  worldLocationKey,
  type WorldActorRef,
  type WorldDoctrineRevisionV1,
  type WorldLocationRef,
  type WorldLocationStockV1,
  type WorldNpcStateV1,
  type WorldPopulationCohortV1,
  type WorldResourceKindV1,
  type WorldStateV1,
  type WorldTransitionIntent,
} from '@daoyou/game-domain/world-simulation';
import type { WorldActorSeedInput } from '@server/lib/repositories/world-simulation/actorRepository.js';
import { WorldSimulationIntegrityError } from '@server/lib/repositories/world-simulation/errors.js';
import { sha256ContentHash } from './programHash.js';

export interface PlannedWorldSchedule {
  scheduleId: string;
  dueTick: number;
  repeatEveryTicks?: number;
  handlerKey?: string;
  actor: WorldActorRef;
  intent: WorldTransitionIntent;
}

export interface WorldSeedPlan {
  world: WorldStateV1;
  locations: WorldLocationRef[];
  resourceKinds: WorldResourceKindV1[];
  actors: WorldActorSeedInput[];
  npcStates: WorldNpcStateV1[];
  doctrineRevisions: WorldDoctrineRevisionV1[];
  stocks: WorldLocationStockV1[];
  cohorts: WorldPopulationCohortV1[];
  schedules: PlannedWorldSchedule[];
}

function compareStrings(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function sortLocations(locations: WorldLocationRef[]): WorldLocationRef[] {
  const byKey = new Map<string, WorldLocationRef>();
  for (const location of locations) {
    const parsed = WorldLocationRefSchema.parse(location);
    byKey.set(worldLocationKey(parsed), parsed);
  }
  return [...byKey.entries()]
    .sort(([left], [right]) => compareStrings(left, right))
    .map(([, location]) => location);
}

function factionActor(seed: WorldFactionSeedV1): WorldActorSeedInput {
  if (seed.seedKind === 'faction') {
    const identity = seed.identity;
    return {
      worldId: WORLD_SIMULATION_WORLD_ID,
      actorKind: 'faction',
      actorId: identity.factionId,
      displayName: identity.displayName,
      homeLocation: identity.homeLocation,
      ...(identity.sectId === undefined ? {} : { sectId: identity.sectId }),
      sourceRefs: identity.sourceRefs,
      metadata: { seedId: seed.seedId },
    };
  }
  return {
    worldId: WORLD_SIMULATION_WORLD_ID,
    actorKind: 'aggregate',
    actorId: seed.actor.id,
    displayName: seed.displayName,
    homeLocation: seed.homeLocation,
    sourceRefs: seed.sourceRefs,
    metadata: { seedId: seed.seedId },
  };
}

function npcActor(seed: WorldNpcSeedV1): WorldActorSeedInput {
  return {
    worldId: WORLD_SIMULATION_WORLD_ID,
    actorKind: 'npc',
    actorId: seed.identity.npcId,
    displayName: seed.identity.displayName,
    homeLocation: seed.identity.homeLocation,
    storyProtected: seed.identity.storyProtected,
    npcRole: seed.identity.role,
    aliases: seed.identity.aliases,
    sourceRefs: seed.doctrine.sourceRefs.slice(0, 16),
    metadata: {
      seedId: seed.seedId,
      terminalPolicy: seed.terminalPolicy,
      doctrineRef: seed.doctrine.doctrineRef,
    },
  };
}

function doctrineSummary(doctrine: WorldDoctrineSeedV1): string {
  const text = `${doctrine.displayName}：${doctrine.stableCore
    .map((statement) => statement.text)
    .join('；')}`;
  return text.slice(0, 1000);
}

function seededDoctrineRevision(seed: WorldNpcSeedV1): WorldDoctrineRevisionV1 {
  const doctrine = seed.doctrine;
  return WorldDoctrineRevisionV1Schema.parse({
    version: 1,
    worldId: WORLD_SIMULATION_WORLD_ID,
    npc: { kind: 'npc', id: seed.identity.npcId },
    revisionId: `${doctrine.doctrineRef}.seed.v1`,
    doctrineRef: doctrine.doctrineRef,
    evidenceRefs: doctrine.sourceRefs.slice(0, 16),
    summary: doctrineSummary(doctrine),
    worldRevision: WORLD_SIMULATION_INITIAL_REVISION,
  });
}

const scheduleHandlerKeys: ReadonlyMap<string, string> = new Map(
  Object.entries(BAISHUI_SCHEDULE_HANDLERS).map(([scheduleId, handler]) => [
    scheduleId,
    handler.handlerKey,
  ]),
);

function plannedSchedule(seed: WorldScheduleSeedV1): PlannedWorldSchedule {
  const handlerKey = scheduleHandlerKeys.get(seed.scheduleId);
  return {
    scheduleId: seed.scheduleId,
    dueTick: seed.dueTick,
    ...(seed.repeatEveryTicks === undefined
      ? {}
      : { repeatEveryTicks: seed.repeatEveryTicks }),
    ...(handlerKey === undefined ? {} : { handlerKey }),
    actor: seed.actor,
    intent: seed.intent,
  };
}

/**
 * Verifies the content-owned seed hash and its fixed clock/metadata contract at
 * runtime. A mismatch means the merged payload was edited without rebuilding
 * its declared hash; never initialize a world from that payload.
 */
export function verifyBaishuiSeedContent(): void {
  const computed = sha256ContentHash(WORLD_SIMULATION_SEED_HASH_INPUT);
  const fail = (detail: string): never => {
    throw new WorldSimulationIntegrityError(
      'world seed',
      WORLD_SIMULATION_WORLD_ID,
      detail,
    );
  };
  if (computed !== WORLD_SIMULATION_SEED_HASH) {
    fail(
      `runtime seed hash ${computed} does not match the declared ${WORLD_SIMULATION_SEED_HASH}`,
    );
  }
  if (WORLD_SIMULATION_SEED_STATE.seedHash !== computed) {
    fail('the declared world seed state does not carry the runtime hash');
  }
  const metadata = WORLD_SIMULATION_SEED_METADATA;
  if (
    metadata.worldId !== WORLD_SIMULATION_WORLD_ID ||
    metadata.seedVersion !== WORLD_SIMULATION_SEED_VERSION ||
    metadata.initialRevision !== WORLD_SIMULATION_SEED_STATE.revision ||
    metadata.initialTick !== WORLD_SIMULATION_SEED_STATE.tick
  ) {
    fail('seed metadata drifted from the declared world identity');
  }
  if (metadata.ticksPerWorldDay !== WORLD_SIMULATION_TICKS_PER_DAY) {
    fail('the seed clock does not use one tick per world day');
  }
  if (metadata.seedHashAlgorithm !== 'sha256') {
    fail('the seed hash algorithm must be sha256');
  }
  if (metadata.canonicalization !== 'world.simulation.canonical-json.v1') {
    fail('the seed canonicalization contract is unsupported');
  }
  if (
    metadata.startSeason !==
    WORLD_SIMULATION_SEED_PAYLOAD.growthProfile.defaultSeason
  ) {
    fail('the start season does not match the herb growth profile');
  }
  // Parse the world state once more so an invalid declared seed cannot persist.
  WorldStateV1Schema.parse(WORLD_SIMULATION_SEED_STATE);
}

/**
 * Builds every PostgreSQL row the Baishui seed needs. Content types that have
 * no persisted table (items, growth profile, story guard, demographics,
 * terminal demo, flows) stay catalog/content authorities and are not invented
 * as rows.
 */
export function buildBaishuiSeedPlan(): WorldSeedPlan {
  verifyBaishuiSeedContent();

  const locations = sortLocations([
    ...WORLD_SIMULATION_SEED_PAYLOAD.locations.map((seed) => seed.location),
    ...WORLD_SIMULATION_SEED_PAYLOAD.factionSeeds.map((seed) =>
      seed.seedKind === 'faction'
        ? seed.identity.homeLocation
        : seed.homeLocation,
    ),
    ...WORLD_SIMULATION_SEED_PAYLOAD.npcSeeds.flatMap((seed) => [
      seed.identity.homeLocation,
      seed.initialState.location,
    ]),
  ]);

  const resourceKinds = WORLD_SIMULATION_SEED_PAYLOAD.resources
    .map((seed) => seed.resource)
    .sort((left, right) => compareStrings(left.resourceId, right.resourceId));

  const actors = [
    ...WORLD_SIMULATION_SEED_PAYLOAD.factionSeeds.map(factionActor),
    ...WORLD_SIMULATION_SEED_PAYLOAD.npcSeeds.map(npcActor),
  ].sort((left, right) =>
    compareStrings(
      `${left.actorKind}:${left.actorId}`,
      `${right.actorKind}:${right.actorId}`,
    ),
  );

  const npcStates = WORLD_SIMULATION_SEED_PAYLOAD.npcSeeds
    .map((seed) => seed.initialState)
    .sort((left, right) => compareStrings(left.npc.id, right.npc.id));

  const doctrineRevisions = WORLD_SIMULATION_SEED_PAYLOAD.npcSeeds
    .map(seededDoctrineRevision)
    .sort((left, right) => compareStrings(left.revisionId, right.revisionId));

  const stocks = WORLD_SIMULATION_SEED_PAYLOAD.locations
    .flatMap((seed) => seed.stocks)
    .sort((left, right) =>
      compareStrings(
        `${worldLocationKey(left.stock.location)}#${left.stock.resourceId}`,
        `${worldLocationKey(right.stock.location)}#${right.stock.resourceId}`,
      ),
    );

  const schedules = WORLD_SIMULATION_SEED_PAYLOAD.schedules
    .map(plannedSchedule)
    .sort((left, right) => compareStrings(left.scheduleId, right.scheduleId));

  return {
    world: WorldStateV1Schema.parse(WORLD_SIMULATION_SEED_STATE),
    locations,
    resourceKinds,
    actors,
    npcStates,
    doctrineRevisions,
    stocks,
    cohorts: [WORLD_SIMULATION_SEED_PAYLOAD.population],
    schedules,
  };
}
