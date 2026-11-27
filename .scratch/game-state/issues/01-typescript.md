# 01: Define and validate Game State in TypeScript

**What to build:** Application code can validate a self-contained initial Game State for each Play and a final state for each completed Game, using existing Game and Play records for contextual checks.

**Blocked by:** None (can start immediately).

**Status:** resolved

## Acceptance criteria

- [x] Add GameState and parsing from unknown input at the existing public model boundary, following validated primitive and domain naming conventions.
- [x] Include all 16 required fields: gameId, playId, gameStateSequence, homeTeamId, awayTeamId, hasPossessionTeamId, homeScore, awayScore, homeTimeouts, awayTimeouts, down, yardsToDown, yardsToGoal, period, clockSecondsRemaining, and clockRunStopStatus.
- [x] Identify states by Game ID and Play ID; ordinary IDs are integers 1–998. Reserve 999 for a final state without a Play. Do not add a standalone identity or completion Boolean.
- [x] Require integer numeric values and gameStateSequence equal to playId, including 999. Only down and yardsToDown allow null; neither may be omitted.
- [x] Require distinct home and away Teams, possession identifying one of them, nonnegative scores, and remaining timeouts from 0 to 3.
- [x] Require yardsToGoal from 0 to 100. Down and yardsToDown must be null together or present together; present down is 1–4 and present yardsToDown is positive and no greater than yardsToGoal.
- [x] Accept Period values Q1, Q2, Q3, Q4, and OT. Ordinary initial states require positive clockSecondsRemaining and running or stopped status. Final states require zero seconds, expired status, and null down and yardsToDown.
- [x] At the contextual application boundary, verify copied Team IDs match the Game and ordinary states reference existing Plays in that Game. Do not require a fictitious Play 999.
- [x] Require null down and yardsToDown for kickoff, extra-point, and two-point conversion Plays. Preserve receiving-Team kickoff possession using supplied context where needed; do not infer the receiver from a Play Type alone.
- [x] Validate supplied Rulebook period-length limits and completion context: incomplete Games have no final state; completed Games have exactly one. Validate retention of final possession and field position when end-of-Game facts are supplied, without implementing the Rulebook.
- [x] Reuse the existing Play implementation and its minimal context boundary. Integrate validated Game States with Play checks without introducing competing copies of the Game State model or changing the agreed outcome facts needed by those checks.
- [x] Add tests through public parsing and contextual validation for valid states, invalid or missing values, identity boundaries, Clock status/value consistency, partial null pairs, mismatched Games or Teams, missing Plays, final-state exemption, supplied period limits, and Play-Type-specific nulls.
- [x] Keep intermediate end-of-Play snapshots, Rulebook algorithms, new lifecycle machinery, and unrelated entities out of scope. Existing project checks pass.

## Parent

The Game State implementation spec in this feature's parent directory is the source of the agreed behavior. Its statement that Play is not implemented describes the earlier planning state: Play is now available and must be reused. The parent spec is unchanged.

## Comments

Implemented Game State parsing and contextual checks, DuckDB persistence, and all 16 JSON row fields with explicit nulls. Play context now derives its initial-state shape from GameState. The existing Play implementation is reused; Rulebook facts remain supplied context. Verification: actual `npm run db:rebuild` passed; `npm run check` passed all 34 tests plus source, formatting, type, and document checks. Standards and spec reviews have no remaining findings after improving the final-state round-trip fixture.
