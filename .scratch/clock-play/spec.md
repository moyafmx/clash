# Standalone Clock Plays

Status: resolved

## Problem Statement

The Rulebook appends regulation boundaries and two-minute warnings to the preceding Play. This leaves no independent Play for a Team Timeout or for a Period that ends when a Team lets a running Clock expire between snaps. It also obscures which Play owns elapsed time and which Game State belongs to the Clock transition. The legacy translator currently folds timing into football Plays and skips standalone Clock records.

## Solution

Add **Clock** as a Play Type. Each **Clock Play** records one Clock transition and its ordered Events. Give it a normal Play identity and an Initial Game State. Move Clock Events out of football and Penalty Plays, and make Timeout the only Clock action eligible for selection by the Play Sheet. Update the translator to write the new format. Defer the bulk migration until the Rulebook is finished, especially overtime adjudication.

## User Stories

1. As a Game reader, I want Clock Events in their own Play, so that I can see when each transition occurred.
2. As a simulation caller, I want to let a running Clock expire between snaps, so that a Period can end without another football action.
3. As a Game reader, I want a runoff Clock Play to own the elapsed time, so that the preceding Play keeps its actual ending Clock.
4. As a Game reader, I want an instantaneous Clock Play when a football action consumes the remaining time, so that the records account for that time once.
5. As a simulation caller, I want a required untimed Conversion before Period closure, so that the Conversion stays in the touchdown's Period.
6. As a Game reader, I want a Q1 or Q3 ending to preserve the ongoing offensive series, so that I can follow the Drive across the quarter boundary.
7. As a Game reader, I want End of Half and Halftime in one Clock Play, so that I can distinguish the end of Q2 from preparation for Q3.
8. As a simulation caller, I want Halftime to reset both Teams' timeouts and prepare the second-half Kickoff, so that the existing opening-receiver rule still applies.
9. As a Game reader, I want tied regulation to record End of Regulation alone, so that it is distinguishable from Game completion.
10. As a Game reader, I want an untied regulation ending to record End of Regulation and End of Game together, so that the final transition is explicit.
11. As a simulation caller supplying an overtime outcome, I want to record End of Overtime with End of Game when applicable, so that I can record closure without implementing overtime adjudication here.
12. As a Game reader, I want a decisive overtime outcome to retain any stopped Clock time, so that the final Game State matches the recorded ending.
13. As a simulation caller, I want a warning reached between Plays to stop the Clock at 2:00, so that a new action cannot bypass it.
14. As a Game reader, I want a warning reached during a live Play to occur immediately after that action, so that the action keeps its full Duration.
15. As a simulation caller, I want automatic milestones resolved when already reached, so that Timeout selection cannot preempt them.
16. As a Play Sheet caller, I want Timeout to be the only selectable Clock action, so that automatic milestones remain under Rulebook control.
17. As a simulation caller, I want either Team to be able to call Timeout, so that a defending Team can stop the Clock.
18. As a Game reader, I want a Timeout Event to identify the Team charged while retaining actual possession, so that I can see who called it without implying a turnover.
19. As a simulation caller, I want Timeout to work with a running or stopped Clock when eligible, so that a stopped-Clock call can charge a timeout with zero Duration.
20. As a Game reader, I want to see that a Timeout leaves Down and field position intact, so that the next action resumes from the same situation.
21. As a records consumer, I want Clock Plays to use regular Play ordering and appropriate Drive membership, so that the Game and Drive timelines remain navigable.
22. As a statistics consumer, I want Clock Plays to carry no Player references or yardage, so that they create no football production.
23. As a translator operator, I want legacy markers converted into standalone Clock Plays, so that future translations use the new record format.
24. As a translator operator, I want logged timing inferences and source contradictions, so that I can verify where translated timing comes from.
25. As a maintainer, I want focused verification ahead of migration, so that this feature can land while the overtime Rulebook is still being finished.

## Implementation Decisions

- Use the existing persistent Play, Event, and Game State records. Extend their value and sequence rules for Clock. Add no persistent tables, columns, views, or macros. The protected properties are Play identity and ordering, ordered Event ownership and markers, paired Drive grouping, Player and yardage nullability, Timeout attribution, and cross-record Clock and Game State continuity.
- A Clock Play and all its Events retain actual possession and have null Player references and yardage. Only a Timeout Event has Event Details, using `possessionTeam` or `opponent` relative to the Event's Possession Team. Record each Clock Event with the usual first and last Event markers.
- Use one Clock Play per transition. Q1 and Q3 record End of Quarter. Q2 records End of Half followed by Halftime. Q4 records End of Regulation followed by End of Game if regulation decides the result. Overtime closure records End of Overtime followed by End of Game when the supplied outcome completes the Game.
- Give each Clock Play its own Initial Game State and normal Play order. Assign it to the current Drive when the same offensive series continues across the transition. Halftime, breakpoints with a score awaiting a free kick, and Game completion use paired null Drive fields.
- A Period-ending runoff starts with the remaining time on the running Clock and consumes it to zero. If the preceding action consumed the remaining time, the closure starts at zero with zero Duration. Record the ending Clock in the closing Period and put any new Period's reset Clock in the resulting Game State. Carry the situation across Q1 and Q3. At Halftime reset timeouts and set up the Q3 Kickoff for the Team that received the opening Kickoff to kick. Keep a required untimed Conversion in the closing Period before closure.
- In Q2 and Q4, record the two-minute warning once per half. If a live action reaches or crosses 2:00, keep its Duration and place a zero-Duration warning at its ending time. If a running Clock reaches 2:00 between Plays, the Clock Play owns the elapsed time to 2:00. Stop the Clock without charging either Team. A live action beginning before the warning and consuming the remainder of the Period is outside the valid branches.
- Use the existing public Rulebook surface for adjudication and explicit Clock transitions. Resolve automatic milestones already reached before selection of the next action. A Timeout before a milestone can stop the Clock short of it. Either Team with a timeout available can explicitly call Timeout between live actions while the Game is active and time remains. Charge only that Team, preserve possession, field position and Down, and account for elapsed running time up to the call. A stopped-Clock Timeout has zero Duration.
- Support recording supplied overtime closure, including the stopped positive Clock of a decisive outcome and expiry at zero. The caller supplies the outcome until overtime adjudication is implemented.
- Write Clock Events exclusively in standalone Clock Plays in the new format. Supersede the old attached-boundary format. Update the legacy translator for the new record model. Use explicit calling Team and valid warning markers. Use distinct reliable timing evidence to allocate runoff. Where the live-versus-dead split is ambiguous, preserve the existing elapsed-time allocation, record closure at zero, and log the ambiguity.
- Legacy Timeout timestamps repeat the preceding snap. Where surrounding evidence supports it, use the next reliable same-Period Clock observation, retain elapsed time on the preceding action, and emit a zero-Duration Timeout at the inferred action end. Log the inference. Apply documented, evidence-backed source corrections and fail Game validation for unresolved contradictions. Leave the seven legacy overtime warnings pending the overtime rules.
- Update the affected domain documents and the independent schema contract to reflect the approved value and validation changes.

## Testing Decisions

- Exercise the public Rulebook service, following the existing regulation-boundary and whole-Game tests. Assert the emitted Plays, Event order and attribution, Initial and resulting Game States, transitions, and next-action eligibility. Cover expiry during a Play and between Plays, Q1/Q3 Drive continuity, Halftime, tied and untied regulation, a required Conversion, and both forms of the warning.
- Cover explicit Timeout by each Team, a call with the Clock stopped, elapsed running time before a call, rejection when unavailable, and automatic boundary priority. Verify supplied overtime closure with zero and positive remaining time.
- Use completed records through the shared Game record validator and current database contract checks. Verify record ownership, ordering, Clock continuity, Drive assignments, new-format constraints, and statistics neutrality. Use the shared closing-sequence fixture builder for completed examples.
- Exercise the existing translator entry point with targeted legacy cases. Verify generated records and translation log outcomes for reliable timing, ambiguous runoff, inferred Timeout timing, and unresolved source contradictions. Run the emitted examples through the same record validation used by the translator. Keep bulk regeneration and persistent database changes deferred.

## Out of Scope

- Overtime adjudication, including when overtime ends and how overtime warnings apply.
- Automated Timeout strategy and arbitration of simultaneous Team choices.
- Compatibility support for the old attached-boundary record format.
- Regenerating or migrating the full corpus of 272 legacy Games and rebuilding the local database.

## Further Notes

Bulk migration remains a follow-up after the Rulebook is finished, especially its overtime rules. The legacy source remains the input to the updated translator.

## Comments

- 2026-12-05. Implemented standalone Clock records, Rulebook transitions, and legacy translator output. Verified with the repository check pipeline, focused Clock regressions, six selected legacy Games translated and validated in memory, and a regulation Game round trip in in-memory DuckDB. The corpus migration and local database rebuild remain deferred.
