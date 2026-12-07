# Architecture deepening checkpoint
Updated: 2026-12-06

## Scope and approved decisions
The operator approved candidates 1, 2 and 3 of the architecture review (report: /tmp/architecture-review-20261206-231849.html, temporary). Each is behavior-preserving and lands as its own commit on main.
1. One owner for the stored record shape: Play, Event and Game State rows derived from the entity fields by a case rename instead of hand lists; tests store Game rows through the production writer.
2. One owner for Clock and Period rules: the two-minute warning, overtime and timeout rules stated once and used by the Rulebook, Game Record validation and runoff. Default taken without asking: Game Record validation stays an independent walk of the records (it confirms the Rulebook rather than calling it); only the rule constants and predicates are shared. ADR-0007's "same code that validates stored Games" sentence is corrected to match.
3. A Stored League module: one interface for storing, validating and auditing a League's Games, used by rebuild-db, sim:season and check-db; each stored Game validated once.
Excluded: candidates 4 to 6; Play Types; GameSim files; db:rebuild.

## Working state
main, baseline 60e3ff4. Pin baseline regenerated at 60e3ff4 (seeds 1 and 7, 544 Games).

## Progress
- [x] 1 stored record shape (Game File keys now follow entity field order; same data, checked key-order-insensitive over 1088 files)
- [x] 2 Clock rules (owners: rulebook/clock.ts and rulebook/overtime.ts; the Game State parser keeps its own OT ? 2 : 3 timeout bound to avoid importing the Rulebook)
- [ ] 3 Stored League

## Verification
Per commit: npm run check:fast, the DuckDB test files the change touches via node --test, and the seed 1 and 7 pin byte-identical.

## Pending approvals
None. Not pushed.

## Next action
Candidate 3.
