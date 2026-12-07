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
  type WorldMutationProgramV1,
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

/**
 * The one authoritative actor knowledge allowlist. Every source-bearing
 * projection in an actor view is checked against these keys; text whose source
 * refs are not all allowed is omitted instead of being softened.
 */
export interface WorldActorEvidenceAllowlist {
  refs: WorldAgentEvidenceView[];
  keys: ReadonlySet<string>;
}

const UNSAFE_ACTOR_TEXT_PATTERNS: readonly RegExp[] = [
  /第[一二三四五六七八九十百零〇两\d]+章/u,
  /剧情/u,
  /静默区/u,
  /假灯/u,
  /阵旗/u,
  /旧泊位/u,
  /常青[^。；]*死/u,
  /死[^。；]*常青/u,
  /死因/u,
];

function actorTextAllowed(text: string): boolean {
  return !UNSAFE_ACTOR_TEXT_PATTERNS.some((pattern) => pattern.test(text));
}

function statementAllowed(
  statement: {
    text: string;
    sourceRefs: readonly WorldKnowledgeRef[];
  },
  allowedKeys: ReadonlySet<string>,
): boolean {
  return (
    actorTextAllowed(statement.text) &&
    statement.sourceRefs.every((ref) =>
      allowedKeys.has(worldEvidenceKey(ref)),
    )
  );
}

function visibleTexts(
  statements: readonly {
    text: string;
    sourceRefs: readonly WorldKnowledgeRef[];
  }[],
  allowedKeys: ReadonlySet<string>,
): string[] {
  return statements
    .filter((statement) => statementAllowed(statement, allowedKeys))
    .map(textOf);
}

function visibleText(
  statement: { text: string; sourceRefs: readonly WorldKnowledgeRef[] },
  allowedKeys: ReadonlySet<string>,
): string {
  return statementAllowed(statement, allowedKeys) ? statement.text : '';
}

function authorizedStoryKeysFor(seed: WorldDoctrineSeedV1): Set<string> {
  return new Set(
    seed.sourceRefs
      .filter((ref) => ref.source === 'story-beat')
      .map(worldEvidenceKey),
  );
}

function doctrineView(
  seed: WorldDoctrineSeedV1,
  allowedKeys: ReadonlySet<string>,
): WorldAgentDoctrineView {
  return {
    doctrineRef: seed.doctrineRef,
    displayName: seed.displayName,
    stableCore: visibleTexts(seed.stableCore, allowedKeys),
    publicClaim: visibleText(seed.publicClaim, allowedKeys),
    actualStrategy: visibleTexts(seed.actualStrategy, allowedKeys),
    privateDoubt: visibleText(seed.privateDoubt, allowedKeys),
    sevenSeeds: {
      irreplaceableAdvantage: visibleText(
        seed.sevenSeeds.irreplaceableAdvantage,
        allowedKeys,
      ),
      externalDependency: visibleText(
        seed.sevenSeeds.externalDependency,
        allowedKeys,
      ),
      ongoingUpkeep: visibleText(
        seed.sevenSeeds.ongoingUpkeep,
        allowedKeys,
      ),
      bindingObligation: visibleText(
        seed.sevenSeeds.bindingObligation,
        allowedKeys,
      ),
      approachingPressure: visibleText(
        seed.sevenSeeds.approachingPressure,
        allowedKeys,
      ),
      relationToAnotherSubject: visibleText(
        seed.sevenSeeds.relationToAnotherSubject,
        allowedKeys,
      ),
      unacknowledgedExit: visibleText(
        seed.sevenSeeds.unacknowledgedExit,
        allowedKeys,
      ),
    },
    knowledgeBoundary: {
      knows: visibleTexts(seed.knowledgeBoundary.knows, allowedKeys),
      unknown: visibleTexts(seed.knowledgeBoundary.unknown, allowedKeys),
      inferableButFallible: visibleTexts(
        seed.knowledgeBoundary.inferableButFallible,
        allowedKeys,
      ),
    },
    initialPressures: visibleTexts(seed.initialPressures, allowedKeys),
    failureModes: visibleTexts(seed.failureModes, allowedKeys),
    allowedChanges: visibleTexts(seed.allowedChanges, allowedKeys),
    forbiddenChanges: visibleTexts(seed.forbiddenChanges, allowedKeys),
    storyProtectionConstraints: visibleTexts(
      seed.storyProtectionConstraints,
      allowedKeys,
    ),
  };
}

export function publicDoctrineView(
  seed: WorldDoctrineSeedV1,
  allowedKeys: ReadonlySet<string>,
): WorldAgentDoctrinePublicView {
  return {
    doctrineRef: seed.doctrineRef,
    displayName: seed.displayName,
    stableCore: visibleTexts(seed.stableCore, allowedKeys),
    publicClaim: visibleText(seed.publicClaim, allowedKeys),
    actualStrategy: visibleTexts(seed.actualStrategy, allowedKeys),
    knowledgeBoundary: {
      knows: visibleTexts(seed.knowledgeBoundary.knows, allowedKeys),
      unknown: visibleTexts(seed.knowledgeBoundary.unknown, allowedKeys),
      inferableButFallible: visibleTexts(
        seed.knowledgeBoundary.inferableButFallible,
        allowedKeys,
      ),
    },
    allowedChanges: visibleTexts(seed.allowedChanges, allowedKeys),
    forbiddenChanges: visibleTexts(seed.forbiddenChanges, allowedKeys),
    storyProtectionConstraints: visibleTexts(
      seed.storyProtectionConstraints,
      allowedKeys,
    ),
  };
}

/**
 * Agent evidence is stricter than the rules catalog: the catalog also carries
 * schedule provenance refs, while a subject may cite only its own doctrine
 * sources plus its own non-story schedule observations. Story refs require an
 * explicit top-level doctrine source so unrevealed plot facts cannot be used.
 */
export function actorEvidenceAllowlist(
  assembly: WorldStateAssembly,
  actor: WorldActorRef,
): WorldActorEvidenceAllowlist {
  const doctrine = doctrineForActor(actor);
  const authorizedStoryKeys = doctrine
    ? authorizedStoryKeysFor(doctrine)
    : new Set<string>();
  const actorKey = worldActorKey(actor);
  const evidence = new Map<string, WorldAgentEvidenceView>();
  const add = (ref: WorldKnowledgeRef) => {
    if (ref.source === 'proposal' || ref.source === 'verdict') return;
    const key = worldEvidenceKey(ref);
    if (ref.source === 'story-beat' && !authorizedStoryKeys.has(key)) {
      return;
    }
    evidence.set(key, { key, source: ref.source, refId: ref.refId });
  };
  for (const ref of doctrine?.sourceRefs ?? []) add(ref);
  for (const schedule of assembly.state.schedules) {
    if (worldActorKey(schedule.actor) !== actorKey) continue;
    for (const ref of schedule.intent.knowledgeRefs) add(ref);
  }
  const refs = [...evidence.values()].sort((left, right) =>
    left.key.localeCompare(right.key),
  );
  return { refs, keys: new Set(refs.map((ref) => ref.key)) };
}

export function checkIntentEvidenceAgainstAllowlist(
  refs: readonly WorldKnowledgeRef[],
  allowedKeys: ReadonlySet<string>,
): string | null {
  const seen = new Set<string>();
  for (const ref of refs) {
    const key = worldEvidenceKey(ref);
    if (seen.has(key)) {
      return `Evidence ${key} is repeated`;
    }
    seen.add(key);
    if (ref.source === 'proposal' || ref.source === 'verdict') {
      return `Evidence ${key} is a decision, not an observation`;
    }
    if (!allowedKeys.has(key)) {
      return `Evidence ${key} is outside the actor's clipped knowledge`;
    }
  }
  return null;
}

export function checkProgramEvidenceAgainstAllowlist(
  program: WorldMutationProgramV1,
  allowedKeys: ReadonlySet<string>,
): string | null {
  for (const [index, op] of program.ops.entries()) {
    const refs =
      op.op === 'npc.terminal' || op.op === 'relation.upsert'
        ? op.evidenceRefs
        : op.op === 'doctrine.revise'
          ? op.revision.evidenceRefs
          : op.op === 'schedule.create'
            ? op.intent.knowledgeRefs
            : [];
    const issue = checkIntentEvidenceAgainstAllowlist(refs, allowedKeys);
    if (issue) return `Operation ${index} (${op.op}): ${issue}`;
  }
  return null;
}

function locationSeed(location: WorldLocationRef): WorldLocationSeedV1 | null {
  return LOCATION_SEEDS.get(worldLocationKey(location)) ?? null;
}

function visiblePressures(
  seed: WorldLocationSeedV1 | null,
  allowedKeys: ReadonlySet<string>,
): WorldAgentVisiblePressure[] {
  if (!seed) return [];
  return seed.pressures
    .filter((pressure) => {
      const statements = [
        pressure.observableClue,
        pressure.inspectedData,
        pressure.changedBy,
      ];
      return (
        actorTextAllowed(pressure.label) &&
        statements.every((statement) =>
          statementAllowed(statement, allowedKeys),
        )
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
  allowedKeys: ReadonlySet<string>,
): WorldAgentVisibleLocation {
  return {
    key: worldLocationKey(location),
    location,
    displayName: seed?.displayName ?? worldLocationKey(location),
    role: seed ? visibleText(seed.role, allowedKeys) : '',
    observablePressures: visiblePressures(seed, allowedKeys),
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
  allowedKeys: ReadonlySet<string>;
}): WorldAgentVisibleLocation[] {
  const { assembly, actorKey, allowedKeys } = input;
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
        allowedKeys.has(worldEvidenceKey(ref)),
      )
    ) {
      locations.set(key, location);
    }
  }

  return [...locations.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, location]) => {
      const seed = LOCATION_SEEDS.get(key) ?? null;
      return locationView(location, seed, allowedKeys);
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
  allowedKeys: ReadonlySet<string>,
): WorldAgentScheduleView[] {
  const actorKey = worldActorKey(actor);
  return assembly.state.schedules
    .filter((schedule) => worldActorKey(schedule.actor) === actorKey)
    .map((schedule) => {
      const readable =
        schedule.intent.knowledgeRefs.every((ref) =>
          allowedKeys.has(worldEvidenceKey(ref)),
        ) &&
        actorTextAllowed(schedule.intent.summary) &&
        actorTextAllowed(schedule.intent.rationale);
      return {
        scheduleId: schedule.scheduleId,
        dueTick: schedule.dueTick,
        createdRevision: schedule.createdRevision,
        summary: readable ? schedule.intent.summary : '',
        rationale: readable ? schedule.intent.rationale : '',
        evidenceRefKeys: schedule.intent.knowledgeRefs
          .filter((ref) => allowedKeys.has(worldEvidenceKey(ref)))
          .map(worldEvidenceKey),
      };
    })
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
  allowedKeys: ReadonlySet<string>,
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
  const readable =
    head.evidenceRefs.every((ref) =>
      allowedKeys.has(worldEvidenceKey(ref)),
    ) && actorTextAllowed(head.summary);
  return {
    revisionId: head.revisionId,
    doctrineRef: head.doctrineRef,
    summary: readable ? head.summary : '',
    evidenceRefKeys: head.evidenceRefs
      .filter((ref) => allowedKeys.has(worldEvidenceKey(ref)))
      .map(worldEvidenceKey),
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
  const allowlist = actorEvidenceAllowlist(assembly, actor);
  const visibleLocations = buildVisibleLocations({
    assembly,
    actorKey,
    allowedKeys: allowlist.keys,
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
    doctrine: doctrineView(doctrine, allowlist.keys),
    knownEvidence: allowlist.refs,
    visibleLocations,
    visibleStocks: buildVisibleStocks({
      assembly,
      actor,
      actorKey,
      visibleLocationKeys,
    }),
    ownNpcState: buildOwnNpcState(assembly, actor),
    ownPopulation: buildOwnPopulation(assembly, actor),
    ownSchedules: buildOwnSchedules(assembly, actor, allowlist.keys),
    ownDoctrineHead: buildOwnDoctrineHead(
      assembly,
      actor,
      allowlist.keys,
    ),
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
  const allowlist = actorEvidenceAllowlist(assembly, proposal.actor);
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
    actorEvidenceKeys: allowlist.refs.map((ref) => ref.key),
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
      ? publicDoctrineView(doctrine, allowlist.keys)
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
