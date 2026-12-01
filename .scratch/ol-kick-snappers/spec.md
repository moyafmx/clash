# Allow any OL Player to snap kick Plays

Status: resolved

## Agreed scope

Punt, Extra Point, and Field Goal snaps accept any Player whose simplified Position is OL: LT, LG, C, RG, RT, or LS. Player Unit does not restrict eligibility, and Player classifications remain unchanged. The snapper must belong to the kicking Team. Main/Related Player assignments, snap recipient requirements, and all Event sequences remain unchanged.

Update current participant documentation and validation. Verify all six eligible positions, reject non-OL and opposing-Team snappers, exercise offense-unit OL snappers through existing complete-Game/DuckDB tests, and regenerate JSON/CSV examples. No schema, seed, glossary-definition, or historical-document change is required.

## Comments

- User clarified that the removed restriction concerns Player Unit, not Team membership. The change applies to all three kick Play Types.

- Implemented shared OL eligibility and same-Team validation. Added positive coverage for LT/LG/C/RG/RT/LS and negative coverage for non-OL and opposing-Team snappers. Updated versioned participant documentation and exercised offense-unit centers through all 19 Punt, 3 Extra Point, and 10 Field Goal exported examples. `npm run typecheck`, `node --test test/play-types.test.ts`, and the final `CLASH_QUIET_TESTS=1 npm run check` pass (83 tests). Standards and Spec reviews: no findings.
