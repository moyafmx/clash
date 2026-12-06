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
