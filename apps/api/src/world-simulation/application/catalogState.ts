import {
  BAISHUI_LIVING_ROUTINES,
  WORLD_SIMULATION_SEED_HASH,
  WORLD_SIMULATION_SEED_PAYLOAD,
  WORLD_SIMULATION_SEED_STATE,
  WORLD_SIMULATION_WORLD_ID,
  type WorldFactionSeedV1,
  type WorldNpcSeedV1,
} from '@daoyou/game-content/world-simulation';
import {
  WorldStateV1Schema,
  canonicalizeWorldSimulationJson,
  worldActorKey,
  worldLocationKey,
  worldStockKey,
  type WorldActorRef,
  type WorldKnowledgeRef,
  type WorldLocationRef,
  type WorldStateV1,
} from '@daoyou/game-domain/world-simulation';
import {
  WorldSimulationCatalogV1Schema,
  WorldSimulationStateV1Schema,
  buildWorldSimulationCatalogIndex,
  validateWorldSimulationState,
  type WorldGrowthRuleV1,
  type WorldSimulationCatalogIndex,
  type WorldSimulationCatalogV1,
  type WorldSimulationStateV1,
} from '@daoyou/game-rules/world-simulation';
import type {
  DbClient,
  DbExecutor,
  DbTransaction,
} from '@server/lib/drizzle/db.js';
import { runDbTasks } from '@server/lib/drizzle/db.js';
import {
  listActorRows,
  listDoctrineRevisions,
  listNpcPlayerRelations,
  listNpcStates,
} from '@server/lib/repositories/world-simulation/actorRepository.js';
import { listCaches } from '@server/lib/repositories/world-simulation/cacheRepository.js';
import {
  WorldSimulationConflictError,
  WorldSimulationIntegrityError,
} from '@server/lib/repositories/world-simulation/errors.js';
import { listLedgerBalances } from '@server/lib/repositories/world-simulation/ledgerRepository.js';
import { listLocations } from '@server/lib/repositories/world-simulation/locationRepository.js';
import { listPopulationCohorts } from '@server/lib/repositories/world-simulation/populationRepository.js';
import { listResourceKinds } from '@server/lib/repositories/world-simulation/resourceKindRepository.js';
import { listSchedules } from '@server/lib/repositories/world-simulation/scheduleRepository.js';
import { listLocationStocks } from '@server/lib/repositories/world-simulation/stockRepository.js';
import { readWorldStateOrThrow } from '@server/lib/repositories/world-simulation/worldStateRepository.js';
import { buildBaishuiSeedPlan, verifyBaishuiSeedContent } from './seedPlan.js';

function compareStrings(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values)].sort(compareStrings);
}

function cohortKey(cohort: {
  cohortId: string;
  actor: WorldActorRef;
  location: WorldLocationRef;
}): string {
  return `${cohort.cohortId}#${worldActorKey(cohort.actor)}#${worldLocationKey(cohort.location)}`;
}

function fail(detail: string): never {
  throw new WorldSimulationIntegrityError(
    'world catalog',
    WORLD_SIMULATION_WORLD_ID,
    detail,
  );
}

function assertSameKeySet(
  label: string,
  expected: readonly string[],
  actual: readonly string[],
): void {
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  const missing = [...expectedSet].filter((key) => !actualSet.has(key));
  const extra = [...actualSet].filter((key) => !expectedSet.has(key));
  if (missing.length > 0 || extra.length > 0) {
    fail(
      `${label} drift (missing: ${missing.join(', ') || '-'}; extra: ${extra.join(', ') || '-'})`,
    );
  }
}

function actorRefOfSeed(
  seed: WorldFactionSeedV1 | WorldNpcSeedV1,
): WorldActorRef {
  if ('seedKind' in seed) {
    return seed.seedKind === 'faction'
      ? { kind: 'faction', id: seed.identity.factionId }
      : { kind: 'aggregate', id: seed.actor.id };
  }
  return { kind: 'npc', id: seed.identity.npcId };
}

function factionHome(seed: WorldFactionSeedV1): WorldLocationRef {
  return seed.seedKind === 'faction'
    ? seed.identity.homeLocation
    : seed.homeLocation;
}

function actorSeedComparable(input: {
  actorKind: string;
  actorId: string;
  displayName: string;
  homeLocation: WorldLocationRef;
  storyProtected?: boolean;
  npcRole?: string;
  sectId?: string;
  aliases?: readonly unknown[];
  sourceRefs?: readonly unknown[];
  metadata?: Record<string, unknown>;
}): string {
  return canonicalizeWorldSimulationJson({
    actorKind: input.actorKind,
    actorId: input.actorId,
    displayName: input.displayName,
    homeLocation: input.homeLocation,
    storyProtected: input.storyProtected ?? false,
    npcRole: input.npcRole ?? null,
    sectId: input.sectId ?? null,
    aliases: input.aliases ?? [],
    sourceRefs: input.sourceRefs ?? [],
    metadata: input.metadata ?? {},
  });
}

function growthRuleSuffix(location: WorldLocationRef): string {
  return location.kind === 'area'
    ? `${location.areaId}.${location.placeId}`
    : location.nodeId;
}

/**
 * Content season rules are shared across locations. The catalog needs globally
 * unique rule ids, so each rule is projected onto its stable location suffix.
 */
export function locationGrowthRuleId(
  ruleId: string,
  location: WorldLocationRef,
): string {
  return `${ruleId}.${growthRuleSuffix(location)}`;
}

function buildGrowthRules(
  registeredLocationKeys: ReadonlySet<string>,
): WorldGrowthRuleV1[] {
  if (!registeredLocationKeys.size) fail('no locations are registered');
  const rules: WorldGrowthRuleV1[] = [];
  const profile = WORLD_SIMULATION_SEED_PAYLOAD.growthProfile;
  for (const season of profile.seasons) {
    for (const rate of season.rates) {
      const key = worldLocationKey(rate.location);
      if (!registeredLocationKeys.has(key)) {
        fail(`growth rule ${season.ruleId} references unregistered ${key}`);
      }
      rules.push({
        version: 1,
        growthRuleId: locationGrowthRuleId(season.ruleId, rate.location),
        resourceId: profile.resourceId,
        location: rate.location,
        amountPerWorldDay: rate.amountPerTick,
        maxAmountPerApplication:
          rate.amountPerTick === '0' ? '1' : rate.amountPerTick,
      });
    }
  }
  const defaultSeason = profile.seasons.find(
    (season) => season.season === profile.defaultSeason,
  );
  if (!defaultSeason) {
    fail('the content growth profile has no default season rule');
  }
  for (const rate of defaultSeason.rates) {
    const recoveringAmount =
      (BigInt(rate.amountPerTick) *
        BigInt(profile.recovering.multiplierNumerator)) /
      BigInt(profile.recovering.multiplierDenominator);
    const recovering = recoveringAmount.toString();
    rules.push({
      version: 1,
      growthRuleId: locationGrowthRuleId(
        profile.recovering.ruleId,
        rate.location,
      ),
      resourceId: profile.resourceId,
      location: rate.location,
      amountPerWorldDay: recovering,
      maxAmountPerApplication: recovering === '0' ? '1' : recovering,
    });
    rules.push({
      version: 1,
      growthRuleId: locationGrowthRuleId(profile.dormant.ruleId, rate.location),
      resourceId: profile.resourceId,
      location: rate.location,
      amountPerWorldDay: profile.dormant.amountPerTick,
      maxAmountPerApplication: '1',
    });
  }
  return rules.sort((left, right) =>
    compareStrings(left.growthRuleId, right.growthRuleId),
  );
}

function addKnownEvidence(
  target: Map<string, WorldKnowledgeRef[]>,
  actor: WorldActorRef,
  refs: readonly WorldKnowledgeRef[],
): void {
  const key = worldActorKey(actor);
  const list = target.get(key) ?? [];
  list.push(...refs);
  target.set(key, list);
}

function buildKnownEvidenceByActor(
  actorKeys: ReadonlySet<string>,
): Record<string, WorldKnowledgeRef[]> {
  const known = new Map<string, WorldKnowledgeRef[]>();
  for (const seed of WORLD_SIMULATION_SEED_PAYLOAD.factionSeeds) {
    addKnownEvidence(known, actorRefOfSeed(seed), seed.doctrine.sourceRefs);
  }
  for (const seed of WORLD_SIMULATION_SEED_PAYLOAD.npcSeeds) {
    addKnownEvidence(known, actorRefOfSeed(seed), [
      ...seed.doctrine.sourceRefs,
      ...(seed.relationPolicy?.progressScores.map(
        (progress) => progress.progressRef,
      ) ?? []),
    ]);
  }
  for (const schedule of WORLD_SIMULATION_SEED_PAYLOAD.schedules) {
    addKnownEvidence(known, schedule.actor, schedule.intent.knowledgeRefs);
  }
  const terminal = WORLD_SIMULATION_SEED_PAYLOAD.terminalDemo;
  addKnownEvidence(known, { kind: 'world', id: WORLD_SIMULATION_WORLD_ID }, [
    ...terminal.narrativeSummary.sourceRefs,
    ...terminal.evidenceRefs,
    ...terminal.timeline.flatMap((entry) => [
      ...entry.summary.sourceRefs,
      ...entry.evidence.sourceRefs,
    ]),
  ]);
  addKnownEvidence(known, { kind: 'world', id: WORLD_SIMULATION_WORLD_ID }, [
    ...BAISHUI_LIVING_ROUTINES.sourceRefs,
    ...BAISHUI_LIVING_ROUTINES.routes.flatMap((route) => [
      ...route.summary.sourceRefs,
      ...route.steps.flatMap((step) => step.visibleEvidence.sourceRefs),
    ]),
    ...BAISHUI_LIVING_ROUTINES.standingFlows.flatMap(
      (flow) => flow.note.sourceRefs,
    ),
  ]);

  const worldKey = `world:${WORLD_SIMULATION_WORLD_ID}`;
  const result: Record<string, WorldKnowledgeRef[]> = {};
  for (const [key, refs] of [...known.entries()].sort(([left], [right]) =>
    compareStrings(left, right),
  )) {
    if (key !== worldKey && !actorKeys.has(key)) continue;
    const byRef = new Map<string, WorldKnowledgeRef>();
    for (const ref of refs) {
      byRef.set(`${ref.source}:${ref.refId}`, ref);
    }
    result[key] = [...byRef.entries()]
      .sort(([left], [right]) => compareStrings(left, right))
      .map(([, ref]) => ref)
      .slice(0, 64);
  }
  return result;
}

function addStewardedLocations(
  target: Map<string, WorldLocationRef[]>,
  actor: WorldActorRef,
  locations: readonly WorldLocationRef[],
): void {
  const key = worldActorKey(actor);
  const list = target.get(key) ?? [];
  list.push(...locations);
  target.set(key, list);
}

function buildStewardedLocationsByActor(
  actorKeys: ReadonlySet<string>,
  locationKeys: ReadonlySet<string>,
): Record<string, WorldLocationRef[]> {
  const stewarded = new Map<string, WorldLocationRef[]>();
  for (const seed of WORLD_SIMULATION_SEED_PAYLOAD.factionSeeds) {
    addStewardedLocations(stewarded, actorRefOfSeed(seed), [factionHome(seed)]);
  }
  const routines =
    WORLD_SIMULATION_SEED_PAYLOAD.provisionalProfile.pharmacy.baselineInflow
      .routines;
  for (const seed of WORLD_SIMULATION_SEED_PAYLOAD.factionSeeds) {
    if (seed.seedKind !== 'aggregate') continue;
    const actor = actorRefOfSeed(seed);
    const actorKey = worldActorKey(actor);
    addStewardedLocations(
      stewarded,
      actor,
      routines
        .filter((routine) => worldActorKey(routine.actor) === actorKey)
        .map((routine) => routine.location),
    );
  }
  for (const seed of WORLD_SIMULATION_SEED_PAYLOAD.npcSeeds) {
    const actor = actorRefOfSeed(seed);
    addStewardedLocations(stewarded, actor, [
      seed.identity.homeLocation,
      seed.initialState.location,
    ]);
    const guard = WORLD_SIMULATION_SEED_PAYLOAD.storyGuard.protectedNpcs.find(
      (entry) =>
        entry.worldNpc?.kind === 'npc' &&
        entry.worldNpc.id === seed.identity.npcId,
    );
    if (guard) {
      addStewardedLocations(stewarded, actor, guard.requiredLocations);
    }
  }

  const result: Record<string, WorldLocationRef[]> = {};
  for (const [key, locations] of [...stewarded.entries()].sort(
    ([left], [right]) => compareStrings(left, right),
  )) {
    if (!actorKeys.has(key)) continue;
    const byKey = new Map<string, WorldLocationRef>();
    for (const location of locations) {
      if (locationKeys.has(worldLocationKey(location))) {
        byKey.set(worldLocationKey(location), location);
      }
    }
    result[key] = [...byKey.entries()]
      .sort(([left], [right]) => compareStrings(left, right))
      .map(([, location]) => location);
  }
  return result;
}

function buildItemIds(): string[] {
  return uniqueSorted([
    ...WORLD_SIMULATION_SEED_PAYLOAD.items.map((item) => item.itemId),
    ...WORLD_SIMULATION_SEED_PAYLOAD.resources.flatMap(
      (resource) => resource.itemIds,
    ),
  ]);
}

/**
 * Runtime ledger sinks/sources shared by every world. They are catalog
 * infrastructure rather than content assets, so they stay outside the seed
 * payload and its hash.
 */
export const WORLD_RUNTIME_EXTERNAL_IDS = [
  'asset.world.cache-storage',
  'asset.world.player-bags',
] as const;

function buildExternalIds(): string[] {
  return uniqueSorted([
    ...WORLD_SIMULATION_SEED_PAYLOAD.factionSeeds.flatMap((seed) =>
      seed.doctrine.assets
        .filter((asset) => asset.ledger === 'external-account')
        .map((asset) => asset.assetId),
    ),
    ...WORLD_RUNTIME_EXTERNAL_IDS,
  ]);
}

function assertActorDrift(
  planActors: ReturnType<typeof buildBaishuiSeedPlan>['actors'],
  rows: Awaited<ReturnType<typeof listActorRows>>,
): void {
  const expectedByKey = new Map(
    planActors.map((actor) => [`${actor.actorKind}:${actor.actorId}`, actor]),
  );
  const actualByKey = new Map(rows.map((row) => [row.actorKey, row]));
  assertSameKeySet(
    'world actor',
    [...expectedByKey.keys()],
    [...actualByKey.keys()],
  );
  for (const [key, expected] of expectedByKey) {
    const actual = actualByKey.get(key);
    if (!actual) fail(`actor ${key} is missing`);
    if (
      actorSeedComparable(expected) !==
      actorSeedComparable({
        actorKind: actual.actorKind,
        actorId: actual.actorId,
        displayName: actual.displayName,
        homeLocation: actual.homeLocation,
        storyProtected: actual.storyProtected,
        npcRole: actual.npcRole ?? undefined,
        sectId: actual.sectId ?? undefined,
        aliases: actual.aliases,
        sourceRefs: actual.sourceRefs,
        metadata: actual.metadata,
      })
    ) {
      fail(`actor ${key} identity differs from the content seed`);
    }
  }
}

export interface WorldCatalogAssembly {
  catalog: WorldSimulationCatalogV1;
  index: WorldSimulationCatalogIndex;
}

export async function assembleWorldSimulationCatalog(
  executor: DbExecutor,
): Promise<WorldCatalogAssembly> {
  verifyBaishuiSeedContent();
  const plan = buildBaishuiSeedPlan();
  const [locations, resourceKinds, actorRows] = await runDbTasks(executor, [
    () => listLocations(executor, WORLD_SIMULATION_WORLD_ID),
    () => listResourceKinds(executor, WORLD_SIMULATION_WORLD_ID),
    () => listActorRows(executor, WORLD_SIMULATION_WORLD_ID),
  ]);

  assertSameKeySet(
    'world location',
    plan.locations.map(worldLocationKey),
    locations.map(worldLocationKey),
  );
  assertSameKeySet(
    'world resource kind',
    plan.resourceKinds.map((resource) => resource.resourceId),
    resourceKinds.map((resource) => resource.resourceId),
  );
  for (const expected of plan.resourceKinds) {
    const actual = resourceKinds.find(
      (resource) => resource.resourceId === expected.resourceId,
    );
    if (
      !actual ||
      canonicalizeWorldSimulationJson(actual) !==
        canonicalizeWorldSimulationJson(expected)
    ) {
      fail(`resource ${expected.resourceId} differs from the content seed`);
    }
  }
  assertActorDrift(plan.actors, actorRows);

  const locationKeys = new Set(locations.map(worldLocationKey));
  const actorKeys = new Set(actorRows.map((row) => row.actorKey));
  const actors: WorldActorRef[] = actorRows.map((row) => ({
    kind: row.actorKind,
    id: row.actorId,
  }));
  const protectedActors = actorRows
    .filter((row) => row.storyProtected)
    .map((row) => ({ kind: row.actorKind, id: row.actorId }) as WorldActorRef)
    .sort((left, right) =>
      compareStrings(worldActorKey(left), worldActorKey(right)),
    );
  const silentLocations = [
    ...WORLD_SIMULATION_SEED_PAYLOAD.storyGuard.silentZones,
  ]
    .map((zone) => zone.location)
    .sort((left, right) =>
      compareStrings(worldLocationKey(left), worldLocationKey(right)),
    );

  const catalog = WorldSimulationCatalogV1Schema.parse({
    version: 1,
    worldId: WORLD_SIMULATION_WORLD_ID,
    resources: resourceKinds,
    growthRules: buildGrowthRules(locationKeys),
    locations,
    actors,
    escrows: [],
    externals: buildExternalIds(),
    items: buildItemIds(),
    storyProtection: {
      version: 1,
      protectedActors,
      nonClaimantActors: protectedActors,
      silentLocations,
    },
    knownEvidenceByActor: buildKnownEvidenceByActor(actorKeys),
    stewardedLocationsByActor: buildStewardedLocationsByActor(
      actorKeys,
      locationKeys,
    ),
  });
  return { catalog, index: buildWorldSimulationCatalogIndex(catalog) };
}

function assertWorldSeedIdentity(world: WorldStateV1): void {
  if (world.worldId !== WORLD_SIMULATION_WORLD_ID) {
    throw new WorldSimulationIntegrityError(
      'world',
      world.worldId,
      'stored world id differs from the Baishui content world',
    );
  }
  if (
    world.seedVersion !== WORLD_SIMULATION_SEED_STATE.seedVersion ||
    world.seedHash !== WORLD_SIMULATION_SEED_HASH
  ) {
    throw new WorldSimulationIntegrityError(
      'world',
      world.worldId,
      'stored seed identity differs from the runtime content seed',
    );
  }
}

/**
 * A recurring seed schedule only moves forward by whole recurrence steps:
 * completing an occurrence adds repeatEveryTicks to the same row. One-shot
 * schedules never move, so their due tick stays exact.
 */
function seedScheduleDueTickMatches(
  actualDueTick: number,
  expectedDueTick: number,
  repeatEveryTicks: number | undefined,
): boolean {
  if (actualDueTick === expectedDueTick) return true;
  if (repeatEveryTicks === undefined) return false;
  const delta = actualDueTick - expectedDueTick;
  return delta > 0 && delta % repeatEveryTicks === 0;
}

function assertSeedStateDrift(
  state: WorldSimulationStateV1,
  plan: ReturnType<typeof buildBaishuiSeedPlan>,
): void {
  const stockByKey = new Map(
    state.stocks.map((stock) => [worldStockKey(stock.stock), stock]),
  );
  assertSameKeySet(
    'location stock',
    plan.stocks.map((stock) => worldStockKey(stock.stock)),
    [...stockByKey.keys()],
  );
  for (const expected of plan.stocks) {
    const actual = stockByKey.get(worldStockKey(expected.stock));
    if (!actual) fail(`stock ${worldStockKey(expected.stock)} is missing`);
    if (actual.capacity !== expected.capacity) {
      fail(
        `stock ${worldStockKey(expected.stock)} capacity ${actual.capacity} differs from seed ${expected.capacity}`,
      );
    }
  }

  assertSameKeySet(
    'population cohort',
    plan.cohorts.map((cohort) => cohortKey(cohort.cohort)),
    state.cohorts.map((cohort) => cohortKey(cohort.cohort)),
  );
  for (const expected of plan.cohorts) {
    const actual = state.cohorts.find(
      (cohort) => cohortKey(cohort.cohort) === cohortKey(expected.cohort),
    );
    if (!actual) fail(`cohort ${expected.cohort.cohortId} is missing`);
    if (
      actual.resourceId !== expected.resourceId ||
      actual.capacity !== expected.capacity ||
      worldActorKey(actual.cohort.actor) !==
        worldActorKey(expected.cohort.actor) ||
      worldLocationKey(actual.cohort.location) !==
        worldLocationKey(expected.cohort.location)
    ) {
      fail(`cohort ${expected.cohort.cohortId} drifted from the content seed`);
    }
  }

  const schedulesById = new Map(
    state.schedules.map((schedule) => [schedule.scheduleId, schedule]),
  );
  for (const expected of plan.schedules) {
    const actual = schedulesById.get(expected.scheduleId);
    if (!actual) fail(`schedule ${expected.scheduleId} is missing`);
    if (
      !seedScheduleDueTickMatches(
        actual.dueTick,
        expected.dueTick,
        expected.repeatEveryTicks,
      ) ||
      (actual.repeatEveryTicks ?? null) !==
        (expected.repeatEveryTicks ?? null) ||
      (actual.handlerKey ?? null) !== (expected.handlerKey ?? null) ||
      actual.createdRevision !== 0 ||
      worldActorKey(actual.actor) !== worldActorKey(expected.actor) ||
      canonicalizeWorldSimulationJson(actual.intent) !==
        canonicalizeWorldSimulationJson(expected.intent)
    ) {
      fail(`schedule ${expected.scheduleId} drifted from the content seed`);
    }
  }

  for (const expected of plan.npcStates) {
    if (
      !state.npcStates.some(
        (npcState) =>
          worldActorKey(npcState.npc) === worldActorKey(expected.npc),
      )
    ) {
      fail(`NPC state ${worldActorKey(expected.npc)} is missing`);
    }
  }
  for (const expected of plan.doctrineRevisions) {
    const actual = state.doctrines.find(
      (doctrine) => doctrine.revisionId === expected.revisionId,
    );
    if (!actual) {
      fail(`seed doctrine ${expected.revisionId} is missing`);
    }
    if (
      canonicalizeWorldSimulationJson(actual) !==
      canonicalizeWorldSimulationJson(expected)
    ) {
      fail(
        `seed doctrine ${expected.revisionId} differs from the content seed`,
      );
    }
  }
}

export interface WorldStateAssembly extends WorldCatalogAssembly {
  world: WorldStateV1;
  state: WorldSimulationStateV1;
}

export async function assembleWorldSimulationState(
  executor: DbExecutor,
): Promise<WorldStateAssembly> {
  verifyBaishuiSeedContent();
  const plan = buildBaishuiSeedPlan();
  const world = await readWorldStateOrThrow(
    executor,
    WORLD_SIMULATION_WORLD_ID,
  );
  assertWorldSeedIdentity(world);
  const catalogAssembly = await assembleWorldSimulationCatalog(executor);
  const [
    stocks,
    cohorts,
    caches,
    npcStates,
    relations,
    doctrines,
    schedules,
    ledger,
  ] = await runDbTasks(executor, [
    () => listLocationStocks(executor, WORLD_SIMULATION_WORLD_ID),
    () => listPopulationCohorts(executor, WORLD_SIMULATION_WORLD_ID),
    () => listCaches(executor, WORLD_SIMULATION_WORLD_ID),
    () => listNpcStates(executor, WORLD_SIMULATION_WORLD_ID),
    () => listNpcPlayerRelations(executor, WORLD_SIMULATION_WORLD_ID),
    () => listDoctrineRevisions(executor, WORLD_SIMULATION_WORLD_ID),
    () => listSchedules(executor, WORLD_SIMULATION_WORLD_ID),
    () => listLedgerBalances(executor, WORLD_SIMULATION_WORLD_ID),
  ]);

  const state = WorldSimulationStateV1Schema.parse({
    version: 1,
    world: WorldStateV1Schema.parse(world),
    stocks,
    cohorts,
    caches,
    npcStates,
    relations,
    doctrines,
    schedules,
    ledger,
  });
  const rejection = validateWorldSimulationState(state, catalogAssembly.index);
  if (rejection) {
    throw new WorldSimulationIntegrityError(
      'world state',
      world.worldId,
      `${rejection.code}: ${rejection.message}`,
    );
  }
  assertSeedStateDrift(state, plan);
  const finalWorld = await readWorldStateOrThrow(
    executor,
    WORLD_SIMULATION_WORLD_ID,
  );
  if (
    finalWorld.revision !== world.revision ||
    finalWorld.tick !== world.tick
  ) {
    throw new WorldSimulationConflictError(
      'world state',
      world.worldId,
      `world advanced during state assembly from revision ${world.revision}/tick ${world.tick} to revision ${finalWorld.revision}/tick ${finalWorld.tick}`,
    );
  }
  return { world, ...catalogAssembly, state };
}

/**
 * Reads the complete world state from one repeatable-read, read-only MVCC
 * snapshot so the world row and every entity row belong to the same revision.
 * The final revision reread inside `assembleWorldSimulationState` is a second
 * guard against callers that use a weaker isolation level.
 */
export async function withWorldSimulationStateSnapshot<T>(
  db: DbClient,
  read: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => read(tx), {
    isolationLevel: 'repeatable read',
    accessMode: 'read only',
  });
}

export function readWorldSimulationStateSnapshot(
  db: DbClient,
): Promise<WorldStateAssembly> {
  return withWorldSimulationStateSnapshot(db, (tx) =>
    assembleWorldSimulationState(tx),
  );
}
