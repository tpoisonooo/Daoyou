import type { WorldTransitionApplicationReceiptV1 } from '@daoyou/contracts/world-simulation';
import {
  CHANGQI_CACHE_TEMPLATE,
  CHANGQI_TERMINAL_DEMO,
  WORLD_SIMULATION_SEED_PAYLOAD,
  WORLD_SIMULATION_WORLD_ID,
} from '@daoyou/game-content/world-simulation';
import {
  WorldMutationProgramV1Schema,
  parseWorldAmount,
  sameWorldActor,
  sameWorldLocation,
  type WorldMutationProgramV1,
  type WorldStateV1,
} from '@daoyou/game-domain/world-simulation';
import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE } from '@server/database/database.service.js';
import type { DbClient } from '@server/lib/drizzle/db.js';
import { withRedisLock } from '@server/lib/redis/lock.js';
import {
  getCache,
  lockCache,
} from '@server/lib/repositories/world-simulation/cacheRepository.js';
import { WorldSimulationIntegrityError } from '@server/lib/repositories/world-simulation/errors.js';
import {
  WORLD_LEDGER_EXTERNAL_IDS,
  ensureWorldCacheEscrowBacking,
  worldLedgerCacheQuantities,
  worldLedgerItemResourceIndex,
} from '@server/lib/repositories/world-simulation/ledgerRepository.js';
import {
  getVerdictForProposal,
  listWorldProposalsByIdempotencyPrefix,
  type WorldSystemTransitionProposalV1,
} from '@server/lib/repositories/world-simulation/proposalRepository.js';
import { getApplicationReceipt } from '@server/lib/repositories/world-simulation/transitionReceiptRepository.js';
import {
  lockWorldState,
  readWorldStateOrThrow,
} from '@server/lib/repositories/world-simulation/worldStateRepository.js';
import { randomUUID } from 'node:crypto';
import {
  assembleWorldSimulationState,
  type WorldStateAssembly,
} from '../application/catalogState.js';
import { WorldSimulationExecutorService } from '../application/executor.js';
import { hashWorldMutationProgram } from '../application/programHash.js';
import { WorldSimulationProposalService } from '../application/proposals.js';
import { verifyBaishuiSeedContent } from '../application/seedPlan.js';
import { WorldPlayerError } from './playerErrors.js';

const WORLD_ID = WORLD_SIMULATION_WORLD_ID;
const DEMO = CHANGQI_TERMINAL_DEMO;
const IDEMPOTENCY_PREFIX = `terminal-demo:${DEMO.demoId}:`;
const REQUIRED_FACT_KINDS = [
  'stock.transferred',
  'npc.terminated',
  'cache.created',
  'population.transitioned',
] as const;

const LEDGER_ITEM_RESOURCES = worldLedgerItemResourceIndex(
  WORLD_SIMULATION_SEED_PAYLOAD.resources.map((seed) => ({
    resourceId: seed.resource.resourceId,
    itemIds: seed.itemIds,
  })),
);

function findNpcState(assembly: WorldStateAssembly) {
  const state = assembly.state.npcStates.find((candidate) =>
    sameWorldActor(candidate.npc, DEMO.npc),
  );
  if (!state) {
    throw new WorldSimulationIntegrityError(
      'terminal demo',
      DEMO.demoId,
      'the Changqi NPC state is missing',
    );
  }
  return state;
}

function findCohort(assembly: WorldStateAssembly) {
  const cohort = assembly.state.cohorts.find(
    (candidate) =>
      candidate.cohort.cohortId === DEMO.populationTransition.cohort.cohortId,
  );
  if (!cohort) {
    throw new WorldSimulationIntegrityError(
      'terminal demo',
      DEMO.demoId,
      'the Baishui town population cohort is missing',
    );
  }
  return cohort;
}

/**
 * The canonical terminal program is content, not player input: the three
 * harvested herbs move from the foothill stock into Changqi's hands, then into
 * the cache-storage escrow before the cache appears, Changqi dies, and the town
 * cohort loses one resident. The cache item list and the escrow must describe
 * the same herb quantity or the cache would duplicate ledger-backed stock.
 */
export function buildTerminalDemoProgram(
  assembly: WorldStateAssembly,
): WorldMutationProgramV1 {
  if (!DEMO.deterministic || DEMO.requiresLlm) {
    throw new WorldSimulationIntegrityError(
      'terminal demo',
      DEMO.demoId,
      'the terminal demo must stay deterministic and LLM-free',
    );
  }
  const npcState = findNpcState(assembly);
  const cohort = findCohort(assembly);
  const escrowed = worldLedgerCacheQuantities(
    CHANGQI_CACHE_TEMPLATE.items,
    LEDGER_ITEM_RESOURCES,
  ).find(
    (item) => item.resourceId === DEMO.preTerminalHarvest.stock.resourceId,
  );
  if (!escrowed || escrowed.quantity !== DEMO.preTerminalHarvest.amount) {
    throw new WorldSimulationIntegrityError(
      'terminal demo',
      DEMO.demoId,
      'the cache herb quantity does not match the pre-terminal harvest',
    );
  }
  const stock = assembly.state.stocks.find(
    (candidate) =>
      sameWorldLocation(
        candidate.stock.location,
        DEMO.preTerminalHarvest.stock.location,
      ) &&
      candidate.stock.resourceId === DEMO.preTerminalHarvest.stock.resourceId,
  );
  if (
    !stock ||
    parseWorldAmount(stock.amount) <
      parseWorldAmount(DEMO.preTerminalHarvest.amount)
  ) {
    throw new WorldPlayerError(
      'WORLD_TERMINAL_REJECTED',
      409,
      '柳坡现存的白节根不足以演示常青的最后一采。',
    );
  }
  return WorldMutationProgramV1Schema.parse({
    version: 1,
    kind: 'world.mutation.program',
    ops: [
      {
        op: 'stock.transfer',
        from: {
          resourceId: DEMO.preTerminalHarvest.stock.resourceId,
          account: {
            kind: 'location',
            location: DEMO.preTerminalHarvest.stock.location,
          },
        },
        to: {
          resourceId: DEMO.preTerminalHarvest.stock.resourceId,
          account: { kind: 'actor', actor: DEMO.npc },
        },
        amount: DEMO.preTerminalHarvest.amount,
        reason: DEMO.preTerminalHarvest.reason,
      },
      {
        op: 'stock.transfer',
        from: {
          resourceId: escrowed.resourceId,
          account: { kind: 'actor', actor: DEMO.npc },
        },
        to: {
          resourceId: escrowed.resourceId,
          account: {
            kind: 'external',
            externalId: WORLD_LEDGER_EXTERNAL_IDS.cacheStorage,
          },
        },
        amount: escrowed.quantity,
        reason: 'other',
      },
      {
        op: 'npc.terminal',
        npc: DEMO.npc,
        expectedRevision: npcState.revision,
        fromStatus: 'active',
        toStatus: 'dead',
        location: DEMO.location,
        cause: DEMO.cause,
        evidenceRefs: DEMO.evidenceRefs,
      },
      {
        op: 'cache.create',
        cacheId: DEMO.cacheId,
        location: DEMO.location,
        sourceActor: DEMO.npc,
        items: CHANGQI_CACHE_TEMPLATE.items,
      },
      {
        op: 'population.transition',
        cohort: DEMO.populationTransition.cohort,
        expectedRevision: cohort.revision,
        births: DEMO.populationTransition.births,
        deaths: DEMO.populationTransition.deaths,
        arrivals: DEMO.populationTransition.arrivals,
        departures: DEMO.populationTransition.departures,
      },
    ],
  });
}

function buildTerminalProposal(
  world: WorldStateV1,
  program: WorldMutationProgramV1,
): WorldSystemTransitionProposalV1 {
  return {
    version: 1,
    kind: 'world.transition.proposed',
    proposalId: randomUUID(),
    worldId: WORLD_ID,
    tick: DEMO.atTick,
    baseWorldRevision: world.revision,
    actor: { kind: 'world', id: WORLD_ID },
    intent: {
      summary: DEMO.narrativeSummary.text,
      rationale:
        '确定性系统事件：常青在柳坡遇巡山号后失足死亡，遗物留在坡上。由内容事实生成，不调用 LLM，不读取玩家输入。',
      knowledgeRefs: DEMO.evidenceRefs,
    },
    originalProgram: program,
    originalProgramHash: hashWorldMutationProgram(program),
    idempotencyKey: `${IDEMPOTENCY_PREFIX}rev-${world.revision}`,
    createdAt: new Date().toISOString(),
  };
}

type AppliedReceipt = Extract<
  WorldTransitionApplicationReceiptV1,
  { status: 'applied' }
>;

function assertExpectedFacts(cacheId: string, receipt: AppliedReceipt) {
  const kinds = new Set(receipt.applied.facts.map((fact) => fact.kind));
  for (const kind of REQUIRED_FACT_KINDS) {
    if (!kinds.has(kind)) {
      throw new WorldSimulationIntegrityError(
        'terminal demo',
        cacheId,
        `the applied transition is missing the ${kind} fact`,
      );
    }
  }
}

@Injectable()
export class WorldTerminalDemoService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: DbClient,
    @Inject(WorldSimulationProposalService)
    private readonly proposals: WorldSimulationProposalService,
    @Inject(WorldSimulationExecutorService)
    private readonly executor: WorldSimulationExecutorService,
  ) {}

  async bootstrap() {
    verifyBaishuiSeedContent();
    return withRedisLock(
      {
        key: 'lock:world-simulation:terminal-demo',
        context: 'world-simulation:terminal-demo',
        timeoutMs: 60_000,
        retries: 3,
        delayMs: 100,
      },
      async () => {
        const existing = await listWorldProposalsByIdempotencyPrefix(
          this.db,
          WORLD_ID,
          IDEMPOTENCY_PREFIX,
        );
        for (const proposal of existing) {
          const receipt = await getApplicationReceipt(
            this.db,
            WORLD_ID,
            proposal.proposalId,
          );
          if (receipt?.status !== 'applied') continue;
          const verdict = await getVerdictForProposal(
            this.db,
            proposal.proposalId,
          );
          await this.assertCacheExists();
          assertExpectedFacts(DEMO.cacheId, receipt);
          const escrowEntryIds = await this.ensureCacheEscrowBacking();
          return {
            created: false,
            alreadyApplied: true,
            proposalId: proposal.proposalId,
            verdictId: verdict?.verdict.verdictId ?? null,
            receipt,
            cacheId: DEMO.cacheId,
            escrowEntryIds,
          };
        }

        for (let attempt = 0; attempt < 3; attempt += 1) {
          const world = await readWorldStateOrThrow(this.db, WORLD_ID);
          const current = await listWorldProposalsByIdempotencyPrefix(
            this.db,
            WORLD_ID,
            IDEMPOTENCY_PREFIX,
          );
          const reusable = current.find(
            (proposal) => proposal.baseWorldRevision === world.revision,
          );
          let proposalId: string;
          if (reusable) {
            proposalId = reusable.proposalId;
          } else {
            const assembly = await assembleWorldSimulationState(this.db);
            const submitted = await this.proposals.submitSystem({
              version: 1,
              kind: 'world.transition.proposal.submission',
              proposal: buildTerminalProposal(
                world,
                buildTerminalDemoProgram(assembly),
              ),
            });
            proposalId = submitted.proposal.proposalId;
          }
          let verdict = await getVerdictForProposal(this.db, proposalId);
          if (!verdict) {
            verdict = (await this.proposals.adjudicate({ proposalId })).verdict;
          }
          const outcome = await this.executor.apply({
            proposalId,
            verdictId: verdict.verdict.verdictId,
          });
          if (outcome.status === 'applied') {
            await this.assertCacheExists();
            assertExpectedFacts(DEMO.cacheId, outcome.receipt);
            const escrowEntryIds = await this.ensureCacheEscrowBacking();
            return {
              created: true,
              alreadyApplied: false,
              proposalId,
              verdictId: verdict.verdict.verdictId,
              receipt: outcome.receipt,
              cacheId: DEMO.cacheId,
              escrowEntryIds,
            };
          }
          if (outcome.status === 'rejected') {
            throw new WorldPlayerError(
              'WORLD_TERMINAL_REJECTED',
              409,
              `常青遗藏示范被规则拒绝：${verdict.verdict.rationale}`,
            );
          }
        }
        throw new WorldPlayerError(
          'WORLD_STALE_REVISION',
          409,
          '世界持续变化，示范遗藏没有落地；请稍后再试。',
        );
      },
    );
  }

  /**
   * Older local demos created the cache before cache-storage escrow existed, so
   * the same herbs were counted both in the source actor's ledger account and
   * in the cache. The shared ledger helper backfills that actor only and never
   * mints; balance checks keep repeated bootstraps idempotent.
   */
  private async ensureCacheEscrowBacking(): Promise<string[]> {
    return this.db.transaction(async (tx) => {
      const world = await lockWorldState(tx, WORLD_ID);
      const cache = await lockCache(tx, WORLD_ID, DEMO.cacheId);
      if (cache.status !== 'available') return [];
      return ensureWorldCacheEscrowBacking(tx, {
        worldId: WORLD_ID,
        worldRevision: world.revision,
        backingRef: DEMO.cacheId,
        sourceActor: cache.sourceActor,
        items: worldLedgerCacheQuantities(cache.items, LEDGER_ITEM_RESOURCES),
      });
    });
  }

  private async assertCacheExists(): Promise<void> {
    const cache = await getCache(this.db, WORLD_ID, DEMO.cacheId);
    if (!cache) {
      throw new WorldSimulationIntegrityError(
        'terminal demo',
        DEMO.cacheId,
        'the applied transition did not create the Changqi cache',
      );
    }
  }
}
