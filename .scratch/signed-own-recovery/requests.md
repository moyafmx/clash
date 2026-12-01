# Allow signed movement after own-team fumble recovery

Status: resolved

The current model requires nonnegative Event Yards on fumbleRecovered. The requested adjustment permits the recovering Player to lose yards after securing the ball. This exercise changes the new model; translator behavior and legacy-format fidelity are outside scope.

## Confirmed decisions

- Q1: Event Yards measures signed movement after the recovering Player secures the ball, relative to the recovery spot. Negative means movement away from that Team's opposing goal line. Loose-ball movement before recovery remains omitted.
- Q2: Apply this meaning everywhere fumbleRecovered is allowed, including defending-Team own recoveries, second-fumble recoveries, Punt, Field Goal, and conversions. Rush and Pass include signed movement in Play Yard Gain in the starting Team's direction. Other Play Yard Gain rules remain unchanged.

## Alignment status

All individual decisions are settled. The [draft spec](./spec.md) captures them. The user confirmed the complete agreement in Q5. Alignment is complete; implementation has not begun.

## Comments

2026/12/01: Q1 and Q2 confirmed through grill-with-docs. This revises the nonnegative-only decision in ../fumble-recovery-advance/spec.md; that resolved spec remains the historical record of the earlier change.


### Alignment round 2 — 2026/12/01

- Q3 accepted: Negative movement after recovery uses an ordinary named tackle or playerOutbounds. Tackles identify the recoverer and opposing tackler and may have an assist. Playerless tackleInbounds remains available only for exactly zero recovery movement. A recoverer may fumble again within the existing two-fumble limit, including after negative movement; a second own recovery cannot lead to a third fumble.
- Q4 accepted: Recovery safeties remain excluded. With field-position context, reject recovery movement reaching or crossing the recovering Team's own goal line. Preserve the existing opposing goal-line bound and scoring rules.

No new field, type, or glossary term is required. Event Yards already means signed distance; this revision removes an Event-specific nonnegative restriction.


### Final confirmation — 2026/12/01

Q5 accepted: The user confirmed the spec represents the complete agreement. Alignment is complete. Implementation has not begun; request and spec statuses remain needs-triage until the model change is implemented.


### Implementation complete — 2026/12/01

Implemented required signed fumbleRecovered Event Yards across all affected Play Types. Backward movement preserves participant assignments, requires named endings, cannot score directly, and may precede another fumble within the two-fumble limit. Goal-line bounds, excluded recovery safeties, zero-only playerless endings, and fumbleLost behavior are retained. Updated active domain docs, SQL commentary, fixtures, and JSON examples while preserving historical specs and revision entries.

Verified with npm run check: 106 passing tests, 17 validated logical-model JSON blocks, and 195 examples validated in real in-memory DuckDB and exported to JSON/CSV. The existing signed SQL integer field needs no structural migration. The seed database was rebuilt after its SQL commentary changed; generated gameplay examples were verified in the separate in-memory database. Standards terminology findings were corrected. Spec review's direct-scoring edge case was fixed with a regression test and rechecked with no remaining findings.
