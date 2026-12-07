import {
  WORLD_ACTOR_REFS,
  WORLD_FACTION_SEEDS,
  WORLD_LOCATION_SEEDS,
  WORLD_NPC_SEEDS,
  WORLD_SIMULATION_SEED_METADATA,
  WORLD_SUBJECT_DOCTRINES,
  type WorldDoctrineSeedV1,
  type WorldLocationSeedV1,
} from '@daoyou/game-content/world-simulation';
import {
  WorldKnowledgeRefSchema,
  worldActorKey,
  worldLocationKey,
  type WorldActorRef,
  type WorldKnowledgeRef,
  type WorldLocationRef,
} from '@daoyou/game-domain/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import type { DbClient } from '@server/lib/drizzle/db.js';
import { getActorByKey } from '@server/lib/repositories/world-simulation/actorRepository.js';
import { WorldSimulationNotFoundError } from '@server/lib/repositories/world-simulation/errors.js';
import {
  assembleWorldSimulationState,
  withWorldSimulationStateSnapshot,
  type WorldStateAssembly,
} from '../application/catalogState.js';
import {
  WORLD_AGENT_MAX_EVIDENCE_REFS,
  WORLD_AGENT_MAX_PROGRAM_OPS,
  WORLD_AGENT_MAX_SCHEDULE_DUE_TICK_OFFSET,
  type WorldAgentDoctrinePublicView,
  type WorldAgentDoctrineView,
  type WorldAgentEvidenceView,
  type WorldAgentLedgerView,
  type WorldAgentScheduleView,
  type WorldAgentSubjectId,
  type WorldAgentViewV1,
  type WorldAgentVisibleLocation,
  type WorldAgentVisiblePressure,
  type WorldAgentVisibleStock,
  type WorldHeavenViewV1,
} from './types.js';
import type { WorldTransitionProposalV1 } from '@daoyou/game-domain/world-simulation';

interface WorldAgentSubjectDefinition {
  actor: WorldActorRef;
  doctrine: WorldDoctrineSeedV1;
}

const SUBJECTS: Record<WorldAgentSubjectId, WorldAgentSubjectDefinition> = {
  wanqiao: {
    actor: WORLD_ACTOR_REFS.wanqiao,
    doctrine: findDoctrine(WORLD_ACTOR_REFS.wanqiao),
  },
  huangfeng: {
    actor: WORLD_ACTOR_REFS.huangfeng,
    doctrine: findDoctrine(WORLD_ACTOR_REFS.huangfeng),
  },
  ahe: {
    actor: WORLD_ACTOR_REFS.ahe,
    doctrine: findDoctrine(WORLD_ACTOR_REFS.ahe),
  },
  'baishui-town-populace': {
    actor: WORLD_ACTOR_REFS.townPopulace,
    doctrine: findDoctrine(WORLD_ACTOR_REFS.townPopulace),
  },
};

function findDoctrine(actor: WorldActorRef): WorldDoctrineSeedV1 {
  const actorKey = worldActorKey(actor);
  const doctrine = WORLD_SUBJECT_DOCTRINES.find(
    (seed) => worldActorKey(seed.actor as WorldActorRef) === actorKey,
  );
  if (!doctrine) {
    throw new Error(`Missing content doctrine for ${actorKey}`);
  }
  return doctrine;
}

const LOCATION_SEEDS = new Map(
  WORLD_LOCATION_SEEDS.map((seed) => [worldLocationKey(seed.location), seed]),
);

const ACTOR_DISPLAY_NAMES = buildActorDisplayNames();

function buildActorDisplayNames(): Map<string, string> {
  const names = new Map<string, string>();
  for (const seed of WORLD_FACTION_SEEDS) {
    if (seed.seedKind === 'faction') {
      names.set(
        worldActorKey({
          kind: 'faction',
          id: seed.identity.factionId,
        }),
        seed.identity.displayName,
      );
      continue;
    }
    names.set(
      worldActorKey({ kind: 'aggregate', id: seed.actor.id }),
      seed.displayName,
    );
  }
  for (const seed of WORLD_NPC_SEEDS) {
    names.set(
      worldActorKey({ kind: 'npc', id: seed.identity.npcId }),
      seed.identity.displayName,
    );
  }
  return names;
}

export function worldEvidenceKey(ref: WorldKnowledgeRef): string {
  return `${ref.source}:${ref.refId}`;
}

export function parseWorldEvidenceKey(key: string): WorldKnowledgeRef | null {
  const separator = key.indexOf(':');
  if (separator <= 0) return null;
  const parsed = WorldKnowledgeRefSchema.safeParse({
    source: key.slice(0, separator),
    refId: key.slice(separator + 1),
  });
  return parsed.success ? parsed.data : null;
}

export function doctrineForActor(
  actor: WorldActorRef,
): WorldDoctrineSeedV1 | null {
  const actorKey = worldActorKey(actor);
  return (
    WORLD_SUBJECT_DOCTRINES.find(
      (seed) => worldActorKey(seed.actor as WorldActorRef) === actorKey,
    ) ?? null
  );
}

function textOf(statement: { text: string }): string {
  return statement.text;
}

function statementVisible(
  statement: { sourceRefs: readonly WorldKnowledgeRef[] },
  authorizedStoryKeys: ReadonlySet<string>,
): boolean {
  return statement.sourceRefs.every(
    (ref) =>
      ref.source !== 'story-beat' ||
      authorizedStoryKeys.has(worldEvidenceKey(ref)),
  );
}

function visibleTexts(
  statements: readonly {
    text: string;
    sourceRefs: readonly WorldKnowledgeRef[];
  }[],
  authorizedStoryKeys: ReadonlySet<string>,
): string[] {
  return statements
    .filter((statement) => statementVisible(statement, authorizedStoryKeys))
    .map(textOf);
}

function visibleText(
  statement: { text: string; sourceRefs: readonly WorldKnowledgeRef[] },
  authorizedStoryKeys: ReadonlySet<string>,
): string {
  return statementVisible(statement, authorizedStoryKeys)
    ? statement.text
    : '';
}

function authorizedStoryKeysFor(
  seed: WorldDoctrineSeedV1,
): Set<string> {
  return new Set(
    seed.sourceRefs
      .filter((ref) => ref.source === 'story-beat')
      .map(worldEvidenceKey),
  );
}

function doctrineView(
  seed: WorldDoctrineSeedV1,
  authorizedStoryKeys: ReadonlySet<string>,
): WorldAgentDoctrineView {
  return {
    doctrineRef: seed.doctrineRef,
    displayName: seed.displayName,
    stableCore: visibleTexts(seed.stableCore, authorizedStoryKeys),
    publicClaim: visibleText(seed.publicClaim, authorizedStoryKeys),
    actualStrategy: visibleTexts(seed.actualStrategy, authorizedStoryKeys),
    privateDoubt: visibleText(seed.privateDoubt, authorizedStoryKeys),
    sevenSeeds: {
      irreplaceableAdvantage: visibleText(
        seed.sevenSeeds.irreplaceableAdvantage,
        authorizedStoryKeys,
      ),
      externalDependency: visibleText(
        seed.sevenSeeds.externalDependency,
        authorizedStoryKeys,
      ),
      ongoingUpkeep: visibleText(
        seed.sevenSeeds.ongoingUpkeep,
        authorizedStoryKeys,
      ),
      bindingObligation: visibleText(
        seed.sevenSeeds.bindingObligation,
        authorizedStoryKeys,
      ),
      approachingPressure: visibleText(
        seed.sevenSeeds.approachingPressure,
        authorizedStoryKeys,
      ),
      relationToAnotherSubject: visibleText(
        seed.sevenSeeds.relationToAnotherSubject,
        authorizedStoryKeys,
      ),
      unacknowledgedExit: visibleText(
        seed.sevenSeeds.unacknowledgedExit,
        authorizedStoryKeys,
      ),
    },
    knowledgeBoundary: {
      knows: visibleTexts(seed.knowledgeBoundary.knows, authorizedStoryKeys),
      unknown: visibleTexts(
        seed.knowledgeBoundary.unknown,
        authorizedStoryKeys,
      ),
      inferableButFallible: visibleTexts(
        seed.knowledgeBoundary.inferableButFallible,
        authorizedStoryKeys,
      ),
    },
    initialPressures: visibleTexts(
      seed.initialPressures,
      authorizedStoryKeys,
    ),
    failureModes: visibleTexts(seed.failureModes, authorizedStoryKeys),
    allowedChanges: visibleTexts(seed.allowedChanges, authorizedStoryKeys),
    forbiddenChanges: visibleTexts(
      seed.forbiddenChanges,
      authorizedStoryKeys,
    ),
    storyProtectionConstraints: visibleTexts(
      seed.storyProtectionConstraints,
      authorizedStoryKeys,
    ),
  };
}

export function publicDoctrineView(
  seed: WorldDoctrineSeedV1,
  authorizedStoryKeys: ReadonlySet<string> = authorizedStoryKeysFor(seed),
): WorldAgentDoctrinePublicView {
  return {
    doctrineRef: seed.doctrineRef,
    displayName: seed.displayName,
    stableCore: visibleTexts(seed.stableCore, authorizedStoryKeys),
    publicClaim: visibleText(seed.publicClaim, authorizedStoryKeys),
    actualStrategy: visibleTexts(seed.actualStrategy, authorizedStoryKeys),
    knowledgeBoundary: {
      knows: visibleTexts(seed.knowledgeBoundary.knows, authorizedStoryKeys),
      unknown: visibleTexts(
        seed.knowledgeBoundary.unknown,
        authorizedStoryKeys,
      ),
      inferableButFallible: visibleTexts(
        seed.knowledgeBoundary.inferableButFallible,
        authorizedStoryKeys,
      ),
    },
    allowedChanges: visibleTexts(seed.allowedChanges, authorizedStoryKeys),
    forbiddenChanges: visibleTexts(
      seed.forbiddenChanges,
      authorizedStoryKeys,
    ),
    storyProtectionConstraints: visibleTexts(
      seed.storyProtectionConstraints,
      authorizedStoryKeys,
    ),
  };
}

/**
 * Agent evidence is stricter than the rules catalog: the catalog also carries
 * schedule provenance refs, while a subject may cite only its own doctrine
 * sources plus its own non-story schedule observations. Story refs require an
 * explicit top-level doctrine source so unrevealed plot facts cannot be used.
 */
function knownEvidenceFor(
  assembly: WorldStateAssembly,
  actor: WorldActorRef,
): WorldAgentEvidenceView[] {
  const doctrine = doctrineForActor(actor);
  const authorizedStoryKeys = doctrine
    ? authorizedStoryKeysFor(doctrine)
    : new Set<string>();
  const actorKey = worldActorKey(actor);
  const evidence = new Map<string, WorldAgentEvidenceView>();
  const add = (ref: WorldKnowledgeRef) => {
    if (ref.source === 'proposal' || ref.source === 'verdict') return;
    const key = worldEvidenceKey(ref);
    if (
      ref.source === 'story-beat' &&
      !authorizedStoryKeys.has(key)
    ) {
      return;
    }
    evidence.set(key, { key, source: ref.source, refId: ref.refId });
  };
  for (const ref of doctrine?.sourceRefs ?? []) add(ref);
  for (const schedule of assembly.state.schedules) {
    if (worldActorKey(schedule.actor) !== actorKey) continue;
    for (const ref of schedule.intent.knowledgeRefs) add(ref);
  }
  return [...evidence.values()].sort((left, right) =>
    left.key.localeCompare(right.key),
  );
}

function locationSeed(location: WorldLocationRef): WorldLocationSeedV1 | null {
  return LOCATION_SEEDS.get(worldLocationKey(location)) ?? null;
}

function visiblePressures(
  seed: WorldLocationSeedV1 | null,
  authorizedStoryKeys: ReadonlySet<string>,
): WorldAgentVisiblePressure[] {
  if (!seed) return [];
  return seed.pressures
    .filter((pressure) => {
      const statements = [
        pressure.observableClue,
        pressure.inspectedData,
        pressure.changedBy,
      ];
      return statements.every((statement) =>
        statementVisible(statement, authorizedStoryKeys),
      );
    })
    .slice(0, 4)
    .map((pressure) => ({
      pressureId: pressure.pressureId,
      label: pressure.label,
      observableClue: pressure.observableClue.text,
    }));
}

function locationView(
  location: WorldLocationRef,
  seed: WorldLocationSeedV1 | null,
  authorizedStoryKeys: ReadonlySet<string>,
): WorldAgentVisibleLocation {
  return {
    key: worldLocationKey(location),
    location,
    displayName: seed?.displayName ?? worldLocationKey(location),
    role: seed?.role.text ?? '',
    observablePressures: visiblePressures(seed, authorizedStoryKeys),
  };
}

function buildPublicActors(
  assembly: WorldStateAssembly,
): Array<{ actor: WorldActorRef; displayName: string }> {
  return assembly.catalog.actors
    .map((actor) => ({
      actor,
      displayName:
        ACTOR_DISPLAY_NAMES.get(worldActorKey(actor)) ?? actor.id,
    }))
    .sort((left, right) =>
      worldActorKey(left.actor).localeCompare(worldActorKey(right.actor)),
    );
}

function buildVisibleLocations(input: {
  assembly: WorldStateAssembly;
  actorKey: string;
  knownEvidenceKeys: Set<string>;
  authorizedStoryKeys: ReadonlySet<string>;
}): WorldAgentVisibleLocation[] {
  const { assembly, actorKey, knownEvidenceKeys, authorizedStoryKeys } = input;
  const stewarded =
    assembly.index.stewardedLocationKeysByActor.get(actorKey) ?? new Set();
  const locations = new Map<string, WorldLocationRef>();

  for (const location of assembly.catalog.locations) {
    const key = worldLocationKey(location);
    if (stewarded.has(key)) {
      locations.set(key, location);
      continue;
    }
    const seed = locationSeed(location);
    if (
      seed?.sourceRefs.some((ref) =>
        knownEvidenceKeys.has(worldEvidenceKey(ref)),
      )
    ) {
      locations.set(key, location);
    }
  }

  return [...locations.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, location]) => {
      const seed = LOCATION_SEEDS.get(key) ?? null;
      return locationView(location, seed, authorizedStoryKeys);
    });
}

function buildVisibleStocks(input: {
  assembly: WorldStateAssembly;
  actor: WorldActorRef;
  actorKey: string;
  visibleLocationKeys: Set<string>;
}): WorldAgentVisibleStock[] {
  const { assembly, actor, actorKey, visibleLocationKeys } = input;
  if (actor.kind === 'npc') return [];
  const stewarded =
    assembly.index.stewardedLocationKeysByActor.get(actorKey) ?? new Set();
  return assembly.state.stocks
    .filter((stock) => {
      const key = worldLocationKey(stock.stock.location);
      return visibleLocationKeys.has(key) && stewarded.has(key);
    })
    .map((stock) => {
      const resource = assembly.index.resourceById.get(stock.stock.resourceId);
      return {
        locationKey: worldLocationKey(stock.stock.location),
        location: stock.stock.location,
        resourceId: stock.stock.resourceId,
        displayName: resource?.displayName ?? stock.stock.resourceId,
        amount: stock.amount,
        capacity: stock.capacity,
        revision: stock.revision,
        lastSettledTick: stock.lastSettledTick,
      };
    })
    .sort((left, right) => {
      const byLocation = left.locationKey.localeCompare(right.locationKey);
      return byLocation === 0
        ? left.resourceId.localeCompare(right.resourceId)
        : byLocation;
    });
}

function buildOwnSchedules(
  assembly: WorldStateAssembly,
  actor: WorldActorRef,
): WorldAgentScheduleView[] {
  const actorKey = worldActorKey(actor);
  return assembly.state.schedules
    .filter((schedule) => worldActorKey(schedule.actor) === actorKey)
    .map((schedule) => ({
      scheduleId: schedule.scheduleId,
      dueTick: schedule.dueTick,
      createdRevision: schedule.createdRevision,
      summary: schedule.intent.summary,
      rationale: schedule.intent.rationale,
      evidenceRefKeys: schedule.intent.knowledgeRefs.map(worldEvidenceKey),
    }))
    .sort((left, right) => {
      const byTick = left.dueTick - right.dueTick;
      return byTick === 0
        ? left.scheduleId.localeCompare(right.scheduleId)
        : byTick;
    });
}

function buildOwnDoctrineHead(
  assembly: WorldStateAssembly,
  actor: WorldActorRef,
): WorldAgentViewV1['ownDoctrineHead'] {
  if (actor.kind !== 'npc') return null;
  const actorKey = worldActorKey(actor);
  const revisions = assembly.state.doctrines
    .filter((revision) => worldActorKey(revision.npc) === actorKey)
    .sort((left, right) => {
      const byRevision = left.worldRevision - right.worldRevision;
      return byRevision === 0
        ? left.revisionId.localeCompare(right.revisionId)
        : byRevision;
    });
  const head = revisions.at(-1);
  if (!head) return null;
  return {
    revisionId: head.revisionId,
    doctrineRef: head.doctrineRef,
    summary: head.summary,
    evidenceRefKeys: head.evidenceRefs.map(worldEvidenceKey),
  };
}

function buildOwnLedger(
  assembly: WorldStateAssembly,
  actor: WorldActorRef,
  doctrine: WorldDoctrineSeedV1 | null,
): WorldAgentLedgerView[] {
  const actorKey = worldActorKey(actor);
  const externalIds = new Set(
    (doctrine?.assets ?? [])
      .filter((asset) => asset.ledger === 'external-account')
      .map((asset) => asset.assetId),
  );
  return assembly.state.ledger
    .filter((balance) => {
      if (balance.endpoint.account.kind === 'actor') {
        return worldActorKey(balance.endpoint.account.actor) === actorKey;
      }
      return (
        balance.endpoint.account.kind === 'external' &&
        externalIds.has(balance.endpoint.account.externalId)
      );
    })
    .map((balance) => ({
      resourceId: balance.endpoint.resourceId,
      account: balance.endpoint.account,
      amount: balance.amount,
    }))
    .sort((left, right) => {
      const byResource = left.resourceId.localeCompare(right.resourceId);
      return byResource === 0
        ? left.account.kind.localeCompare(right.account.kind)
        : byResource;
    });
}

function buildOwnNpcState(
  assembly: WorldStateAssembly,
  actor: WorldActorRef,
): WorldAgentViewV1['ownNpcState'] {
  if (actor.kind !== 'npc') return null;
  const actorKey = worldActorKey(actor);
  const state = assembly.state.npcStates.find(
    (npcState) => worldActorKey(npcState.npc) === actorKey,
  );
  return state ? { status: state.status, location: state.location } : null;
}

function buildOwnPopulation(
  assembly: WorldStateAssembly,
  actor: WorldActorRef,
): WorldAgentViewV1['ownPopulation'] {
  if (actor.kind !== 'aggregate') return null;
  const actorKey = worldActorKey(actor);
  const cohort = assembly.state.cohorts.find(
    (entry) => worldActorKey(entry.cohort.actor) === actorKey,
  );
  return cohort
    ? {
        cohortId: cohort.cohort.cohortId,
        resourceId: cohort.resourceId,
        size: cohort.size,
        capacity: cohort.capacity,
        revision: cohort.revision,
      }
    : null;
}

function buildActorView(input: {
  assembly: WorldStateAssembly;
  subject: WorldAgentSubjectId;
  actor: WorldActorRef;
  actorRow: Awaited<ReturnType<typeof getActorByKey>>;
}): WorldAgentViewV1 {
  const { assembly, subject, actor, actorRow } = input;
  if (!actorRow) {
    throw new WorldSimulationNotFoundError(
      'actor',
      worldActorKey(actor),
    );
  }
  const actorKey = worldActorKey(actor);
  const doctrine = SUBJECTS[subject].doctrine;
  const authorizedStoryKeys = authorizedStoryKeysFor(doctrine);
  const knownEvidence = knownEvidenceFor(assembly, actor);
  const knownEvidenceKeys = new Set(knownEvidence.map((entry) => entry.key));
  const visibleLocations = buildVisibleLocations({
    assembly,
    actorKey,
    knownEvidenceKeys,
    authorizedStoryKeys,
  });
  const visibleLocationKeys = new Set(
    visibleLocations.map((location) => location.key),
  );

  return {
    version: 1,
    actor,
    actorKey,
    world: {
      worldId: assembly.world.worldId,
      revision: assembly.world.revision,
      tick: assembly.world.tick,
      ticksPerWorldDay: WORLD_SIMULATION_SEED_METADATA.ticksPerWorldDay,
      season: WORLD_SIMULATION_SEED_METADATA.startSeason,
    },
    identity: {
      displayName: actorRow.displayName,
      actorKind: actorRow.actorKind,
      npcRole: actorRow.npcRole,
      homeLocation: actorRow.homeLocation,
    },
    doctrine: doctrineView(doctrine, authorizedStoryKeys),
    knownEvidence,
    visibleLocations,
    visibleStocks: buildVisibleStocks({
      assembly,
      actor,
      actorKey,
      visibleLocationKeys,
    }),
    ownNpcState: buildOwnNpcState(assembly, actor),
    ownPopulation: buildOwnPopulation(assembly, actor),
    ownSchedules: buildOwnSchedules(assembly, actor),
    ownDoctrineHead: buildOwnDoctrineHead(assembly, actor),
    ownLedger: buildOwnLedger(assembly, actor, doctrine),
    publicActors: buildPublicActors(assembly),
    resources: assembly.catalog.resources
      .map((resource) => ({
        resourceId: resource.resourceId,
        displayName: resource.displayName,
        unit: resource.unit,
      }))
      .sort((left, right) => left.resourceId.localeCompare(right.resourceId)),
    limits: {
      maxScheduleDueTickOffset: WORLD_AGENT_MAX_SCHEDULE_DUE_TICK_OFFSET,
      maxEvidenceRefs: WORLD_AGENT_MAX_EVIDENCE_REFS,
      maxProgramOps: WORLD_AGENT_MAX_PROGRAM_OPS,
    },
  };
}

export function buildHeavenView(
  assembly: WorldStateAssembly,
  proposal: WorldTransitionProposalV1,
): WorldHeavenViewV1 {
  const doctrine = doctrineForActor(proposal.actor);
  return {
    version: 1,
    world: {
      worldId: assembly.world.worldId,
      revision: assembly.world.revision,
      tick: assembly.world.tick,
      ticksPerWorldDay: WORLD_SIMULATION_SEED_METADATA.ticksPerWorldDay,
      season: WORLD_SIMULATION_SEED_METADATA.startSeason,
    },
    proposal,
    resources: assembly.catalog.resources,
    locations: assembly.catalog.locations
      .map((location) => {
        const seed = locationSeed(location);
        return {
          key: worldLocationKey(location),
          location,
          displayName: seed?.displayName ?? worldLocationKey(location),
          role: seed?.role.text ?? '',
        };
      })
      .sort((left, right) => left.key.localeCompare(right.key)),
    actors: buildPublicActors(assembly),
    externals: assembly.catalog.externals,
    items: assembly.catalog.items,
    storyProtection: assembly.catalog.storyProtection,
    stewardedLocationsByActor:
      assembly.catalog.stewardedLocationsByActor,
    knownEvidenceByActor: assembly.catalog.knownEvidenceByActor,
    state: {
      stocks: assembly.state.stocks,
      cohorts: assembly.state.cohorts,
      caches: assembly.state.caches,
      npcStates: assembly.state.npcStates,
      doctrines: assembly.state.doctrines,
      schedules: assembly.state.schedules,
      ledger: assembly.state.ledger,
      relationsExcluded: true,
    },
    actorDoctrine: doctrine
      ? publicDoctrineView(doctrine, authorizedStoryKeysFor(doctrine))
      : null,
  };
}

@Injectable()
export class WorldSimulationActorViewService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: DbClient) {}

  async build(subject: WorldAgentSubjectId): Promise<WorldAgentViewV1> {
    const definition = SUBJECTS[subject];
    if (!definition) {
      throw new WorldSimulationNotFoundError('agent subject', subject);
    }
    return this.buildForActor(subject, definition.actor);
  }

  async buildForActor(
    subject: WorldAgentSubjectId,
    actor: WorldActorRef,
  ): Promise<WorldAgentViewV1> {
    return withWorldSimulationStateSnapshot(this.db, async (tx) => {
      const assembly = await assembleWorldSimulationState(tx);
      const actorRow = await getActorByKey(
        tx,
        assembly.world.worldId,
        worldActorKey(actor),
      );
      return buildActorView({ assembly, subject, actor, actorRow });
    });
  }
}
