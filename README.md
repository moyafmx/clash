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
4. **Verification.** Parsers, contextual validation, SQL constraints, and JSON and DuckDB round-trip tests check the model. Documentation checks validate model examples against parsers and shared fixtures. `npm run check` combines source checks, linting, type checking, documentation checks, and every test. `npm run check:fast`, which the pre-commit hook runs, makes the same checks but skips the tests that need DuckDB; the pre-push hook runs the full `npm run check`.

## Current status

The first milestone, initial data structure design, is complete. It establishes Team, Season, League, Player, Scheduled Game, Game, Play, Event, and Game State models across TypeScript, SQL, and JSON, with validation and persistence tests. Seed data and database tooling support the model. The glossary and model documents retain Draft status as the domain evolves.

Game simulation is implemented. `npm run sim:game` simulates one seeded Game and `npm run sim:season` a whole Season for one League: the Play Sheet chooses each Play Call, the Action Generator produces its Events, and the Rulebook adjudicates them. Every simulated Game passes the same validation as stored Games. `npm run sim:calibrate` compares two simulated Seasons with different seeds, and `npm run sim:sweep` runs many seeds to look for failures.

`npm run sim:season` writes one Game File per Game under `local-only/simulated/`, or `data/leagues/DEFAULT` for League `DEFAULT` (`npm run sim:season -- --league DEFAULT --seed N`), and stores the League's Games and stats in the local database. `npm run db:rebuild` loads the seed data, plus League `DEFAULT`'s Game Files when that folder exists (it is not tracked: too large for GitHub), and drops other Leagues. Tests write Game records through `test/support/stored-game.ts`, which runs the TypeScript and SQL checks on every write.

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
| `data/` | Team and Player seed rows and the 2026 schedule in JSON. |
| `test/` | Model and persistence tests, including shared gameplay fixtures. |
| `scripts/` | Repository checks, test runner, and database tooling. |
| `docs/design/` | Modeling approach and conceptual and logical models. |
| `docs/adr/` | Architectural decision records. |
| `docs/agents/` | Domain documentation, issue tracking, and triage conventions. |
| `.scratch/` | Specifications and tickets for work in progress; finished features in `.scratch/done/`. |

## Documentation

### Design

- [Glossary](GLOSSARY.md): authoritative domain terminology.
- [Conceptual model](docs/design/CONCEPTUAL-MODEL.md): entities, identity, and relationships.
- [Logical data model](docs/design/LOGICAL-DATA-MODEL.md): types, storage, constraints, and examples.
- [Original project brief](docs/design/00-clash-engine-project-description.md): frozen historical background, superseded by the current glossary and models.

### Development process

- [Domain documentation conventions](docs/agents/domain.md): document ownership, consistency checks, and completion evidence.
- [Local issue tracker](docs/agents/issue-tracker.md): specification and ticket lifecycle.

### Architectural decisions

- [ADR-0001](docs/adr/0001-legibility-over-star-schema-purity.md) and [ADR-0002](docs/adr/0002-natural-key-for-teams.md): table naming and natural Team keys.
