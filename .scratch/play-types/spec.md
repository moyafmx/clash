# Implement the eight Play Types and transition-aware Drive grouping

Status: resolved

## Problem Statement

Clash has a confirmed model for eight Play Types, but its implemented records still use the earlier catalogue and accept Events without checking their football sequences. Kickoffs still require Drive membership, kneels remain a separate Play Type, and a scramble after a dropback cannot be classified and validated using the final rules. Data readers and simulation developers cannot yet rely on stored Plays to describe the action that occurred, identify its participants consistently, or distinguish Drive Plays from Transition Plays.

The completed design must become a validated record contract across TypeScript, SQL, and flat JSON without implementing a simulator or expanding the agreed football scope.

## Solution

Implement the confirmed Kickoff, Rush, Pass, Punt, Extra Point, Field Goal, Two Point Conversion, and Onside Kick models. Accept their defined Event branches and reject unsupported sequences, contradictory participant assignments, incorrect possession, and invalid Yard Gain conventions at the completed-batch boundary.

Keep Kickoff and Onside Kick outside Drives. Also keep conversions outside Drives when they follow transition-play touchdowns or defending-Team return touchdowns. Preserve global Play identity and order, while starting and numbering actual Drives only when their first scrimmage Play occurs.

Use the existing model validation and real DuckDB and JSON round-trip boundaries. Preserve the existing Game State, Clock, identity, and Player membership guarantees. The confirmed Event and Branch participant tables are the authoritative acceptance contract; the Week 1 source report is background material rather than a standard to reproduce.

## User Stories

1. As a simulation developer, I want exactly the eight confirmed Play Types, so that the record catalogue matches Clash's domain model.
2. As a data reader, I want Play Type to describe the original action that occurred, so that an intended pass that becomes a scramble is recorded as Rush.
3. As a data reader, I want sacks and direct dropback fumbles classified as Pass, so that those actions remain distinguishable from rushing attempts.
4. As a data reader, I want a turnover return to retain the original Play Type, so that a run followed by a fumble return remains Rush.
5. As a data reader, I want Two Point Conversion to retain its conversion classification, so that rushing and passing actions during a try are not confused with ordinary scrimmage Plays.
6. As an application developer, I want standalone Run and Kneel Play Type values removed, so that legacy values cannot continue to create inconsistent records.
7. As a data reader, I want each Play to retain its ordered Events, so that I can reconstruct the action and outcome without relying on a narrative string.
8. As an application developer, I want Event order independent of Event identity, so that valid identity gaps do not change the sequence.
9. As a data reader, I want the first and final Events marked correctly, so that action-ending Events followed by scoring or conversion outcomes are not mistaken for the Play End.
10. As an application developer, I want unsupported Events and branches rejected in completed Plays, so that syntactically valid names cannot describe invalid football sequences.
11. As a data reader, I want Event possession recorded immediately before each Event, so that the meaning of possession is consistent across all Play Types.
12. As an application developer, I want Main Player to belong to the Event or Play's Possession Team, so that participant references do not contradict possession.
13. As a data reader, I want Related Player to identify a participant from either Team, so that recoverers, interceptors, kickers, and tacklers can be represented without exceptions to Main Player membership.
14. As an application developer, I want named participant roles required where specified and absent roles stored as null, so that complete football records do not silently omit required Players.
15. As an application developer, I want Main Player and Related Player to remain distinct, so that one Player is not recorded twice for the same action.
16. As a data reader, I want recovery and possession-change Events to record the gaining Player as Related Player with no Main Player, so that pre-Event possession remains consistent.
17. As a data reader, I want fumbleRecovered and fumbleLost named relative to the immediately preceding fumble, so that a second fumble is not classified relative to the wrong Team.
18. As a data reader, I want explicit possession-change Events where the Play Type requires them, so that returns identify the correct Possession Team.
19. As a data reader, I want playerless inbounds tackles after specified recoveries, so that the agreed no-advance simplifications are explicit.
20. As a data reader, I want action endings distinguished from final scoring or conversion outcomes, so that a tackle can precede safety or conversion failure.
21. As a data reader, I want Kickoff and Onside Kick outside every Drive, so that transition actions are not assigned artificially to a Team's Drive.
22. As an application developer, I want both Drive grouping fields null on Transition Plays and positive on Drive Plays, so that partial or ambiguous grouping is rejected.
23. As a data reader, I want global Play numbering to include transitions, so that the complete Game remains ordered without a second identity system.
24. As a data reader, I want Drive numbering to skip Transition Plays, so that consecutive transitions do not create empty or kick-only Drives.
25. As a data reader, I want the next scrimmage Play after a transition to start the next Drive for the Team with possession, so that successful and failed onside kicks lead to the correct group.
26. As a data reader, I want an ordinary possession-changing Play retained in its starting Team's Drive, so that the original offensive action stays in its original group.
27. As a data reader, I want a conversion after the Drive Team's touchdown kept in that Drive, so that its scoring sequence remains grouped.
28. As a data reader, I want conversions after transition-play touchdowns outside Drives, so that a return touchdown does not create a Drive just for its conversion.
29. As a data reader, I want conversions after defending-Team return touchdowns outside Drives, so that the scoring Team's conversion does not violate the original Drive's common starting possession.
30. As a simulation developer, I want existing Initial Game State and Clock continuity checks preserved for transitions, so that optional Drive membership does not weaken Game validation.
31. As a data reader, I want Kickoff to start with receiving-team possession and no Snap, so that the agreed ordinary-kick convention remains intact.
32. As a data reader, I want distinct Kickoff touchback, fair-catch, and return branches, so that a bare kickoff cannot masquerade as a completed Play.
33. As a data reader, I want Kickoff returns to end explicitly in a tackle, out-of-bounds action, or touchdown, so that the final action is recorded.
34. As a data reader, I want a return Event even when a modeled return gains zero yards, so that zero movement is distinguishable from a no-return outcome.
35. As a simulation developer, I want ordinary Kickoff fumbles and safeties excluded, so that implementation respects the agreed simplified scope.
36. As a data reader, I want Rush to cover handoffs, QB keepers, scrambles, and kneels, so that all four agreed openings use one actual-action classification.
37. As a data reader, I want rushing movement recorded before explicit endings or fumbles, so that Yard Gain is not duplicated on ending Events.
38. As a simulation developer, I want either Team to recover a Rush fumble, so that retained and lost fumbles are both representable.
39. As a data reader, I want a first fumble recovered by the starting Team to end without advance, so that the simplification is consistent across recovery branches.
40. As a data reader, I want a first fumble recovered by the opponent to permit a fumble return, so that the resulting field movement is recorded.
41. As a simulation developer, I want at most two fumbles in a Rush or applicable Pass Play, so that loose-ball branches remain bounded.
42. As a data reader, I want either recovery after the second fumble to end with a playerless tackle, so that no third movement or fumble branch is introduced.
43. As a data reader, I want rushing safeties recorded after an inbounds tackle, so that the action and scoring outcome are both explicit.
44. As a simulation developer, I want return safeties and kneel safeties excluded from Rush, so that only the agreed safety branches are accepted.
45. As a data reader, I want both recovered and unrecovered original-fumble touchbacks, so that the two agreed end-zone outcomes are distinguishable.
46. As a simulation developer, I want other unrecovered Rush fumbles and return-fumble touchbacks excluded, so that unsupported loose-ball outcomes are rejected.
47. As a data reader, I want kneel Event and Play Yard Gain recorded as zero, so that the simplification is consistent in storage and interpretation.
48. As a data reader, I want completions to identify the QB as Main Player and receiver as Related Player, so that passing attribution follows the confirmed convention.
49. As a data reader, I want a completion Event to include yards after the catch, so that a separate receiver movement Event is unnecessary.
50. As a data reader, I want incompletions to record zero Yard Gain and an optional intended receiver, so that a failed pass is complete without inventing a receiver.
51. As a data reader, I want sacks to identify the QB and sacker and record the loss before the tackle, so that sack yardage is not treated as rushing yardage.
52. As a data reader, I want interceptions followed by explicit possession change and interception return, so that the passing and return portions remain distinguishable.
53. As a data reader, I want interception distance separated from return distance, so that net field movement can be interpreted without crediting intercepted distance as passing yardage.
54. As a data reader, I want interception touchbacks to include a zero-yard return and an optional ordinary inbounds tackle, so that both agreed terminal sequences are represented.
55. As a simulation developer, I want fumbles after dropback, completion, and sack to reuse the confirmed recovery rules, so that Pass does not invent a second loose-ball model.
56. As a data reader, I want a direct dropback fumble located at the line of scrimmage for simplicity, so that no unrecorded dropback movement is required.
57. As a data reader, I want Rush and Pass Play Yard Gain measured as net movement in the starting Team's direction, so that an 8-yard gain followed by an opponent's 20-yard return records minus 12 on the Play.
58. As a data reader, I want Event Yard Gain measured in each Event's Possession Team's direction, so that the same example retains plus 8 on the run and plus 20 on the return.
59. As a data reader, I want touchback Play Yard Gain based on awarded field position, so that null Yard Gain on a touchback Event does not lose the resulting net distance.
60. As a data reader, I want Punt to begin with Snap and actual punt, so that a source-specific punt-team setup Event is unnecessary.
61. As a data reader, I want separate Punt fair-catch, touchback, out-of-bounds, downed, and returned outcomes, so that no-return outcomes retain their distinct meanings.
62. As a data reader, I want blocked punts distinguished from normal punts and recovered by either Team, so that blocked-kick outcomes are explicit.
63. As a data reader, I want kicking-Team blocked-punt recovery to end without advance, so that the recovery-ending rule is consistent.
64. As a data reader, I want receiving-Team blocked-punt recovery to lead to a Punt return, so that the return movement is recorded separately.
65. As a data reader, I want an unrecovered blocked punt out of bounds followed by possession change, so that the agreed automatic turnover is explicit.
66. As a simulation developer, I want the agreed kicking-Team recovery safety on a blocked punt, so that its playerless tackle and subsequent scoring Event are representable.
67. As a simulation developer, I want Punt-return fumbles to end after recovery and omit return safeties and return-fumble touchbacks, so that the confirmed Punt scope is enforced.
68. As a data reader, I want Punt Event distances retained but Punt Play Yard Gain null, so that kick and return components are not misrepresented as a Play-level gain.
69. As a data reader, I want Extra Point to have only good, missed, and blocked branches after Snap and kick, so that holding, fake, recovery, and return branches are not introduced.
70. As a data reader, I want Extra Point participants to identify the holder, long snapper, kicker, and blocker on their agreed Events, so that omitting a hold Event does not change Snap attribution.
71. As a data reader, I want Extra Point Play and Event Yard Gain null, so that conversion outcomes are not mistaken for field advancement.
72. As a data reader, I want good and unblocked missed Field Goals to end explicitly, so that unmodeled missed-kick returns cannot appear.
73. As a simulation developer, I want blocked Field Goals to support either recovery and the agreed defensive return branches, so that their richer outcomes remain distinct from Extra Point.
74. As a data reader, I want a successful Field Goal's NFL kick distance on the Play, so that a good kick from the opponent's 37 is recorded as 47 yards.
75. As a data reader, I want missed and blocked Field Goal Play Yard Gain null, so that unsuccessful attempts do not report a successful kick distance.
76. As a data reader, I want blocked Field Goal movement on the kick Event and subsequent movement on the return Event, so that recovery position and return distance remain separate.
77. As a simulation developer, I want Field Goal return fumbles to end on recovery while excluding safety and return-fumble-touchback branches, so that the model does not expand beyond the confirmed design.
78. As a data reader, I want offensive Two Point Conversion success represented by its own scoring Event, so that the Rulebook does not interpret it as a six-point touchdown.
79. As a data reader, I want failed Two Point Conversions to end with an explicit failed-result Event, so that a tackle or incomplete pass alone does not obscure the result.
80. As a data reader, I want conversion interceptions and fumbles to end without possession-change Events or defensive returns, so that the agreed conversion-specific simplification is preserved.
81. As a simulation developer, I want conversion fumbles to require recovery and omit safeties, so that every accepted branch has one of the agreed offensive success or failure outcomes.
82. As a data reader, I want Onside Kick distinct from Kickoff and starting with kicking-team possession, so that its different rules are expressed directly.
83. As a data reader, I want successful and failed onside kicks named from the kicking Team's perspective, so that success unambiguously means kicking-Team recovery.
84. As a data reader, I want a successful onside kick to end in a playerless tackle without possession change, so that the kicking Team retains possession consistently.
85. As a data reader, I want a failed onside kick followed by possession change and a receiving-Team return, so that the alternate initial-possession convention remains coherent.
86. As a simulation developer, I want onside returns to omit fumbles and safeties and require recovery, so that only the five confirmed branches are accepted.
87. As a data reader, I want a kicker who recovers an onside kick recorded only once among Play participants, so that the distinct-Player constraint is preserved.
88. As a maintainer, I want the confirmed records to round-trip through real DuckDB and flat JSON, so that null grouping, participant assignments, distances, and order survive persistence.
89. As a maintainer, I want documentation examples and the shared closing-game fixture migrated with the model, so that executable examples describe the implemented contract.
90. As a maintainer, I want existing identity, roster, Game State, Clock, and storage checks preserved, so that adding football sequences does not weaken established record guarantees.

## Implementation Decisions

- Treat the final Play Type design, glossary, conceptual model, logical model target rules, and transition-grouping ADR as the authoritative model. Preserve the existing natural Team keys and legible row representations. Earlier resolved specs describing universal Drive membership, standalone Run or Kneel, or recipe-based classification are historical and do not override the final model.
- Extend the existing model parsing, completed-batch validation, row mapping, stored-database validation, schema, shared fixtures, and documentation-example integration. Do not introduce a new service, a second persistence mechanism, or a Drive entity.
- The catalogue is kickoff, rush, pass, punt, extraPoint, fieldGoal, twoPointConversion, and onsideKick. Remove the legacy run and standalone kneel Play Type values while retaining run and kneel as Event Names. Migrate callers and fixtures in the same implementation wave rather than preserving a parallel legacy API.
- Play Type records the original action that occurred. A scramble after dropback is Rush; sacks and direct dropback fumbles remain Pass. Subsequent returns do not reclassify the Play. Conversion context keeps Two Point Conversion distinct regardless of its underlying action. Keep intended-action selection and stochastic generation deferred.
- Implement the exact allowed Event sequences and participant requirements in the eight confirmed Event and Branch tables. The tables are exhaustive for this iteration after expanding their documented prefixes; they are not suggestions to reproduce or extend using the Week 1 source data.
- Preserve Event identity separately from Event order. Completed Plays have one or more Events, consecutive Event order, and exactly one Play Start on the first Event and Play End on the final Event. A tackle, incomplete pass, or out-of-bounds action is not terminal when its branch includes a later result Event.
- Enforce recognized Event Names and per-Play sequences at the completed-batch boundary, in addition to the existing syntactic and row-level parsing constraints. Boundary parsing handles unknown external data; internal logic works with validated domain values. Avoid duplicating an independent football sequence interpreter across TypeScript and SQL.
- Preserve pre-Event possession everywhere. Main Player belongs to the current Possession Team, Related Player may belong to either participating Team, and the two Players are distinct. Required table roles must be present; None is explicitly null. Preserve current-roster and participating-Team validation.
- Recovery and possession-change Events have no Main Player and identify the recoverer as Related Player. The possession-change Event retains old possession; Events after it use the new Possession Team. An award without a recovering Player has null Player references. Two Point Conversion omits possession-change Events on turnovers exactly as specified in its tables.
- Use fumbleRecovered and fumbleLost relative to the Team committing the immediately preceding fumble. Punt and Field Goal recovery names remain relative to the kicking Team. Onside Kick instead uses onsideKickSuccessful for kicking-Team recovery and onsideKickFailed for receiving-Team recovery.
- Playerless tackleInbounds marks the specified no-advance recovery endings. Ordinary tackles identify ball carrier and tackler. Scoring and conversion-result Events have their own participant assignments and null Event Yard Gain. Do not infer a credited tackle or invent a tackler for a playerless recovery-ending Event.
- Drive remains an optional numbered grouping, not an entity or foreign key. A valid grouping has both positive driveNumber and playOrder; a Transition Play has both null. Represent paired nullability coherently in types and enforce it at parsing and SQL boundaries. Reject one-null, one-present combinations.
- Kickoff and Onside Kick are always Transition Plays. Extra Point and Two Point Conversion are Transition Plays after transition-play or defending-Team return touchdowns; otherwise they stay in the scoring Drive when its Team scored. Ordinary Rush, Pass, Punt, and Field Goal remain Drive Plays even when a defender returns the ball for a touchdown.
- Global Play IDs remain consecutive from 1 through 998 within a Game, including transitions. The final Game State marker 999 is not a Play. Drive numbers count actual Drives from 1, and Play order counts Plays within each Drive from 1. Do not allocate a Drive solely because a transition occurs, including a transition at the end of the available record sequence.
- The next scrimmage Play after a transition begins the next Drive for its Possession Team. Consecutive transitions do not increment Drive numbers. Successful Onside Kick recovery starts a kicking-Team Drive on the next scrimmage Play; failure starts a receiving-Team Drive there. Within every Drive, Initial Game States retain a common starting Possession Team.
- A possession-changing Drive Play remains in its starting Team's Drive. Grouping a subsequent conversion requires the actual scoring Team, not merely the prior Play's initial possession. Extend the existing complete-Game context with the necessary validated scoring facts or obtain them from its Events; do not add a duplicated persisted scoring flag to every Event or implement a Rulebook to supply these facts.
- Make Drive fields nullable in SQL and row representations, preserving explicit nulls in JSON. Keep uniqueness for Game, Drive number, and Play order on Drive Plays, and preserve existing composite Play and Event keys, foreign keys, order constraints, and Player references. SQL checks must handle null explicitly rather than relying on a positive-number check alone.
- Kickoff starts with receiving-team possession; Onside Kick starts with kicking-team possession. Their first Events are kickoff and onsideKick respectively, without Snap. Punt starts with punting-team possession. Extra Point and Field Goal Snap participants are holder and long snapper; ordinary rushing, passing, and Two Point Conversion Snap participants are QB and center.
- Keep null Down and Yards To Down for Kickoff, Onside Kick, and conversion Initial Game States. Preserve their composite Play links and the existing duration, Clock status, Period, final-state, and continuity checks. Do not embed Game States inside Plays.
- Event Yard Gain is signed in that Event's Possession Team's direction. Movement Events carry movement before the next distinct action; completion includes yards after catch. Preserve zero for incompletion and kneel, and null for specified setup, recovery, ending, and scoring Events.
- Rush and Pass Play Yard Gain measure net field movement in the starting Team's direction. Use awarded touchback position when applicable rather than summing only movement Events. A run of 8 followed by an opponent's return of 20 records minus 12 on the Play, plus 8 on run, and plus 20 on fumbleReturn. Kneel Event and Play Yard Gain are zero for simplicity.
- Kickoff, Punt, Extra Point, Two Point Conversion, and Onside Kick Play Yard Gain are null. A good Field Goal records NFL field-goal distance on the Play; a missed or blocked Field Goal records null. These conventions intentionally do not share a universal Play Yard Gain formula.
- NFL Field Goal distance starts at the actual kick spot and includes the distance to the goalposts. A kick from the opponent's 37 records 47 when good. Do not assume every kick is placed seven yards behind the line. Exact kick placement and Rulebook-awarded field positions can be supplied as contextual facts for validation without implementing their generation or inventing new persisted Event payloads.
- An ordinary Punt records distance to reception, downing, or out-of-bounds position; a touchback measures only to the receiving goal line. A blocked Punt records signed displacement to recovery or the dead-ball spot. Returns record subsequent movement separately. A good or unblocked missed Field Goal has null kick Event Yard Gain; a blocked Field Goal records signed displacement to recovery or out of bounds on its kick Event.
- Pass interception distance runs from the line of scrimmage to the interception, capped at the goal line for an end-zone interception. It is field-position information, not completed passing yardage. Interception touchbacks retain a zero-yard interceptionReturn and optionally a regular inbounds tackle before touchback. Direct dropback fumbles occur at the line of scrimmage for simplicity.
- For Rush and applicable Pass branches, the first starting-Team fumble recovery ends without advance; an opponent recovery may return. A second fumble recovered by either Team ends with a playerless tackle and possession change when required, with no further return. Interception-return, Punt-return, and Field Goal-return fumbles end after their recovery. Two Point Conversion fumbles always end after recovery without possession change. Do not silently apply one recovery continuation rule to every Play Type.
- Preserve the confirmed per-type exclusions. Ordinary Kickoff has no fumbles or safeties. Punt permits the specified kicking-Team recovery safety but no return safety. Extra Point blocks end immediately, without recovery or return. Field Goal has blocked-kick returns but no unblocked-miss returns or safety branches. Two Point Conversion has no defensive returns or safety branches. Onside Kick has no fumbles or safeties and every branch requires recovery.
- A blocked Punt or Field Goal going out of bounds has possessionChange after the out-of-bounds Event. Normal Punt no-return branches have possessionChange before their terminal outcome. Successful Onside Kick has no possession change; failed Onside Kick has it before the return. Preserve these specified placements rather than imposing a universal kick-ending order.
- Keep existing flat snake-case SQL and JSON field names and camel-case Event Name and Play Type values. Do not add generic payloads, touchdown flags, a transition Play Type, or a separate transition entity. Transition is Drive membership, not a ninth Play Type.
- Update executable examples and shared validated fixtures together with parsers and schema. The bound kickoff touchback example must move to null Drive grouping in the same implementation. Replace legacy fixture classifications and invented completed-sequence Events where they conflict with the new acceptance contract.
- Rebuild the local database after schema changes using the existing rebuild workflow. Keep schema enforcement, complete-batch application validation, and stored-database auditing consistent. Report seed loading separately from insertion and verification of generated example records.

## Testing Decisions

- The user approved extending the existing complete-Game validation and real DuckDB and JSON round-trip tests. Prefer one logical behavioral seam: submit complete Plays, Events, and Initial Game States with the required Game, Player, and outcome context, and observe acceptance, rejection, and preserved values. Reuse the public model validators and existing persistence boundary rather than introducing a new test harness or simulator.
- Test externally observable contracts, not private helper structure or the shape of an internal sequence implementation. Use the real schema and in-memory DuckDB. Do not mock the database or assert a second hand-written implementation of the same sequence rules.
- Prior art is the existing Play and Event parsing, complete-batch relationship validation, Player membership tests, real DuckDB storage tests, flat JSON round trips, and the shared closing-game fixture that checks records and Clock continuity before use.
- Expand every documented branch prefix and exercise every confirmed branch at the completed-batch seam. Preserve the required participant assignments, possession timeline, distances, and final Event marker. Reuse a small complete-Game fixture builder with explicit facts rather than creating many unrelated test seams.
- Include an invalid near-neighbor for each meaningful rule: omitted required Events, wrong Event order, unsupported ending, missing required Player, incorrect Team membership, duplicate Players, misplaced possession change, and a wrong action or conversion classification. Use wrong-but-syntactically-valid Event Names to prove sequence enforcement adds value beyond row parsing.
- Cover all eight Play Types through model, real SQL, and JSON round trips, including null Drive grouping, zero and negative distances, optional receivers and fumble forcers, a kicker recovering their own onside kick, and Event identity gaps with consecutive Event order.
- Verify a three-opening Rush expansion covers handoff, keeper, and scramble, while kneel remains its own branch. Verify dropback followed by run is rejected as Pass and accepted as Rush; sacks and direct dropback fumbles remain Pass. Verify conversion runs and passes retain Two Point Conversion classification.
- Verify both original-fumble recoveries, both second-fumble recoveries, and return-fumble endings by either Team. Reject a third fumble, any prohibited advance after terminal recovery, incorrect recovered-versus-lost naming, and possession labels based on the wrong fumble or starting Team.
- Exercise Rush and Pass safety branches only where agreed. Verify tackle precedes safety and final scoring is the Play End. Reject return and kneel safeties, Field Goal safeties, conversion safeties, and the other excluded branches.
- Verify recovered and unrecovered original-fumble touchbacks, both interception-touchback variants, and Punt and Kickoff touchbacks. Reject bare kickoff, omitted zero-yard returns where required, prohibited return-fumble touchbacks, and invented recoveries on unrecovered branches.
- Exercise both ordinary Punt no-return possession-change placement and blocked-kick out-of-bounds placement. Cover both blocked-punt recoveries, its kicking-Team recovery safety, return fumbles, and absence of an unrecovered dead-inbounds blocked-punt branch.
- Verify Extra Point good, missed, and blocked are the only branches; block is immediately terminal. Verify Field Goal good, missed, both blocked recoveries, blocked out of bounds, each return ending, and both return-fumble recoveries. Reject fake branches, unblocked-miss returns, Extra Point recovery branches, and unsupported scoring outcomes.
- Verify Two Point Conversion success and each failed run, completion, sack, incompletion, interception, and fumble-recovery branch. Failure must be explicit and final; turnover branches must omit possession change and defensive return. Reject unrecovered conversion fumbles.
- Verify all five Onside Kick branches, kicking-team initial possession, a playerless successful-recovery tackle, failed-recovery possession change before return, and kick and return distance signs. Reject ordinary-Kickoff possession assumptions applied to Onside Kick, successful-recovery returns, and onside fumbles or safeties.
- Verify the numerical Yard Gain examples directly: run 8 and opponent return 20 gives minus 12 on Rush or Pass; interception 15 and return 20 gives minus 5; kneel is zero; good kick from the opponent's 37 gives 47 on Field Goal Play and null on kick and good-result Events; blocked kick recovered 7 yards behind the line records minus 7 on the kick Event and null on Field Goal Play. Supply awarded positions and actual kick-distance facts explicitly where needed, without assuming a fixed holder offset.
- Verify opening transitions, consecutive transitions, onside success and failure, return touchdowns followed by transition conversions, and defending-Team return touchdowns followed by transition conversions. Drive numbering begins only with a Drive Play, skips every transition, and remains consecutive. A conversion after an ordinary offensive touchdown stays in its Drive.
- Verify a transition at the end of a valid supplied sequence does not allocate an empty next Drive. Reject mismatched null Drive fields, required Drive grouping missing from a Drive Play, forbidden Drive assignment on a transition, group order gaps, and mixed Initial Game State possession within one Drive. Preserve globally consecutive Play IDs across all cases.
- Verify a defending-Team scorer can legitimately take the next conversion even though the preceding Play started with the opponent's possession. Reject a conversion by a Team that did not score the preceding touchdown. Do not use the old initial-possession shortcut to establish the scorer.
- Preserve existing tests for composite identity, Game and Player references, roster membership, Game State matching, Event order, final marker 999, duration, Clock status, and complete-batch relationships. Adapt obsolete fixtures rather than disabling these checks.
- Verify the stored-database audit exercises the applicable completed-record rules after round-trip reconstruction, so direct SQL storage does not silently bypass sequence or grouping validation. Keep row-level SQL enforcement focused on its representable constraints and avoid a second divergent football model.
- Run the project's required source, lint, type, documentation, and test checks. Rebuild and validate the local database after the schema migration. Query generated example rows before reporting persistent example verification; do not claim a seed-only rebuild inserted Plays, Events, or Game States.

## Out of Scope

- Penalties and their Event sequences.
- Random rolls, probabilities, ratings-to-outcome algorithms, Play generation, Formation generation, and Player selection algorithms.
- Full Play Sheet or Rulebook implementation, scheduling, a simulation UI, or a full Game lifecycle engine. The record contract uses explicit validated context where generation or adjudication facts are needed.
- A Drive entity or table, a transition entity or ninth Play Type, embedded Game States, new generic Event payloads, or source-style touchdown flags.
- Reproducing the Week 1 source sequences or frequency percentages as requirements.
- A separate muff Event, loose-ball travel distance, or additional fumble opportunities during setup Events.
- Ordinary Kickoff fumbles, safeties, and out-of-bounds branches.
- Third fumbles, continued advance after specified terminal recoveries, return safeties, kneel safeties, and touchbacks after return fumbles.
- Unrecovered Rush and applicable Pass fumbles except the confirmed original-fumble touchback branches.
- Unrecovered dead-inbounds blocked punts, fake Extra Points or Field Goals, Extra Point recovery and return branches, unblocked missed Field Goal returns, and Field Goal safety branches.
- Defensive Two Point Conversion returns, conversion safety or unrecovered-fumble branches, onside fumbles or safeties, and onside outcomes without recovery.
- Expanding the confirmed simplified model to every NFL outcome, changing database engines, or changing existing global identity and Clock conventions.

## Further Notes

The implementation source of truth is the final [Play Type design](../../docs/design/PLAY-TYPES.md), which provides an Event participant table and a Branch participant table for each of the eight Play Types. Branch-prefix expansions are part of that contract. Refer also to the [glossary](../../GLOSSARY.md), [conceptual model](../../docs/design/CONCEPTUAL-MODEL.md), [logical model](../../docs/design/LOGICAL-DATA-MODEL.md), and [ADR-0003: Transition Plays belong to no Drive](../../docs/adr/0003-transition-plays-outside-drives.md).

The logical model explicitly distinguishes confirmed target rules from its currently implemented TypeScript, SQL, and bound JSON snapshots. Implementation must reconcile those snapshots rather than treating their old required Drive fields or legacy catalogue as current decisions. The older resolved Play and Event specs remain historical records; this spec supersedes their conflicting assumptions without reopening their completed work.

The NFL statistical reference informs component yardage and successful Field Goal distance. Clash deliberately uses its confirmed simplifications where stated. In particular, Rush and Pass Play Yard Gain is net movement for the starting Team, rather than an NFL component statistic, and a good Field Goal uses the same field for kick distance.

The testing approach was explicitly approved during spec creation: extend existing complete-Game validation and real DuckDB and JSON round trips. No new domain interview is needed before implementation. This spec is ready for agent implementation and is not resolved by publication; resolve it only when its implementation and verification are complete under the local issue-tracker rules.

## Comments

Published from the confirmed Play Type design and conversation. No implementation changes were made as part of spec creation.

Implemented all nine approved tickets. Verification: `npm run check` passed 75 tests, including all 160 expanded branches at the existing validation and real in-memory DuckDB and JSON seams. The database rebuild loaded 32 Teams, 1,664 Players, and 272 Games from seeds; no generated rows were inserted into the persistent database. Database validation passed. Both Standards and Spec reviews were completed, findings fixed, and corrections re-reviewed with no remaining findings. Generation, probabilities, and Rulebook algorithms remain out of scope.
