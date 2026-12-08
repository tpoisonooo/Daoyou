import type { WorldStateV1 } from '@daoyou/game-domain/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import type { DbClient, DbTransaction } from '@server/lib/drizzle/db.js';
import {
  insertActorIfAbsent,
  insertDoctrineRevisionIfAbsent,
  insertNpcStateIfAbsent,
} from '@server/lib/repositories/world-simulation/actorRepository.js';
import { insertLocationIfAbsent } from '@server/lib/repositories/world-simulation/locationRepository.js';
import { insertPopulationCohortIfAbsent } from '@server/lib/repositories/world-simulation/populationRepository.js';
import { insertResourceKindIfAbsent } from '@server/lib/repositories/world-simulation/resourceKindRepository.js';
import { insertScheduleIfAbsent } from '@server/lib/repositories/world-simulation/scheduleRepository.js';
import { insertLocationStockIfAbsent } from '@server/lib/repositories/world-simulation/stockRepository.js';
import { insertWorldIfAbsent } from '@server/lib/repositories/world-simulation/worldStateRepository.js';
import { assembleWorldSimulationState } from './catalogState.js';
import type { WorldSeedPlan } from './seedPlan.js';
import { buildBaishuiSeedPlan } from './seedPlan.js';

export interface WorldSeedCreatedCounts {
  world: number;
  locations: number;
  resourceKinds: number;
  actors: number;
  npcStates: number;
  doctrineRevisions: number;
  stocks: number;
  cohorts: number;
  schedules: number;
}

export interface WorldSeedResult {
  world: WorldStateV1;
  seedHash: string;
  seedVersion: number;
  created: WorldSeedCreatedCounts;
}

async function insertSeedPlan(
  tx: DbTransaction,
  plan: WorldSeedPlan,
): Promise<WorldSeedCreatedCounts> {
  const created: WorldSeedCreatedCounts = {
    world: 0,
    locations: 0,
    resourceKinds: 0,
    actors: 0,
    npcStates: 0,
    doctrineRevisions: 0,
    stocks: 0,
    cohorts: 0,
    schedules: 0,
  };

  const world = await insertWorldIfAbsent(tx, plan.world);
  if (world.created) created.world += 1;

  for (const location of plan.locations) {
    const result = await insertLocationIfAbsent(
      tx,
      plan.world.worldId,
      location,
    );
    if (result.created) created.locations += 1;
  }
  for (const resource of plan.resourceKinds) {
    const result = await insertResourceKindIfAbsent(
      tx,
      plan.world.worldId,
      resource,
    );
    if (result.created) created.resourceKinds += 1;
  }
  for (const actor of plan.actors) {
    const result = await insertActorIfAbsent(tx, actor);
    if (result.created) created.actors += 1;
  }
  for (const npcState of plan.npcStates) {
    const result = await insertNpcStateIfAbsent(tx, npcState);
    if (result.created) created.npcStates += 1;
  }
  for (const revision of plan.doctrineRevisions) {
    const result = await insertDoctrineRevisionIfAbsent(tx, revision);
    if (result.created) created.doctrineRevisions += 1;
  }
  for (const stock of plan.stocks) {
    const result = await insertLocationStockIfAbsent(tx, stock);
    if (result.created) created.stocks += 1;
  }
  for (const cohort of plan.cohorts) {
    const result = await insertPopulationCohortIfAbsent(tx, cohort);
    if (result.created) created.cohorts += 1;
  }
  for (const schedule of plan.schedules) {
    const result = await insertScheduleIfAbsent(tx, {
      worldId: plan.world.worldId,
      scheduleId: schedule.scheduleId,
      dueTick: schedule.dueTick,
      repeatEveryTicks: schedule.repeatEveryTicks,
      handlerKey: schedule.handlerKey,
      actor: schedule.actor,
      intent: schedule.intent,
      sourceWorldRevision: 0,
    });
    if (result.created) created.schedules += 1;
  }
  return created;
}

@Injectable()
export class WorldSimulationSeedService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: DbClient) {}

  /**
   * Idempotent Baishui initialization. The runtime seed hash is verified before
   * any row is written, and every dependent row is inserted in one transaction.
   */
  async initialize(): Promise<WorldSeedResult> {
    const plan = buildBaishuiSeedPlan();
    const created = await this.db.transaction(async (tx) => {
      const counts = await insertSeedPlan(tx, plan);
      // Read the complete seeded state in the same transaction so a row the
      // state assembler cannot resolve rolls the initialization back.
      await assembleWorldSimulationState(tx);
      return counts;
    });
    const state = await assembleWorldSimulationState(this.db);
    return {
      world: state.world,
      seedHash: state.world.seedHash,
      seedVersion: state.world.seedVersion,
      created,
    };
  }
}
