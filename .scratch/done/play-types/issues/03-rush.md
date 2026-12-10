# 03: Validate and persist Rush actions, recoveries, and net Yard Gain

**What to build:** Validate every Rush branch, including handoffs, keepers, scrambles, kneels, bounded fumbles, safeties, and touchbacks, with correct net field movement.

**Blocked by:** 01.

**Status:** resolved

- [x] Expand all branch prefixes for handoff, keeper, and dropback scramble, plus the separate kneel branch. Classify scrambles as Rush. Reject fumbles during Snap, handoff, or kneel.
- [x] Enforce ordinary endings, tackle before original-run safety, no return or kneel safeties, and zero Event and Play Yard Gain on kneels.
- [x] Implement reusable recovery checks preserving pre-Event possession, recoverer as Related Player, no recovery Main Player, explicit possession changes, and recovered-versus-lost names relative to each immediately preceding fumble.
- [x] End first starting-Team recovery without advance. Allow an opponent's first recovery to return, then at most one further fumble. Either second recovery ends with a playerless tackle and possession change when required; reject third fumbles or later advance.
- [x] Accept recovered and unrecovered original-fumble touchbacks, including no fabricated recovery or Player on the unrecovered branch. Reject other unrecovered fumbles and return-fumble touchbacks; omit loose-ball travel.
- [x] Preserve original Play participants. An 8-yard run and opponent 20-yard return give minus 12 on the Play, plus 8 on run, and plus 20 on return. Touchback net distance uses supplied awarded position.
- [x] Exercise every expanded branch and invalid near-neighbors. Expose shared recovery and movement validation for later Play Types without applying Rush-specific continuation rules universally.
- [x] Verify acceptance, rejection, and exact values through existing completed-batch validation and real DuckDB and flat JSON round trips. Do not add a simulator or a new test harness.
- [x] Update affected model declarations, row mappings, SQL constraints, validated fixtures, executable examples, and stored-database auditing together. Preserve identity, Player membership, Game State, and Clock guarantees.
- [x] Run required project checks. Rebuild and validate the database after schema changes, distinguishing seed loading from queried generated example records.

## Comments

Implemented all 43 expanded Rush branches, named recovery modes, two-fumble bound, safeties, touchbacks, and net Yard Gain. Verification: `npm run check` passed all 75 tests, including expansion of all 160 confirmed branches, complete-Game fixtures validated before use, real in-memory DuckDB and JSON round trips, and invalid-record regressions. `npm run db:rebuild` and `npm run db:validate` passed. The persistent rebuild loaded dimension seeds only; generated example records were verified in memory. Standards and Spec review findings were fixed and re-reviewed with no outstanding findings.
