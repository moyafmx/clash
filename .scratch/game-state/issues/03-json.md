# 03: Serialize Game State rows and complete the round trip

**What to build:** A Game State can move between TypeScript, a database row, and flat JSON while preserving all 16 fields, explicit nulls, and the distinction between initial and final states.

**Blocked by:** 01 — Define and validate Game State in TypeScript; 02 — Persist Game States with SQL constraints.

**Status:** resolved

## Acceptance criteria

- [x] Extend the existing public row boundary with a Game State row type, parsing from unknown row input, and conversion from a validated GameState.
- [x] Use the exact SQL field names: game_id, play_id, game_state_sequence, home_team_id, away_team_id, has_possession_team_id, home_score, away_score, home_timeouts, away_timeouts, down, yards_to_down, yards_to_goal, period, clock_seconds_remaining, and clock_run_stop_status.
- [x] Map every field to its corresponding camel-case TypeScript property without embedding Game, Team, or Play records. Numeric values remain numbers and textual values remain strings.
- [x] Always serialize all 16 fields. Preserve absent down and yards_to_down as explicit JSON nulls, including kickoff, conversion, and final-state examples.
- [x] Reject malformed, missing, wrongly typed, and invalid row values through the established parsing boundary. Apply relational checks with supplied context rather than claiming isolated JSON validates database relationships.
- [x] Extend the approved public parsing/row mapping → real in-memory DuckDB → JSON → TypeScript round-trip seam using the actual schema. Do not add a new harness or mock the database.
- [x] Verify normal initial states, kickoff and conversion states, and final state 999 survive the complete round trip with valid Game and Play context. A final state must not require a fictitious Play 999.
- [x] Verify preservation of game_state_sequence, possession, both scores and timeout counts, nullable down/distance, field position, Period, and Clock values/status. Retain final possession and field position as supplied by end-of-Game facts.
- [x] Cover the agreed numeric boundaries with internally valid fixtures and invalid neighboring values. Verify explicit nulls survive JSON serialization and parsing without becoming omitted fields.
- [x] Use generated fixtures rather than adding a fixed Game State seed dataset. Run required project checks and the full relevant round-trip coverage.

## Parent

The Game State implementation spec in this feature's parent directory defines the representation and approved testing seam. The existing Play implementation supplies real Play context; the parent spec remains unchanged.

## Comments

Implemented Game State parsing and contextual checks, DuckDB persistence, and all 16 JSON row fields with explicit nulls. Play context now derives its initial-state shape from GameState. The existing Play implementation is reused; Rulebook facts remain supplied context. Verification: actual `npm run db:rebuild` passed; `npm run check` passed all 34 tests plus source, formatting, type, and document checks. Standards and spec reviews have no remaining findings after improving the final-state round-trip fixture.
