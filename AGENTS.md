# AGENTS.md

## Agent skills

### Issue tracker

Issues are tracked as local Markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

No automation closes local tickets. When your work completes a ticket or spec, resolve it as described in `docs/agents/issue-tracker.md` ("When a skill finishes a ticket") in the same commit.

### Triage labels

Default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Test tiers

Verify work with `npm run check:fast`. Run `npm run check`, which adds the DuckDB tests, only when the user asks for it; the pre-push hook also runs it.

### Gameplay test data

For a completed Play/Game State/Event example, use `test/support/game-fixtures.ts`. Its closing-sequence builder validates the records and Clock continuity before a test uses them.

### Feature checkpoints

When starting or resuming work that spans more than one commit, or preparing a handoff, use `docs/agents/feature-checkpoints.md` and the feature's `.scratch/<feature-slug>/state.md`.

## Where things live

A module with a same-named folder (such as rulebook.ts and rulebook/) is that folder's public entry point. `npm run check:docs` fails when a `src/` module is missing here.

| Module | Owns |
| --- | --- |
| `src/football-entities.ts` | Record types (Team, Player, Game, Play, Game State, Event, Game Stats), branded IDs, and single-record parsers |
| `src/rows.ts` | Each record's snake_case database row and the mappings both ways |
| `src/game-files.ts` | Game Files: one Game's records and the tables that store them; reading and writing them as JSON or DuckDB rows |
| `src/penalties.ts` | Foul names, their sides, and enforcement spots |
| `src/injuries.ts` | Injury types and how often and how long each keeps a Player out |
| `src/random.ts` | Seeded randomness: the same seed reproduces the same Game |
| `src/game-simulation.ts` | Simulating a Game or a Season: drives the Play Sheet, Action Generator, and Rulebook, and records the results |
| `src/play-sheet.ts` | Choosing each Play Call: starting Play Type, Formations, Players on Field, timeouts, penalty choices |
| `src/personnel.ts` | Player composites, Depth Charts, Formations, Players on Field, Team Ratings |
| `src/action-generator.ts` | The Events and Clock time of one on-field action; never adjudicates |
| `src/rulebook.ts` | Adjudicating each Play under the NFL Rulebook: Downs, scores, penalties, Clock, overtime |
| `src/event-interpretation.ts` | The Event grammar shared by the Rulebook and the record checks |
| `src/game-records.ts` | Validating one Game's records and returning its timeline |
| `src/record-checks.ts` | Checks across a batch of Plays, Game States, and Events: Clock continuity, Drives, Play Types |
| `src/play-type-checks.ts` | Checks that each stored Play's Events fit its Play Type, and penalty groups |
| `src/game-stat-metrics.ts` | The stat catalog: every Game Stats metric, its column, kind, family, and long pairing, and the types, rows, and validation built from it |
| `src/game-stats.ts` | The TypeScript calculation of Game Stats, and the TypeScript calculators commands pass to the database checks |
| `src/rank-metrics.ts` | Rank Metric definitions, Team Records, Division and Conference ranks, and their calculation both as SQL and in TypeScript (`calculateRankMetrics`); never loads DuckDB |
| `src/season-export.ts` | The Season Export: one League's simulated Season as one JSON file, by Week, without the database |
| `src/league-games.ts` | Loading schedules and Game Files into DuckDB and rebuilding the stored Rank Metrics |
| `src/db-validation.ts` | What `npm run db:validate` checks |

Outside `src/`: `sql/` holds the schema and the SQL the database runs (see `sql/README.md`); `scripts/` holds the npm script entry points, generators, and repository checks; `test/support/` holds shared fixtures and database helpers.
