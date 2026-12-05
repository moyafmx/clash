# Rulebook

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.9         | Draft  | 2026/12/05   |

## Service contract

The [Rulebook](../../GLOSSARY.md) receives the pre-Play Game State values, all ordered Events from one completed on-field action, the elapsed Game Clock seconds for that action, the starting Play Type selected by the Play Sheet, and the last used Play ID. It interprets the Events in order and can judge or qualify their outcomes. It deterministically returns the Play records, the resulting Game State, and the set of allowed Play Types for the next Play. It adds no Events. The Game State values it receives and returns carry neither a Play ID nor a Game State sequence. The caller uses the returned Play ID to associate the pre-Play Game State with its Play record. The recording code assigns the Game State sequence. For the opening Kickoff, the caller supplies last used Play ID 0, the Rulebook assigns Play ID 1, and the recording code assigns sequence 1 to the pre-Kickoff Game State. The next ordinary Play and its Initial Game State use 2.

One on-field action can produce multiple Play records. An Interception followed by a lost Fumble during the return produces linked Play records and one resulting Game State after the whole action. The caller must supply the last used Play ID explicitly, using 0 for the opener. The Rulebook assigns consecutive Play IDs and returns the mapping from input Events to the Play records it produces. Input Events arrive in action order without preassigned Play IDs. The records follow the existing [continuation boundaries](../adr/0004-penalty-and-turnover-record-boundaries.md).

The Rulebook determines field position, Down, score, effective changes of possession from recorded possession-change Events, the end-of-Play Clock and its status, and whether the Period has ended. The simulation handles elapsed time between Plays and establishes the next Play's Initial Game State.

The opening set contains only Kickoff. The [Play Sheet](../../GLOSSARY.md) selects from the allowed Play Types during the Game. A completed Game has an empty set.

## First implementation

The first case is an opening Kickoff that ends in a touchback. Use the existing Kickoff touchback fixture for the input and expected Play record. Test both awards and round-trip both Event sequences through DuckDB.

| Ordered Events | `kickFirstTouch.eventDetails` | Result |
| --- | --- | --- |
| `kickoff → kickFirstTouch → touchback` | `landingZone` | Receiving Team's 20 |
| `kickoff → kickFirstTouch → touchback` | Null | Receiving Team's 35 |
| `kickoff → kickFirstTouch → kickoffReturn → tackleInbounds` | `landingZone` | A Kickoff fielded at the 8 with a 20-yard return ends at the 28. The first implementation accepts this sequence in stored validation and leaves return adjudication for a later case. |

Use the [2026 NFL Rulebook (NFLRB)](https://operations.nfl.com/rules-officiating/2026-nfl-rulebook) as the authority for football adjudication. Rules 6-1-5 and 11-6-3 award the receiving Team its own 35-yard line when a normal opening Kickoff reaches the end zone without first touching the ground or a Player in the landing zone and is downed there. A kick that first touches in the landing zone and then results in a touchback is awarded at the 20. Rule 6-1-5 also awards the 20 for a touchback on a Kickoff from midfield. The existing Event pair does not distinguish landing-zone contact.

Add a `kickFirstTouch` Event to every Kickoff Event branch so the Rulebook can distinguish the cases from the action history. Use Game State and Events to represent adjudication facts. Place it immediately after `kickoff`. Set `eventDetails` to `landingZone` when the kick first touches the ground or a Player in the landing zone, and to null otherwise, including when it goes out untouched. This detail changes the next starting spot only on a touchback. A standard Kickoff touchback awards the receiving Team its own 20 with `landingZone` and its own 35 with null. Existing fair catch and return outcomes keep their current rules. The Event has null Player references and Event Yards, retains the receiving Team as Possession Team, is recorded, and is neither Play Start nor Play End.

For the direct-to-end-zone opener, the receiving Team starts first and ten at its own 35, with 65 Yards To Goal and the Clock still stopped at 15:00 in Q1. Rule 4-3-1 governs Clock start. Rules 7-3 and 11-6-3 govern the new series. Rush, Pass, Punt, and Field Goal are allowed scrimmage actions. Rules 8-1-2, 9-1-1, and 11-4 govern the pass and kick options.

## Appendix: Revision History

| Version | Date       | Summary of Changes                |
| ------- | ---------- | --------------------------------- |
| 0.9     | 2026/12/05 | Show both opening touchback cases and a return. |
| 0.8     | 2026/12/05 | Define the remaining first-touch Event fields. |
| 0.7     | 2026/12/05 | Define the two first-touch details and the touchback awards. |
| 0.6     | 2026/12/05 | Confirm how the caller records the opening Game State. |
| 0.5     | 2026/12/05 | Keep Game State record numbering outside the service. |
| 0.4     | 2026/12/05 | Require a first-touch Event in every Kickoff branch. |
| 0.3     | 2026/12/05 | Require an explicit opening Play ID input and cite NFLRB adjudication. |
| 0.2     | 2026/12/05 | Define the first case and record numbering. |
| 0.1     | 2026/12/05 | Record the agreed service contract. |
