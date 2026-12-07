import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import type { DbClient } from '@server/lib/drizzle/db.js';
import { readWorldSimulationStateSnapshot } from './catalogState.js';

@Injectable()
export class WorldSimulationStateService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: DbClient) {}

  async snapshot() {
    const { world, state } = await readWorldSimulationStateSnapshot(this.db);
    return {
      world,
      stocks: state.stocks,
      populations: state.cohorts,
      caches: state.caches,
      npcs: state.npcStates,
      relations: state.relations,
      doctrines: state.doctrines,
      schedules: state.schedules,
      ledger: state.ledger,
    };
  }
}
