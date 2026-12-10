# AI-assisted engineering methodology in Clash

Clash uses a human-led process that connects domain decisions to specifications, implementation, and executable verification. AI skills organize the work. Repository artifacts preserve decisions between sessions. This document describes established practices and identifies proposed extensions separately.

## 1. Engineering principles

**Human judgement, AI execution**: The maintainer controls meaning and scope. The agent investigates the repository, proposes choices, and executes accepted work. Recommendations remain open to correction until the maintainer accepts the design.

**Domain Driven Design:** The [data-first approach](design/01-A-data-first-approach-to-domain-modeling.md) defines recorded information, relationships, and valid combinations before generation algorithms. Deferred behavior stays explicit so that a bounded data model can proceed without inventing missing rules.

**Test Driven Development:** Implementation follows an accepted specification. Tests and review compare the result with that agreement. A successful build is one part of verification. Completion status requires hard evidence (logs, traces, calls) to identify which behavior was checked, through which interface, and in which environment.

**Continuous Improvement:** (see below) Retrospectives examine and improve the agent's working environment. Deviations are documented the actual root cause is solved to prevent the same error form happening again. Mechanical mistakes become automated checks where practical.

## 2. Development workflow

The maintainer uses `ask-matt` when choosing a skill. Skills structure recurring tasks, while the accepted scope and project instructions govern their execution.

| Stage | Objective | AI skill | Human responsibility | Output |
| --- | --- | --- | --- | --- |
| Design discussion | Resolve terminology, scope, and relationships | `grill-with-docs`, `domain-modeling` | Answer bounded question rounds and correct assumptions | Accepted decisions and updated models |
| Specification | Convert the agreement into buildable requirements | `to-spec` | Confirm scope, exclusions, and test interfaces | Spec with implementation and verification decisions |
| Ticket breakdown | Define bounded work and genuine dependencies | `to-tickets` | Approve granularity and blocking relationships | Agent-ready tickets |
| Implementation | Build accepted behavior in dependency order | `implement` or `implement-spec`, with `tdd` | Resolve new product decisions and workflow changes | Code, tests, and focused verification |
| Review | Check requirements and engineering standards independently | `code-review` | Decide disputed trade-offs or scope changes | Findings, corrections, and reverified work |
| Completion | Record evidence and close accepted work | Completion steps of the implementation skill | Approve Git checkpoints under the applicable policy | Resolved tickets and implementation commits |
| Retrospective | Improve the environment used by subsequent work | `retro` | Select improvements to adopt | Better checks, tooling, instructions, and navigation |

These stages repeat as needed. A specification can expose an unresolved model decision. A failing test or review finding can return work to implementation or design. The next dependent ticket proceeds after its blocker is complete.

The established data-model order is TypeScript, SQL, then JSON. Tickets have followed that division. The maintainer confirms shared understanding, the proposed ticket breakdown, and the public test interfaces before implementation. Review findings require correction and reverification before completion.

## 3. Human–AI responsibilities

The maintainer owns product decisions, terminology, priorities, accepted simplifications, and workflow policy. The maintainer can revise earlier answers and override a skill's default procedure.

The agent owns repository investigation, consistency checks, implementation, and evidence collection within the authorized scope. It looks up available facts instead of asking the maintainer to reconstruct them. It makes routine implementation choices autonomously and raises questions when a choice changes the agreement.

Agent instructions remain explicit through [AGENTS.md](../AGENTS.md) and its linked guidance. Skills provide task-specific procedures. Branch creation, parallel implementation, and publication require authorization consistent with the selected workflow and Git policy. Current-branch implementation with independent review agents is an established practice in Clash.

## 4. Engineering artifacts

Each artifact has a defined responsibility:

- The [glossary](../GLOSSARY.md) defines domain vocabulary without implementation details.
- The [conceptual model](design/CONCEPTUAL-MODEL.md) records entities, identities, relationships, and cardinalities.
- The [logical model](design/LOGICAL-DATA-MODEL.md) defines fields, types, keys, constraints, and representations.
- [Architecture decision records](adr/) preserve consequential choices and the alternatives considered.
- Specs record requirements, exclusions, implementation decisions, and verification plans. [The Event spec](../.scratch/done/event/spec.md) illustrates the structure.
- Tickets declare acceptance criteria, dependencies, status, and completion evidence. The [local tracker rules](agents/issue-tracker.md) define their lifecycle.
- Code, tests, shared example data, and check scripts make the accepted rules executable.

The [domain documentation rules](agents/domain.md) govern updates across these layers. Changes in meaning propagate to affected definitions and relationships. Representation details remain in the logical model. Specs and tickets preserve the scope accepted for a particular change.

## 5. Verification and quality gates

The `tdd` skill uses a failing-test, implementation, and passing-test cycle at agreed public interfaces. Clash tests parsers, complete record batches, row mappings, real DuckDB constraints, and JSON round trips. Tests assert observable behavior and include invalid inputs and relationship failures.

Shared [test-data builders](../test/support/game-fixtures.ts) create examples whose records agree. They validate the examples before persistence tests use them. Round-trip tests also validate restored records, so successful serialization alone does not establish correctness.

Focused tests and typechecking run during implementation. `npm run check`, defined in [package.json](../package.json), combines source, formatting, lint, type, document, and test checks. The [pre-commit hook](../.githooks/pre-commit) repeats the project checks. Document checks include terminology, model versions, and marked JSON examples.

`code-review` separates standards compliance from specification compliance. Findings identify a deviation, lead to a correction, and trigger relevant verification again. New product decisions return to the maintainer.

Database constraints reject invalid writes. Separate [SQL audits](../src/db-validation.ts) check relationships across complete batches. Evidence distinguishes documentation checks, in-memory tests, and persistent database queries. Rebuilding seed data does not prove that generated example records were persisted. The [completion evidence rules](agents/domain.md#completion-evidence) require that distinction.

## 6. Continuous improvement

Retrospectives examine the agent's working environment. Adopted improvements include broader document checks, project-location guidance, and shared validated test examples. Mechanical mistakes become automated checks where practical. Judgment-dependent concerns belong in review guidance. Short navigation pointers direct agents to detailed instructions without repeating them in every prompt.

Two extensions remain proposed rather than established requirements: retain detailed review findings beside ticket completion evidence, and agree branch and worker ownership before larger parallel builds. Future cycles can evaluate these proposals without treating a skill's default workflow as project policy.
