# Settle the vocabulary (P0)

Status: resolved

Spec: [game simulation plan](../spec.md), section "Settle the vocabulary (P0)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

2026-12-06. Done.

- `GLOSSARY.md` 0.29 adds Depth Chart, Team Ratings, Play Call, and Action Generator. The Play Sheet entry now names the Play Call, Team Ratings, the kicker's Base Ratings (D1), and the Depth Chart. The Rulebook entry says it never produces Events.
- Deviation from the spec: Seed was left out, because it is a general programming concept and the glossary excludes those. Team Personnel became Team Ratings, because the D1 concept is a Team's strengths for one Game, and Team Personnel named a code module.
- `docs/adr/0007-action-generator-and-rulebook-split.md` records the split and the no-GameSim-imports rule.
- Verification: `npm run check:fast` passed, including `check:docs` (414 tests, 291 passed, 123 DuckDB tests skipped, 0 failed).
- Follow-up for P3: fatigue makes Player selection depend on in-Game state, not only attributes. P3 amends the Play Sheet entry when fatigue lands.
