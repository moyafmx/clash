# Clash

## Overview

Clash is an American football simulation engine under development. It is designed to simulate Games through probability-based event generation.

The repository is also a portfolio project documenting a structured approach to AI-assisted software engineering. Its emphasis is the engineering process, with the simulation providing a concrete domain for that work.

## Project objectives

- Demonstrate how explicit domain language, specifications, design decisions, AI-assisted implementation, and verification guide incremental development.
- Build an engine that selects Plays, generates Events, and applies football rules to produce successive Game States and a Game Result.

## Development approach

The methodology separates record design from the behavior that generates records:

1. **Domain modeling.** A [data-first approach](docs/design/01-A-data-first-approach-to-domain-modeling.md) establishes terminology, entities, relationships, and constraints before generation algorithms. The glossary and models define the TypeScript, SQL, and JSON representations.
2. **Specification.** Specifications and tickets in `.scratch/` define scope, decisions, and verification requirements. Architectural decision records explain choices such as legible Team keys.
3. **AI-assisted implementation.** The human confirms scope and design choices. Agents implement specified work under the [repository instructions](AGENTS.md). Tickets record implementation and verification results.
4. **Verification.** Parsers, contextual validation, SQL constraints, and JSON and DuckDB round-trip tests check the model. Documentation checks validate model examples against parsers and shared fixtures. `npm run check` combines source checks, generated-file checks, linting, type checking, documentation checks, and every test. `npm run check:fast`, which the pre-commit hook runs, makes the same checks but skips the tests that need DuckDB; the pre-push hook runs the full `npm run check`.

## Getting started

Clash needs Node 24 or later. Install dependencies with `npm install`, enable the git hooks once per clone with `git config core.hooksPath .githooks`, and build the local database with `npm run db:rebuild`.

## Current status

The first milestone, initial data structure design, is complete. It establishes Team, Season, League, Player, Scheduled Game, Game, Play, Event, and Game State models across TypeScript, SQL, and JSON, with validation and persistence tests. Seed data and database tooling support the model. The glossary and model documents retain Draft status as the domain evolves.

Game simulation is implemented. Each Game records its Plays, Events, Game States, Sideline Stats, and injuries; Player and Team Game Stats are calculated in TypeScript and checked against an independent SQL calculation, and Rank Metrics rank each League's Teams Week by Week. Injuries carry across a Season's Weeks. Simulated statistics are calibrated against 2021–2025 NFL seasons (see the [calibration guide](docs/design/CALIBRATION.md)). `npm run sim:game` simulates one seeded Game and `npm run sim:season` a whole Season for one League: the Play Sheet chooses each Play Call, the Action Generator produces its Events, and the Rulebook adjudicates them. Every simulated Game passes the same validation as stored Games. `npm run sim:calibrate` compares two simulated Seasons with different seeds and reports one against NFL ranges, and `npm run sim:sweep` runs many seeds to look for failures.

`npm run sim:season` writes one Game File per Game under `local-only/simulated/`, or `data/leagues/DEFAULT` for League `DEFAULT` (`npm run sim:season -- --league DEFAULT --seed N`), and stores the League's Games and stats in the local database. `npm run sim:export -- --league SIM1 [--seed N]` simulates a Season in memory, with no database, and writes its Season Export to `local-only/exports/<league>.json`: the Teams, Scheduled Games, and QB, RB, WR, TE, and K Players, then each Week's Player Game Stats, Player Injuries, Team Game Stats, Rank Metrics, and Game scores. `npm run db:rebuild` loads the seed data, plus League `DEFAULT`'s Game Files when that folder exists (it is not tracked: too large for GitHub), and drops other Leagues. `npm run db:validate` checks the stored database without changing it. Tests write Game records through `test/support/stored-game.ts`; its checked helpers run the TypeScript and SQL checks on each write, and its unchecked helpers let rejection tests store records the checks must refuse.

## Browse gameplay examples

Run `npm run examples:export` to validate and export the documented branch examples and model-adjustment cases. The generated guide reports the current example count. The full test suite (`npm run test:full`) also refreshes these files under `tmp/play-type-examples/`:

- `json/`: one JSON file per exported Play Type, containing its branch examples, Teams, Players, Plays, Events, and Game States. Each example identifies its target Play and Event sequence. Conversion examples include the preceding touchdown.
- `csv/`: `fact_plays.csv`, `fact_events.csv`, and `fact_game_states.csv`, with the database column names and all example rows. Empty cells represent NULL; zero remains `0`.
- [Generated guide](tmp/play-type-examples/README.md): links to the exports and notes on reading them.

The exports come from the validated test database before rejection tests deliberately corrupt records. They are synthetic examples, not simulated full games. They do not modify the persistent local database. Generated files use the existing temporary-output directory and are recreated by the command.

## Repository structure

| Path | Contents |
| --- | --- |
| `src/` | Simulation, rules, records, statistics, and storage. [AGENTS.md](AGENTS.md#where-things-live) maps each module. |
| `sql/` | SQL schema, schema contract, validation queries, and statistics queries. See [sql/README.md](sql/README.md). |
| `local-only/` | Gitignored local data: the DuckDB database, its rebuild backup, and other uncommitted files. |
| `data/` | Team and Player seed rows and the 2026 schedule (`games.json`) in JSON. `data/leagues/DEFAULT/` holds League `DEFAULT`'s Game Files and is not tracked. |
| `test/` | Model and persistence tests, including shared gameplay fixtures. |
| `scripts/` | npm script entry points: repository checks, the test runner, database tooling, simulation, and the generators for statistics and validation SQL. |
| `docs/design/` | Modeling approach, conceptual and logical models, Play Types, Rulebook, statistics, calibration, random draws, and performance. |
| `docs/adr/` | Architectural decision records. |
| `docs/agents/` | Domain documentation, issue tracking, triage, and feature checkpoint conventions. |
| `docs/nfl/` | NFL reference PDFs: the 2026 Rulebook, the statisticians' guide, and Events and attributes. |
| `.githooks/` | The pre-commit and pre-push hooks. |
| `tmp/` | Gitignored generated output: test results and gameplay example exports. |
| `.scratch/` | Specifications and tickets for work in progress; finished features in `.scratch/done/`. |

## Documentation

### Design

- [Glossary](GLOSSARY.md): authoritative domain terminology.
- [Data-first approach](docs/design/01-A-data-first-approach-to-domain-modeling.md): the modeling method.
- [Conceptual model](docs/design/CONCEPTUAL-MODEL.md): entities, identity, and relationships.
- [Logical data model](docs/design/LOGICAL-DATA-MODEL.md): types, storage, constraints, and examples.
- [Play Types](docs/design/PLAY-TYPES.md): each Play Type's legal Event sequences.
- [Rulebook](docs/design/RULEBOOK.md): how the Rulebook adjudicates each action.
- [Metric Reference](docs/design/METRIC-REFERENCE.md): what earns credit for each Game Stats metric.
- [Game Stats inventory](docs/design/GAME-STATS-INVENTORY.md): every metric with its calculation and tests (generated).
- [Calibration guide](docs/design/CALIBRATION.md): tuning simulated statistics against NFL seasons.
- [Random draws](docs/design/RANDOM-DRAWS.md): every random draw, its probability, and what it decides.
- [Performance](docs/design/PERFORMANCE.md): the per-Game budget, current baselines, and how to measure a change.
- [Original project brief](docs/design/00-clash-engine-project-description.md): frozen historical background, superseded by the current glossary and models.

### Development process

- [Engineering methodology](docs/development-process.md): how the human-led, AI-assisted process runs.
- [Domain documentation conventions](docs/agents/domain.md): document ownership, consistency checks, and completion evidence.
- [Local issue tracker](docs/agents/issue-tracker.md): specification and ticket lifecycle.
- [Triage labels](docs/agents/triage-labels.md): ticket status labels.
- [Feature checkpoints](docs/agents/feature-checkpoints.md): resuming and handing off work across commits.

### Architectural decisions

- [ADR-0001](docs/adr/0001-legibility-over-star-schema-purity.md): star-schema naming, with legibility first.
- [ADR-0002](docs/adr/0002-natural-key-for-teams.md): Teams use a natural primary key.
- [ADR-0003](docs/adr/0003-transition-plays-outside-drives.md): Transition Plays belong to no Drive.
- [ADR-0004](docs/adr/0004-penalty-and-turnover-record-boundaries.md): penalties and turnovers set stored Play boundaries.
- [ADR-0005](docs/adr/0005-leagues-simulate-one-season.md): each League simulates one Season.
- [ADR-0006](docs/adr/0006-standalone-clock-plays.md): Clock transitions have their own Play records.
- [ADR-0007](docs/adr/0007-action-generator-and-rulebook-split.md): the Action Generator produces Events; only the Rulebook interprets them.
- [ADR-0008](docs/adr/0008-rulebook-keeps-no-game-history.md): the Rulebook keeps no Game history; the simulation owns time between Plays.
- [ADR-0009](docs/adr/0009-legacy-translation-retired.md): the legacy translation is retired; League `DEFAULT` keeps its own Game Files.
- [ADR-0010](docs/adr/0010-any-lineman-may-snap.md): any lineman may snap, so an injured Player plays only quarterback or kicks.
- [ADR-0011](docs/adr/0011-sideline-stats-cross-checked.md): Player First Downs are recorded during the Game and checked against the Team's reconstructed first downs.
- [ADR-0012](docs/adr/0012-season-export-without-database.md): The Season Export runs without the database, so Rank Metrics also have a TypeScript calculation.
