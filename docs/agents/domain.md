# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root, or
- **`GLOSSARY-MAP.md`** at the repo root if it exists: it points at one `GLOSSARY.md` per context. Read each one relevant to the topic.
- **`docs/design/CONCEPTUAL-MODEL.md`** and **`docs/design/LOGICAL-DATA-MODEL.md`** when the work touches entities, attributes, or storage (see Domain document stack below).
- **[A data-first approach to domain modeling](../design/01-A-data-first-approach-to-domain-modeling.md)** when designing or changing a data model. It defines the approach to storage, representation, and deferred generation rules.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in. In multi-context repos, also check `src/<context>/docs/adr/` for context-scoped decisions.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## Domain document stack

The domain is described in layers. Each layer owns one kind of fact and links to the layer above it instead of restating it:

| Layer | Owns |
| --- | --- |
| `GLOSSARY.md` | What each domain term means |
| `docs/design/CONCEPTUAL-MODEL.md` | Entities, identity, and relationships |
| `docs/design/LOGICAL-DATA-MODEL.md` | Attributes, keys, constraints, and storage shape |
| `docs/adr/` | Hard-to-reverse decisions behind the models |
| `src/`, `database/`, `test/` | The implementation of the logical model |

`docs/design/00-clash-engine-project-description.md` is a frozen historical brief. Read it for background only; never edit it or cite it as current.

When you change one layer, apply the change to every layer above it that it affects, top-down and in the same commit, and bump each edited document's version line. Only changes of **meaning** (a new or renamed concept, a changed relationship or rule) propagate upward. Attribute, type, and constraint details stay in the logical model; the glossary stays free of implementation details.

`npm run check:docs` checks glossary terminology, design document versions, and marked JSON examples in the logical model. Versioned documents require a valid revision-history table; heading capitalization is ignored. It parses examples through the real row parsers and compares the bound kickoff examples with the shared test fixture.

Mark each logical-model JSON example with `<!-- model-example: TYPE -->` immediately before its JSON code block. TYPE is Team, Player, Game, GameState, Play, or Event. Objects represent single rows; arrays represent several rows. The kickoff Play and Event examples also use `fixture=kickoff-touchback` in the marker to require equality with their tested records.

After changing `database/schema.sql` or the seed files in `data/`, rebuild the local database with `npm run db:rebuild`. A rebuild loads only the seeds, so it empties any loaded games; it first copies the previous database to `database/nonstop.backup.duckdb`, replacing the last backup. To undo a rebuild, copy that file back over `database/nonstop.duckdb`. Do not run a rebuild as a routine check; `npm run db:validate` checks the database without changing it. One-off scripts that rewrite seed data for a model change are throwaway: run them from outside the repo and do not commit them.

## Approved persistence and reachability

Before changing the data model, state the proposed persistent objects and protected property groups in the spec or ticket. Distinguish tables, views, functions/macros, executable queries, and reference examples. Reviewers compare the implementation with the approved scope, including additions that a broad implementation spec might otherwise conceal.

The independent approved inventory is `database/contracts/schema.json`. The real-DuckDB schema test compares the actual catalog and protected column families with it through `test/support/schema-contract.ts`. The manifest is maintained by explicit approved design changes, not generated from the implementation. Run the existing project check pipeline; it already includes this contract test and negative regressions for unwanted views, tables, macros, and unassigned columns.

Exceptional or optional stored properties need a valid situation, the applicable validation/attribution rule, and an executable witness with independently expected results. For unassigned statistics, `unassignedMetricEvidence` in `scripts/generate-stat-representation.ts` declares this evidence beside the stored field catalog, and the calculation generator verifies it matches the explicit supported fields; evidence does not select the stored shape. `test/metric-reachability.test.ts` resolves each witness to validated shared fixtures and verifies public TypeScript results, independent SQL, JSON/storage round trips, and reconciliation. The generator publishes the evidence in the Metric Reference. Add the witness and its expected result with the property; the existence of a generally nullable Player field does not establish reachability for a particular Event. Intentionally reserved future properties require explicit approval rather than automatic expansion of the current model.

## Validation boundaries

`src/game-records.ts` validates a Game’s Plays, Events, Game States, adjudicated outcomes, and Clock continuity together. Fixture builders and `checkStoredDatabaseStructure` use this same boundary. Structural statistics checks are independent of any calculator. `checkStoredDatabase` adds formula auditing with an explicitly supplied calculation implementation; command callers select the current TypeScript calculator. The database adapter supplies `periodSeconds: null` because stored records do not include Rulebook Period lengths; callers with Rulebook configuration supply actual lengths. Only that length bound is skipped when it is unknown.

`npm run check:sources` rejects positional parameters with explicit Boolean types or Boolean literal defaults on production function declarations, assigned functions, methods, and constructors. Use named options. Inline callbacks are excluded because their signature belongs to the calling API. This syntax check does not resolve type aliases or contextual parameter types.

## Completion evidence

For data-model or storage changes, report where the example was verified: documentation, an in-memory database, or the persistent local database. Link the exact test when citing test evidence. When reporting a rebuild, distinguish seed loading from insertion of generated Plays, Events, or Game States. Report persistent example rows only after querying those records in that database.

## File structure

Single-context repo (most repos):

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

Multi-context repo (presence of `GLOSSARY-MAP.md` at the root):

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← system-wide decisions
└── src/
    ├── ordering/
    │   ├── GLOSSARY.md
    │   └── docs/adr/                  ← context-specific decisions
    └── billing/
        ├── GLOSSARY.md
        └── docs/adr/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_
