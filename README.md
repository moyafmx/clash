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
4. **Verification.** Parsers, contextual validation, SQL constraints, and JSON and DuckDB round-trip tests check the model. Documentation checks validate model examples against parsers and shared fixtures. `npm run check` combines source checks, linting, type checking, documentation checks, and tests.

## Current status

The first milestone, initial data structure design, is complete. It establishes Team, Player, Game, Play, Event, and Game State models across TypeScript, SQL, and JSON, with validation and persistence tests. Seed data and database tooling support the model. The glossary and model documents retain Draft status as the domain evolves.

Simulation execution remains deferred, including Play Type generation, probability-based selection, Play Sheet selection, and Rulebook behavior. The complete Event Name catalogue and Event sequence rules by Play Type also remain to be defined. Recorded gameplay examples validate data representations without running a simulation.

## Repository structure

| Path | Contents |
| --- | --- |
| `src/` | Domain types, parsers, row mappings, and database validation support. |
| `database/` | SQL schema and batch validation queries. |
| `data/` | Team, Player, and Game seed rows in JSON. |
| `test/` | Model and persistence tests, including shared gameplay fixtures. |
| `scripts/` | Repository checks, test runner, and database tooling. |
| `docs/design/` | Modeling approach and conceptual and logical models. |
| `docs/adr/` | Architectural decision records. |
| `docs/agents/` | Domain documentation, issue tracking, and triage conventions. |
| `.scratch/` | Local specifications and implementation tickets. |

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
