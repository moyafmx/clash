# 01: Persist the eight Play Types with transition-aware Drive grouping

**What to build:** Store and validate the final Play Type catalogue and optional Drive membership across complete Games, including scoring transitions, without changing global Play identity or Clock guarantees.

**Blocked by:** None (can start immediately).

**Status:** resolved

- [x] Accept all eight confirmed Play Type values throughout TypeScript, SQL, and flat JSON. Migrate legacy run and standalone kneel Play Type callers and fixtures in the same wave; retain run and kneel as Event Names and add no legacy compatibility API.
- [x] Require both Drive fields positive for Drive Plays or both null for Transition Plays. Reject mixed nullability and inappropriate grouping; preserve order uniqueness within real Drives.
- [x] Keep Kickoff and Onside Kick outside Drives. A conversion stays in the touchdown Drive only when that Drive's Team scored; conversions after transition-play or defending-Team return touchdowns are transitions. Use actual scoring context rather than prior initial possession.
- [x] Global Play IDs include transitions and remain consecutive. Allocate Drive numbers only on actual Drive Plays, including after opening, consecutive, and sequence-ending transitions. Preserve common starting possession in every Drive.
- [x] Cover onside success and failure, offensive and defensive touchdowns, transition return touchdowns, conversion attribution, and next-scrimmage Drive ownership with explicit outcome context. Preserve null down and distance for onside and other kick or conversion Initial Game States.
- [x] Reconstruct and audit the same grouping rules after storage. Migrate the bound kickoff touchback example and shared closing-game fixture together. Subsequent tickets implement each Play Type's detailed football sequences.
- [x] Verify acceptance, rejection, and exact values through existing completed-batch validation and real DuckDB and flat JSON round trips. Do not add a simulator or a new test harness.
- [x] Update affected model declarations, row mappings, SQL constraints, validated fixtures, executable examples, and stored-database auditing together. Preserve identity, Player membership, Game State, and Clock guarantees.
- [x] Run required project checks. Rebuild and validate the database after schema changes, distinguishing seed loading from queried generated example records.

## Comments

Implemented the eight-type catalogue, paired nullable transition grouping, actual-scoring-Team conversion context, and persisted Game auditing, including implicit Rulebook possession and final Clock continuity. Verification: `npm run check` passed all 75 tests, including expansion of all 160 confirmed branches, complete-Game fixtures validated before use, real in-memory DuckDB and JSON round trips, and invalid-record regressions. `npm run db:rebuild` and `npm run db:validate` passed. The persistent rebuild loaded dimension seeds only; generated example records were verified in memory. Standards and Spec review findings were fixed and re-reviewed with no outstanding findings.
