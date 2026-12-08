# World-simulation writer boundary

All writes to `wanjiedaoyou_world_simulation_*` tables must go through this directory. The repositories are the only supported writers because they validate every nested JSON family with the owning domain/contract Zod schema before insert or update.

The generated PostgreSQL `CHECK` constraints are defense-in-depth for top-level identities, enums, revisions, hashes, foreign-key chains and array element discriminators. They intentionally do not reimplement the full strict nested schemas. Direct SQL or administrative writers that bypass these repositories are unsupported and can persist rows that the application readers reject.

| Nested family | Validating schema |
| --- | --- |
| World location references | `WorldLocationRefSchema`, `WorldLocationRefSchema` canonical keys |
| Resource definitions | `WorldResourceKindV1Schema` |
| Actor identities and aliases | `WorldNpcIdentityV1Schema` / `WorldFactionIdentityV1Schema` rules and `WorldNpcAliasSchema` |
| Proposal intent and program | `WorldTransitionProposalV1Schema` (`WorldTransitionIntentSchema`, `WorldMutationProgramV1Schema`) |
| Internal system/world proposal | `WorldSystemTransitionProposalV1Schema` (repository-local; public submissions still reject the world actor) |
| Verdict record, changes and adjudicated program | `WorldTransitionVerdictRecordV1Schema` (`WorldTransitionVerdictV1Schema`, `WorldProgramChangeSchema`) |
| Applied/stale application receipts | `WorldTransitionApplicationReceiptV1Schema` (`WorldTransitionAppliedV1Schema`) |
| Applied facts and ledger references | `WorldFactV1Schema` and `WorldLedgerRefSchema` |
| Cache items | `WorldCacheV1Schema` (`WorldCacheItemSchema`) |
| NPC-player relation evidence | `WorldNpcPlayerRelationV1Schema` |
| Doctrine revision evidence | `WorldDoctrineRevisionV1Schema` |
| Schedule intent | `WorldTransitionIntentSchema` |
| Ledger account references | `WorldResourceLedgerAccountRefSchema` and canonical account keys |
| Ledger movements and folded balances | `WorldLedgerReason` (`growth` or a transfer reason) and `WorldSimulationLedgerBalanceV1Schema` |
| Schedule state provenance | `WorldSimulationScheduleV1Schema` (seed: no application and revision 0; executor: an applied source receipt whose `toWorldRevision` equals the persisted revision) |
| Schedule recurrence and handler routing | `repeat_every_ticks` (null or 1..3650) and `handler_key` (`WorldStableIdSchema`) validated by `scheduleRepository`; the SQL checks mirror scalar bounds only |
| Player discoveries | `WorldPlayerDiscoveryV1Schema` (repository-local; first write per world/player/subject wins) |
| Player action receipts | `WorldPlayerActionV1Schema` (repository-local; request fingerprint, before/after world and entity revisions, item/amount result) |

When adding a world-simulation table or nested JSON field, add its Zod validation to the owning repository in the same change. Do not rely on the SQL checks as the primary parser, and do not add a second raw SQL write path for convenience.

Player identity is the cultivator UUID supplied by the server session. It is a protocol actor and is never inserted into `wanjiedaoyou_world_simulation_actors` or the content catalog. The player action and discovery tables therefore carry no cultivator foreign key: deleting a character must never cascade into these permanent audit rows, and the world foreign key is `ON DELETE RESTRICT`. Action results reference item identities and canonical decimal amount strings only; player inventory rows and resource events stay outside the world-simulation tables and are committed by the player inventory path.

## Cache escrow and player-bag externals

The Baishui living slice accounts ledger-tracked cache and bag items through two runtime catalog externals that are added by catalog assembly and deliberately stay out of the hashed seed payload:

| External id | Meaning |
| --- | --- |
| `asset.world.cache-storage` | Item quantity physically held in available location caches |
| `asset.world.player-bags` | Item quantity held in all player inventories combined |

`game-rules` rejects stock transfers and folded balances that reference an external id missing from the catalog. Keep the catalog assembly registration and `WORLD_LEDGER_EXTERNAL_IDS` in `ledgerRepository.ts` on the same two values; do not move them into `WORLD_SIMULATION_SEED_PAYLOAD` because that would rewrite seed identity.

The conservation identity for `herb.baijie-root` is the sum of location stock amounts plus folded actor, escrow and external balances, which must equal the initial stock plus recorded growth. The terminal demo moves the three herbs `foothill-pavilion -> changqi -> cache-storage` before `cache.create`, so the cache mirrors the escrowed quantity while the pharmacy tally and gatherer knife remain non-ledger fixed items. Player harvest writes a `location -> player-bags` transfer with reason `harvest` in the same `PlayerCommandExecutor` transaction as the inventory grant and stock CAS. Player claim writes `cache-storage -> player-bags` with reason `other` and then grants the inventory; a full bag rolls the whole transaction back, including every ledger leg. If the cache's escrow is short, the claim first calls the same guarded `ensureWorldCacheEscrowBacking` helper inside the claim transaction, so a legacy available cache is funded from its source actor before the claim leg.

Player ledger entries carry `applicationId = null` and `factIndex = null` because they are not part of an applied world transition. Their `worldRevision` is the action's post-revision, and the player action receipt replay guard prevents a retried request from appending a second transfer. Do not attach player entries to a receipt or invent a fact index for them.

### Legacy caches without escrow

Caches created before this escrow existed have no `cache-storage` balance. The shared `ensureWorldCacheEscrowBacking` helper detects an available cache whose escrow is short and backfills `actor(sourceActor) -> cache-storage` for the exact shortfall; it never mints and is idempotent through folded balances. The internal terminal-demo bootstrap calls it while holding the world and cache row locks, and the player claim path calls it in the claim transaction so a legacy available cache is funded before `cache-storage -> player-bags`. If the source actor cannot cover the shortfall, the operation fails with an integrity error instead of folding a negative balance.

Reset local demo data deliberately when an old cache cannot be reconciled: delete the `wanjiedaoyou_world_simulation_*` rows (or recreate the local database), call `POST /internal/world-simulation/seed`, then `POST /internal/world-simulation/terminal-demo` again. Claimed legacy caches are not retroactively reconciled because the original claim already handed items to a player inventory that the permanent ledger cannot rewrite.

`cache-storage` is one per-world bucket, matching the V1 slice with a single terminal cache. Future third-party cache claims, cache decay and per-player bag accounting need explicit ledger legs of their own; do not infer them from cache rows alone.

Schedule provenance is an application-level invariant that SQL cannot express as a cross-table `CHECK`: a seed schedule has no source application and creation revision 0, while an application-created schedule must reference a stored applied receipt whose `toWorldRevision` exactly equals its creation revision. Both schedule writers enforce this, and `listSchedules` revalidates persisted rows so malformed direct-SQL rows are rejected during state assembly.

## Clock and recurring schedules

`wanjiedaoyou_world_simulation_worlds.clock_settled_at` is the wall-clock anchor of the last settled clock pass; null marks a legacy world that the runtime clock has not initialized yet. `clockRepository` lists due worlds and can claim them with `FOR UPDATE SKIP LOCKED`. `worldStateRepository.lockWorldClock` re-reads the world row under `FOR UPDATE`; `initializeWorldClockAnchor` sets a missing anchor without advancing time, and `advanceWorldClock` moves time.

A clock tick is a committed world state change: `advanceWorldClock` advances `tick` by the exact positive step and `revision` by one, with CAS on both the expected revision and expected tick. The runtime must settle every due schedule, growth settlement and movement for the current tick in the same transaction before advancing, because a proposal or player action that observed the previous revision/tick is stale and must be re-proposed. The helper only writes `tick + step`, never an absolute tick, so time cannot move backwards.

`repeat_every_ticks` is null for one-shot schedules and a positive tick count (1..3650) for recurring ones. `handler_key` is a nullable stable identifier used for deterministic runtime routing. Both fields are creation-time identity in `insertScheduleIfAbsent`; legacy seed rows with null values keep working as one-shot schedules. `completeRecurringSchedule` completes one occurrence atomically by moving `due_tick` to `previous due_tick + repeat_every_ticks`, resetting the row to pending and clearing the lease, while `claimedBy`/`leaseToken` fencing makes a retried completion a no-op. Creation provenance (`source_application_id`, `source_world_revision`) is immutable across rescheduling so `listSchedules` keeps validating the original receipt chain. One-shot rows use `completeSchedule`.
