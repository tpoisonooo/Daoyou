# World-simulation writer boundary

All writes to `wanjiedaoyou_world_simulation_*` tables must go through this directory. The
repositories are the only supported writers because they validate every nested JSON family with the
owning domain/contract Zod schema before insert or update.

The generated PostgreSQL `CHECK` constraints are defense-in-depth for top-level identities, enums,
revisions, hashes, foreign-key chains and array element discriminators. They intentionally do not
reimplement the full strict nested schemas. Direct SQL or administrative writers that bypass these
repositories are unsupported and can persist rows that the application readers reject.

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

When adding a world-simulation table or nested JSON field, add its Zod validation to the owning
repository in the same change. Do not rely on the SQL checks as the primary parser, and do not add a
second raw SQL write path for convenience.

Schedule provenance is an application-level invariant that SQL cannot express as a cross-table
`CHECK`: a seed schedule has no source application and creation revision 0, while an
application-created schedule must reference a stored applied receipt whose `toWorldRevision` exactly
equals its creation revision. Both schedule writers enforce this, and `listSchedules` revalidates
persisted rows so malformed direct-SQL rows are rejected during state assembly.
