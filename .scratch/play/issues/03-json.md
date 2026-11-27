# 03: Serialize Play rows and complete the round trip

**What to build:** A Play can move between its TypeScript representation, a database row, and flat JSON without losing or changing any of its seven fields.

**Blocked by:** 01 — Define and validate Play in TypeScript; 02 — Persist Play records with SQL constraints.

**Status:** resolved

## Acceptance criteria

- [x] Extend the existing public row mapping boundary with a Play row representation, parsing from unknown row input, and conversion from a validated Play.
- [x] Use exactly the agreed field names: game_id, play_id, drive_number, play_order, play_type, play_duration_seconds, and clock_run_stop_after_play.
- [x] Map all seven fields between snake-case rows and camel-case TypeScript fields. All values are required; numeric values remain numbers and string values remain strings.
- [x] Preserve Play Type value spelling, including fieldGoal, extraPoint, and twoPointConversion.
- [x] Keep Initial Game State as a separate record matched by composite identity. Do not embed it or introduce a Drive record.
- [x] Reject missing, null, wrongly typed, and invalid row values through the established validation boundary.
- [x] Extend the existing real in-memory DuckDB round-trip seam to verify TypeScript → SQL row → database readback → JSON text → parsed row → TypeScript preserves every field.
- [x] Cover all eight Play Types and all three Clock statuses with valid context; include zero duration and a Play consuming the remaining Clock seconds.
- [x] Confirm Play IDs and order values retain their numeric representation and that no Play 999 is serialized as an ordinary Play.
- [x] Use generated test fixtures rather than introducing a new fixed Play seed dataset. Existing required project checks pass.

## Parent

The Play implementation spec in this feature's parent directory defines the JSON representation and approved round-trip testing approach.

## Comments

Implemented the core Play model, contextual validation, real DuckDB persistence, and flat JSON mapping. All three Play tickets are complete. Verification: `npm run db:rebuild` and `npm run check` passed, including 25 tests. Standards review passed; two spec-review findings were fixed and re-reviewed with no remaining blockers. Game State remains a minimal contextual interface until its separate implementation is available.
