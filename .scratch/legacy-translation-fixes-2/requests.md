# Fixes from the legacy week-1 translation, round 2

Status: resolved

> **Note:** Every change in this document must be applied consistently across all implementations of the model: the glossary (`GLOSSARY.md`), the conceptual model (`docs/design/CONCEPTUAL-MODEL.md`), the logical model (`docs/design/LOGICAL-DATA-MODEL.md`, along with `docs/design/PLAY-TYPES.md`), TypeScript, SQL, and JSON. A request is not complete until all of them agree.

These requests come from the second translation of the 16 week-1 legacy games (`tmp/new-school/week-1/REPORT-after-fixes.md`), after round 1 (`.scratch/legacy-translation-fixes/requests.md`) was implemented. Each request should become its own spec before it is implemented.

## Request 1: Let kickers punt and punters kick

Status: resolved

### Problem

Validation requires a specific roster position for each kicking role (`src/play-types.ts`):

| Play Type | Kicking Player must be |
| --- | --- |
| Punt | P |
| Field Goal, Extra Point | K |
| Kickoff, Onside Kick | K |

In real games the other specialist sometimes fills in. Week 1 had 10 such plays, all rejected:

- MIA: punter Bradley Pinion kicked 3 kickoffs, 2 extra points and 1 field goal after kicker Riley Patterson was injured (game 009).
- NE: the roster has no punter, so kicker Andy Borregales punted 3 times (game 016).
- PIT: kicker Chris Boswell punted once (game 002).

### Request

For Punt, Field Goal, Extra Point, Kickoff, and Onside Kick, accept a kicking Player listed as either K or P. Kickers can punt, and punters can kick.

All other rules for these Play Types stay the same, including Team membership, the Main and Related Player assignments, the snap rules, and the Event sequences.

## Request 2: Allow untimed conversions at 0:00

Status: resolved

### Problem

Every Game State for Plays 1–998 must have more than 0 seconds left on the clock. Under NFL rules, the try after a touchdown is an untimed down: if a touchdown is scored as time expires, the Extra Point or Two Point Conversion is still attempted at 0:00. The model cannot store it.

Week 1 example (game 016): a touchdown on the last play of Q1 was followed by an Extra Point at 0:00. The Play was rejected.

### Request

Allow an Extra Point or Two Point Conversion Play whose Initial Game State has 0 seconds remaining, when it follows a touchdown scored on the play that ended the Period. This applies at the end of every Period, including overtime.

**Exception:** no try is recorded at the end of the game, in regulation or overtime, when the score after the touchdown is already enough for the scoring Team to win.

Only conversion Plays are allowed at 0:00. Every other Play still requires more than 0 seconds on the clock.

### Open questions for the spec

- **NFL rule nuance.** The NFL skips the final try whenever it cannot affect the outcome. That also covers a Team still trailing by 3 or more after the touchdown, because a try cannot tie or win the game. Should the exception match the NFL rule exactly?
- **Clock values.** What duration and clock status does the conversion Play record (0 seconds, `expired`)? Does the period then end after the try?
- **Overtime.** Under current NFL overtime rules, does a touchdown that ends the game always fall under the exception?

## Alignment status

The accepted interview decisions below supersede conflicting original wording. Alignment covers the new model, with Rulebook decisions kept separate from record validation. Implementation has not begun. The user confirmed the complete agreement in Q11. Alignment is complete.

Draft specs:

1. [Shared specialist eligibility](../kicking-specialist-eligibility/spec.md)
2. [Untimed conversions](../untimed-conversions/spec.md)

## Comments


### Alignment round 1 — 2026/12/01

Scope: Improve the new model. Legacy data supplies sample scenarios; translator changes and fidelity reporting are outside this exercise. Create one spec per request after the design decisions are settled. Alignment is in progress; implementation has not begun.

- Q1 accepted: Detailed Position K or P is eligible for Punt, Field Goal, Extra Point, Kickoff, and Onside Kick, without injury or roster-shortage conditions. Both already have simplified Player Position K. Roster classification, Team membership, participants, and action-specific snap rules remain unchanged.
- Q2 accepted: Extra Point and Two Point Conversion may start at 0:00 immediately after a touchdown that consumed the Period's remaining time. The conversion remains in that Period, including OT. Every other Play Type still requires positive initial Clock time.
- Q3 accepted: The Rulebook determines whether the Game ends after the touchdown or a conversion is required. Record validation checks conversion context without inferring complete overtime outcomes from score alone.

Factual reference: The 2026 NFL rulebook, https://static.www.nfl.com/image/upload/fl_attachment/league/tqivdkzt9mu6wdgsh1ku.pdf, Rules 4-8-2(c), 11-3-1, and 16-1-3. Every NFL try is untimed. An OT touchdown does not always end the Game. These facts inform the remaining decisions; they do not automatically expand the agreed model scope.


### Alignment round 2 — 2026/12/01

- Q4 remains open. The user requested the consequences of representing zero-clock conversions as expired before deciding.
- Q5 accepted: Every Extra Point and Two Point Conversion consumes zero game-clock seconds. With positive time remaining, it preserves that time and leaves the Clock stopped; at zero it leaves the Clock expired. Exact zero-clock Initial Game State representation remains open under Q4.
- Q6 accepted with explicit responsibility: Skip a final try whenever it cannot affect the Game's outcome, including a Team already guaranteed to win or still trailing by at least three. The Rulebook makes that decision; record validation does not independently infer the full outcome from scores.
- Q7 remains open. The user requested the current Game State data type and whether it must change.
- Q8 accepted: Broader overtime representation stays unchanged. Multiple OT Periods and final Game States with positive remaining Clock time are deferred.


### Alignment round 3 — 2026/12/01

- Q4 accepted after clarification: A zero-clock conversion has Initial Game State 0/expired, duration zero, and after-Play status expired. Expired means the Clock has reached zero, not that no more Plays may occur in that Period. A required conversion precedes Rulebook advancement to another Period or completion of the Game. No new Clock status or stored field is needed.
- Q7 accepted after clarification: Retain the current Game State fields and types. Relax standalone parsing and SQL constraints to admit 0/expired for Play-associated states; complete-record validation verifies conversion eligibility using the associated Play, preceding touchdown, and matching Period. Extend validation context with the already-stored Period where needed. Non-conversion Plays still require positive initial Clock time.


### Alignment round 4 — 2026/12/01

- Q9 accepted: A required conversion occurs before advancing the Period. For example, a touchdown at Q1 0:00 is followed by a conversion at Q1 0:00, never Q2 15:00. After the conversion the Rulebook advances the Period or completes the Game. No ordinary Play may follow at 0:00.
- Q10 accepted: Every conversion starts with a stopped Clock when positive time remains, or expired Clock at zero. It consumes zero game-clock seconds and retains the same time and Clock status afterward. Conversions cannot start with a running Clock.

All individual decisions and the complete agreement are confirmed by the user in Q11.


### Final confirmation — 2026/12/01

Q11 accepted: The user confirmed both specs represent the complete agreement. Alignment is complete. Implementation has not begun; request and spec statuses remain needs-triage until the model changes are implemented.


### Implementation complete — 2026/12/01

Both linked specs are implemented and resolved. Every kicking specialist may perform any kicking action while retaining roster classification and action-specific snap rules. All conversions consume zero Clock seconds; eligible 0:00 conversions stay in their touchdown's Period. Continued play after an expiring touchdown requires the conversion, while Rulebook-decided Game completion can omit it. No score-only completion rule or broader overtime representation was introduced.

Verified with npm run check: 102 tests in the shared workspace and 95 in the isolated proposed commit. The in-memory DuckDB export contains 186 examples; additional persisted-audit tests cover both zero-clock conversion Types in Q1, Q2, Q3, Q4, and OT. Fifteen logical-model JSON blocks validate. The persistent seed database was rebuilt and directly queried: 32 Teams, 1,664 Players, 272 Games, and no generated Plays, Events, or Game States. Standards review found no issues. Spec review's omitted-conversion finding was fixed and rechecked.
