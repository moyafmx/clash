# Represent untimed conversions at Period expiry

Status: resolved

Source: Request 2 and Q2–Q10 in ../legacy-translation-fixes-2/requests.md.

## Conversion Clock rules

Every Extra Point and Two Point Conversion consumes zero game-clock seconds, whether or not the Clock has expired. With positive time remaining, its Initial Game State has stopped Clock status; the Play preserves that time and records stopped after-Play status. At zero time, both Initial Game State and after-Play status are expired. A conversion never starts with a running Clock.

Expired means no Clock time remains. It does not imply that all permitted actions in that Period have finished. Do not introduce a new Clock status or persisted field.

A conversion at zero must immediately follow its Team's touchdown on the Play that consumed the Period's remaining time. Both Plays stay in the same Period, including OT. A touchdown at Q1 0:00 is followed by a required conversion at Q1 0:00, never Q2 15:00. After the conversion the Rulebook advances the Period or completes the Game. Every non-conversion Play still requires positive initial Clock time.

Existing conversion participant, Event sequence, scoring, possession, and Drive grouping rules remain unchanged.

## Game State representation and validation

Retain the existing Game State fields and TypeScript types, including numeric clockSecondsRemaining, clockRunStopStatus running/stopped/expired, and period Q1/Q2/Q3/Q4/OT. Relax standalone Game State parsing and SQL row constraints to admit 0/expired for Play-associated states. Continue rejecting inconsistent Clock time/status combinations, including positive time with expired status and zero time with running or stopped status. Final-state marker and down/distance rules stay unchanged.

A standalone Game State row has no Play Type or preceding touchdown, so it cannot establish conversion eligibility. Complete-record validation pairs the state with its Play and predecessor and enforces the zero-clock exception. Include the already-stored Period in validation context where needed to check that the expiring touchdown and conversion share a Period. Apply equivalent checks to persisted records through the database audit. Do not add a duplicate Play Type to Game State.

## Rulebook responsibility

The Rulebook decides whether a conversion is required or the Game ends after the touchdown. Skip a final try whenever it cannot affect the Game's outcome, including when the scoring Team is already guaranteed to win or still trails by at least three. The record validator must not infer the complete Game or overtime outcome solely from scores.

An overtime touchdown does not always end the Game. Permit a required conversion at OT expiry, while leaving the decision to the Rulebook. This spec does not implement broader overtime adjudication or require a new persisted decision flag.

## Explicitly deferred

Multiple overtime Periods and the existing limitation that final Game States require zero remaining Clock time remain unchanged. This spec does not expand other Play Types to zero-clock starts or add penalty-related untimed downs.

## Acceptance

- Accept both conversion Types immediately after an expiring touchdown in Q1, Q2, Q3, Q4, and OT, in the same Period, with zero duration and expired Clock before and after.
- Accept both conversion Types at positive time with stopped Clock before and after, unchanged time, and zero duration.
- Reject positive conversion duration, running initial conversion Clock, inconsistent Clock time/status, zero-clock non-conversions, missing or wrong-Team touchdown predecessors, and conversion deferral to the next Period.
- Preserve existing Drive grouping for offensive, defensive-return, and transition-play touchdowns.
- Demonstrate that a Rulebook-decided Game ending can omit the conversion without adding a score-only completion rule to record validation.
- Verify standalone row parsing, complete records, and real DuckDB audit behavior so permissive row parsing does not permit invalid complete Games.

## Rule reference

The [2026 NFL rulebook](https://static.www.nfl.com/image/upload/fl_attachment/league/tqivdkzt9mu6wdgsh1ku.pdf), Rules 4-8-2(c), 11-3-1, and 16-1-3, informs these decisions. The accepted model scope and explicit deferrals above govern implementation.

## Scope and verification

Improve the new model. Legacy data may supply test scenarios; translator changes and fidelity reporting are out of scope. Apply affected meaning consistently across GLOSSARY.md, docs/design/CONCEPTUAL-MODEL.md, docs/design/LOGICAL-DATA-MODEL.md, docs/design/PLAY-TYPES.md, TypeScript, SQL, and JSON. Keep glossary definitions concise, preserve historical documents and existing revision-history rows, and bump edited design document versions.

Update affected tests and fixtures, using test/support/game-fixtures.ts for completed Game examples. Verify accepted and rejected records through public validation boundaries and real DuckDB round trips. Regenerate JSON/CSV examples and run npm run check. Rebuild the seed database if schema or seeds change, following docs/agents/domain.md.

## Comments

2026/12/01: Drafted from the accepted decisions in ../legacy-translation-fixes-2/requests.md. The user confirmed the complete agreement in Q11. Alignment is complete. Implementation has not begun.

2026/12/01: Implemented across affected model docs, TypeScript, SQL, fixtures, and exported JSON/CSV examples. npm run check passes with 102 tests in the shared workspace and 95 tests in the isolated proposed commit. The in-memory DuckDB corpus validates and exports 186 examples; zero-clock conversions are additionally round-tripped and audited in every Period. Fifteen logical-model JSON blocks validate. The persistent seed database was rebuilt with 32 Teams, 1,664 Players, and 272 Games; a direct query confirms no generated Play, Event, or Game State rows there. Standards review has no findings. Spec review's omitted-conversion finding was fixed with a regression test and rechecked with no remaining findings. Unrelated working-tree changes are excluded from the commit.
