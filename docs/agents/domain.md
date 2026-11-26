# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root, or
- **`GLOSSARY-MAP.md`** at the repo root if it exists: it points at one `GLOSSARY.md` per context. Read each one relevant to the topic.
- **`docs/design/CONCEPTUAL-MODEL.md`** and **`docs/design/LOGICAL-DATA-MODEL.md`** when the work touches entities, attributes, or storage (see Domain document stack below).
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

`npm run check:docs` enforces the mechanical parts: no glossary `_Avoid_` term in code or current docs, and each design doc's version header matching its latest Revision History row.

After changing `database/schema.sql` or the seed files in `data/`, rebuild the local database with `npm run db:rebuild`. One-off scripts that rewrite seed data for a model change are throwaway: run them from outside the repo and do not commit them.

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
