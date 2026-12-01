# Allow either kicking specialist in kicking actions

Status: resolved

Source: Request 1 and Q1 in ../legacy-translation-fixes-2/requests.md.

## Agreed behavior

For Punt, Field Goal, Extra Point, Kickoff, and Onside Kick, the Player performing the kick may have Detailed Position K or P. This eligibility does not depend on injury, roster shortage, or absence of another specialist.

Both Detailed Positions already have simplified Player Position K and Player Unit kicking. Keep those classifications unchanged. Kicker and punter in participant tables describe the action performed, without requiring a matching Detailed Position.

Keep all other rules unchanged, including Team membership, Main and Related Player assignments, Event sequences, and snap rules. On Punt, the kicking Player still receives the snap. Field Goal and Extra Point retain their holder and same-Team OL snapper rules. Do not let broader specialist eligibility accidentally change action-specific snap behavior.

## Acceptance

- Accept Detailed Position K and P in the kicking role for all five Play Types.
- Reject non-specialists and specialists on the wrong Team.
- Preserve Punt's snap-receiver requirement and Field Goal and Extra Point snap and holder behavior.
- No roster type change, new eligibility field, or injury condition is introduced.

## Scope and verification

Improve the new model. Legacy data may supply test scenarios; translator changes and fidelity reporting are out of scope. Apply affected meaning consistently across GLOSSARY.md, docs/design/CONCEPTUAL-MODEL.md, docs/design/LOGICAL-DATA-MODEL.md, docs/design/PLAY-TYPES.md, TypeScript, SQL, and JSON. Keep glossary definitions concise, preserve historical documents and existing revision-history rows, and bump edited design document versions.

Update affected tests and fixtures, using test/support/game-fixtures.ts for completed Game examples. Verify accepted and rejected records through public validation boundaries and real DuckDB round trips. Regenerate JSON/CSV examples and run npm run check. Rebuild the seed database if schema or seeds change, following docs/agents/domain.md.

## Comments

2026/12/01: Drafted from the accepted decisions in ../legacy-translation-fixes-2/requests.md. The user confirmed the complete agreement in Q11. Alignment is complete. Implementation has not begun.

2026/12/01: Implemented across affected model docs, TypeScript, SQL, fixtures, and exported JSON/CSV examples. npm run check passes with 102 tests in the shared workspace and 95 tests in the isolated proposed commit. The in-memory DuckDB corpus validates and exports 186 examples; zero-clock conversions are additionally round-tripped and audited in every Period. Fifteen logical-model JSON blocks validate. The persistent seed database was rebuilt with 32 Teams, 1,664 Players, and 272 Games; a direct query confirms no generated Play, Event, or Game State rows there. Standards review has no findings. Spec review's omitted-conversion finding was fixed with a regression test and rechecked with no remaining findings. Unrelated working-tree changes are excluded from the commit.
