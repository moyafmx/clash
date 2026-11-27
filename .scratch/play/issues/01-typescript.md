# 01: Define and validate Play in TypeScript

**What to build:** Application code can construct and validate the agreed core Play record and check its consistency with its Game, Initial Game State, and drive grouping.

**Blocked by:** None (can start immediately).

**Status:** resolved

## Acceptance criteria

- [x] Implement the seven required fields: gameId, playId, driveNumber, playOrder, playType, playDurationSeconds, and clockRunStopAfterPlay. Reuse the existing validated identity conventions and public parse-from-unknown boundary.
- [x] Identify each Play by its Game ID and integer Play ID from 1–998. Reject 999, which remains reserved for final Game States.
- [x] Accept the eight agreed Play Types: kickoff, pass, run, punt, fieldGoal, extraPoint, twoPointConversion, and kneel. Accept running, stopped, and expired after-Play Clock statuses.
- [x] Require positive integer drive numbers and order values, and nonnegative integer duration. Reject missing, null, fractional, and otherwise invalid field values.
- [x] Validate consecutive Play IDs and drive numbers from 1 within each Game, and consecutive Play order from 1 within each drive group. Group numbers cannot revert to an earlier group.
- [x] Match each Play to its separate Initial Game State using the composite identity. Reject missing or wrong-Game states.
- [x] Require duration not to exceed the initial Clock. Consuming all remaining seconds requires expired status; otherwise require running or stopped. Zero duration is valid.
- [x] Validate common initial possession within each drive group and the confirmed kickoff, touchdown/conversion, and ordinary possession-change boundaries.
- [x] Preserve the final-state exception: no Play 999 is created or required.
- [x] Reuse the Game State implementation when available. Until then, use the smallest explicit contextual boundary needed to validate these rules, without duplicating a full Game State model or implementing simulation behavior.
- [x] Extend existing public model-boundary tests to cover acceptance, invalid inputs, boundary values, Clock consistency, numbering gaps, and grouping failures. Test observable behavior rather than helper structure.
- [x] Existing project checks pass. Event structure, formations, participating Players, Play Sheet selection, and Rulebook algorithms remain outside this ticket.

## Parent

The Play implementation spec in this feature's parent directory is the source of the agreed behavior. Drive is a grouping property, not an entity.

## Comments

Implemented the core Play model, contextual validation, real DuckDB persistence, and flat JSON mapping. All three Play tickets are complete. Verification: `npm run db:rebuild` and `npm run check` passed, including 25 tests. Standards review passed; two spec-review findings were fixed and re-reviewed with no remaining blockers. Game State remains a minimal contextual interface until its separate implementation is available.
