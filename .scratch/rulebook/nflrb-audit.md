# NFLRB audit of the saved Games

Updated 2026-12-05

`tmp/nflrb-audit.ts` replays every action in the 272 translated Games through the Rulebook. Each action starts from its stored Initial Game State, and the outcome is compared with the stored Play and next Game State. The NFL Rulebook is the authority. The saved data is not changed; every difference below is flagged for review.

Scope: actions replayed: 43096, of which 43090 agree fully (all regulation actions; six fewer actions after the corrections below removed Plays) (after Q9 and the translator fixes below). The Clock comparison covers only the status at the end of each Play, because time elapsed between Plays belongs to the simulation.

## The data disagrees with the NFLRB

The legacy Games most likely follow the NFLRB, so each group is being traced to the legacy source or the translator, one group at a time.

| Finding | Actions | Rule | Examples |
| --- | ---: | --- | --- |
| ~~Kickoff returns leave the Clock running~~ **Resolved, translation error** | 1778 | 4-4(a). The legacy Games stopped the Clock: every Kickoff had at most 10 seconds before the next snap. The translator marked the Clock stopped only for touchdowns and similar events, so every Kickoff came out running. Fixed in the translator, and the 1,949 saved Kickoffs were retranslated. | — |
| ~~Clock running after a runner goes out of bounds late in a half~~ **Resolved** | 310 | 4-3-2(a)(2), (3). The legacy data never records out of bounds; the translator assumed it whenever a Play had no tackle stat. (A) 128 Plays: the next snap came within 10 seconds, so the Clock had stopped. The translator now saves stopped. (B) 159 Plays: the Play started in the window and the Clock kept running, so the runner was down in bounds. The translator now records `tackleInbounds` and credits the defending Team's leading tackler in that Game, because Clash requires a named tackler (user decision: keep the representation model intact). (C) 23 Plays: an audit error, since the Play ended before the window began. The audit is fixed. | — |
| ~~Clock running after a change of possession~~ **Resolved, translation error** | 125 | 4-4(i), 3-2-3(d). In 121 turnovers on downs, the legacy Games stopped the Clock: every next snap came within 10 seconds. The translator now reads the legacy `turnoverOnDowns` row as a Clock stop. The other 4 Plays are double fumbles, which move to that group. | — |
| ~~Successful Field Goals that run more than five seconds~~ **Resolved in the translator** | 213 | 11-4-2(5). The legacy simulator itself ran these kicks for 6.0 seconds (one ran 7.9). The legacy Games are simulated, so the translator now caps a good Field Goal at 5 seconds. Usually the excess moves to the first following Play that takes time, with later Clock times unchanged. When the Field Goal ends a regulation Period (2 cases, Q2 0:06), the Play before it takes one more second, and the Field Goal starts at 0:05 and runs out the half. | — |
| Movement reaches the team's own goal line without a safety Event | 18 | 11-5-1: a runner downed in his own end zone is a safety. The stored score already counts the 2 points. | 142-TEN-vs-JAX-08-11 play 52<br>162-CAR-vs-BAL-09-07 play 28<br>170-IND-vs-NYG-39-10 play 121 |
| Free kick after a safety starts with a running Clock | 16 | 4-4 stops the Clock for the score; 4-3-1 starts it only when the kick is touched in the field of play. | 142-TEN-vs-JAX-08-11 play 53<br>162-CAR-vs-BAL-09-07 play 29<br>170-IND-vs-NYG-39-10 play 122 |
| The Down advances after a Team A foul during a down that stands | 6 | 14-1-2-Item 1: the number of the Down stays the same unless the ball reaches the line to gain. | 141-IND-vs-MIA-10-17 play 40<br>146-DET-vs-NE-41-20 play 69<br>176-TB-vs-CAR-24-19 play 134 |
| Double-fumble field position contradicts the recorded Event Yards | 4 | The award must follow the recorded movement (7-3, 7-2). | 146-DET-vs-NE-41-20 play 124<br>019-BUF-vs-DET-45-20 play 72<br>036-PIT-vs-CIN-18-13 play 139 |
| Offsetting with no recorded flags moves the ball | 3 | 14-1-2-Item 8 and 14-4-9-Item 2: offsetting fouls replay the Down or stay at the succeeding spot, with no yardage. | 045-GB-vs-ATL-10-20 play 131<br>067-MIA-vs-CIN-20-17 play 123<br>071-LAC-vs-DEN-13-41 play 102 |
| A Try is recorded after a final touchdown it cannot affect | 3 | 4-8-2(c): no Try when time expires in the fourth period and a successful Try would not change the outcome. | 213-KC-vs-NE-31-34 play 169<br>035-CLE-vs-CAR-28-31 play 166<br>064-SF-vs-DEN-13-35 play 159 |

## Questions about Clash conventions, not the NFLRB

- ~~**Enforcement after a Kickoff return (53 actions)**~~ **Resolved (user decision):** enforcement after a free kick belongs to no Drive, like post-turnover enforcement. The translator, record validation, ADR-0004, the glossary, Play Types, and the logical data model are updated.
- **Offsetting with no recorded flags (3 actions):** these Penalty Plays have no Drive in the saved Games, but the Rulebook treats them as a replayed Down inside the Drive. See also the field-position finding above.

## Not judged

- ~~Consistent label for out of bounds outside the late windows (1862 actions)~~ removed: the Rulebook now applies 4-3-2(a).
- Not verifiable: the Clock stopped after an in-bounds Play. Team timeouts and injuries aren't recorded: 2209 actions.
- Spot-foul enforcement in the cases the Rulebook supports now agrees, using the foul spot the translator placed on each flag (Q9).
- Not supported: a spot foul that cancels a return touchdown: 5 actions.
- Not supported: enforcement after the last Play of a Period, because no Play may start at 0:00: 4 actions.
- ~~Legacy punt-return fouls saved as `scrimmage` enforcement (47 actions)~~ **Resolved:** these are receiving-team fouls during the kick (NFLRB 9-5-1-Item 4), which the legacy Games enforced from the end of the kick. The new enforcement value `kickEndOrFoulSpot` records them; the user chose the name. The flag records the foul spot, which the translator places at the end of the kick because the legacy data has none. The Rulebook enforces from whichever spot is worse for the receivers.
- ~~Ambiguous: two flags fit the acceptance (27 actions)~~ **Resolved, audit error (26):** the saved Penalty Play names the accepted foul's fouler, which identifies one flag. The audit now passes that flag to the Rulebook as `acceptedFlagIndex`. **Known limit (1):** in Game 225, play 74, the same NYJ player has two flags (offside declined, roughing the passer accepted), so the stored records cannot say which foul was accepted. Outcomes do not link to flags. Both readings give the same result here.
- Not supported: the 4-8-2 untimed-down election: 3 actions.
- Not supported: tack-on enforcement after a failed fourth down: 1 action.
- Out of scope: overtime: 274 actions.

## Rulebook fixes found by this audit

- When Team A fouls during a down that stands and enforcement is a tack-on, the Down is now repeated unless the ball reaches the original line to gain (14-1-2-Item 1). A dead-ball foul after the down still counts the Down (14-4-9). There is a regression test for each.
- Spot fouls are enforced from the foul spot recorded on the flag (Q9). That covers a cancelled action, a standing action, and a return cancelled after the foul.

Examples are `<Game file> play <id>`. Rerun `node tmp/nflrb-audit.ts` for the full lists in `tmp/nflrb-audit.txt`.

## ~~Deferred Rulebook gap~~ Resolved (user decision, 2026-12-05)

4-3-2(a): the Rulebook now returns "running" after a runner goes out of bounds, except after a change of possession, after the first half's two-minute warning, and in the last five minutes of the second half. The audit's "consistent" label is removed, and all 1,862 Plays it hid now agree.

- ~~Safeties missing (16 goal-line actions + 16 Kickoffs after them)~~ **Resolved, translation error:** the legacy Games mark 16 safeties (14 sacks, 2 runs) with `"safety": true`, which the translator ignored. It now records `tackleInbounds → safety` and stops the Clock (NFLRB 11-5-1). The 2 runs ended in a guessed `playerOutbounds`; as with late out-of-bounds Plays, the defending Team's leading tackler is credited. The Kickoffs after them now start with a stopped Clock.
- ~~2 lost fumbles ending on the recovering Team's goal line (Games 029 play 94, 171 play 121)~~ **Resolved, legacy error:** the legacy simulator carried the recovery back to the goal line (returns of −1 and −3) and called it a touchback, which 11-6-1 forbids because the recoverer supplied the impetus. They are the only legacy fumble touchbacks. User decision: record them as recoveries in the end zone, `fumble → fumbleLost → possessionChange → touchback` with no return, which keeps the legacy result. The return yards are a recorded fidelity loss.

## Remaining buckets: resolved by data edits (user delegated, 2026-12-05)

The user delegated these fixes: edit the legacy Games, including neighbouring Plays, so they conform to Clash and the
NFLRB; never change the Clash model. Case-specific edits live in `scripts/legacy-translation/legacy-corrections.ts`,
which runs before translation and tallies each edit as a `legacy correction` fidelity loss.

- Down after an offensive foul on third down (6): the next Play's down is 3, not 4 (14-1: the down is repeated).
- Final Try that cannot change the result (3): removed (4-8-2(c)). The final scores drop by the Try's points.
- Offsetting fouls with no recorded fouls during a punt return (3): the fouls are removed and the return is 0 yards, so
  the receivers start where the legacy Game put them.
- Return touchdown cancelled by a spot foul (5): the cancelled return ends 1 yard short with a tackle or out of bounds,
  because Clash cancels only those endings. The enforcement is unchanged.
- Accepted foul on the last Play of the first or third Period (5; untimed down or enforcement at 0:00): the Play moves to
  the start of the next Period; the previous Play runs out the clock and the displaced Play starts one second later.
- Accepted foul on the last Play of the half (2): declined, as it is moot without an extension.
- Tack-on after a failed fourth down, Game 003 (1): the defensive foul before the completion is enforced from the
  previous spot (first down); the next pass gains 4 more yards so the spot after it is unchanged.
- Double fumbles (4): translator rule. Clash records no return after a lost second fumble, so the legacy return is moved
  onto the first recovery's advance, and the Clock stops on the change of possession.
- Game 090 kickoff from the 50 (1): moved to the 35 (6-1-1); the kick lands at the same spot.
- Game 225 two flags on one player (1): the declined offside is removed.

## Step 2: the spot-foul backfill (decided 2026-12-05, under the user's delegation of legacy-data fixes)

Kept. The legacy Games record no foul spot. Spec Q9 requires one on the flag for `spotFoul` (262 acceptances) and
`kickEndOrFoulSpot` (50).
- `spotFoul`: the translator places the foul the official penalty distance from the legacy next spot. All 262 got a
  usable spot; none fell back to the enforcement base.
- `kickEndOrFoulSpot`: placed at the end of the kick.
- Plausibility, for punts (214): 182 foul spots lie between the catch and the end of the return. The other 32 lie a few
  yards beyond the end of the return, which fits a block ahead of the runner.
- Reverting would mean either dropping Q9 (a Clash model change, not allowed) or re-enforcing these fouls from another
  spot, which would move the ball and break every later Play in those Drives.

## Step 3: supported Event Branches vs Rulebook coverage (2026-12-05)

- All 76 base branches documented in PLAY-TYPES.md are adjudicated, each by a Rulebook test.
- Foul combinations Clash can record but the Rulebook refuses ("not supported yet"). None occurs in the 272 Games:
  1. Any foul on an extra point or a two-point conversion, declined or accepted (11-3-3). Clash accepts a declined foul
     on both and an accepted foul on an extra point. Clash itself rejects an accepted foul that cancels a two-point
     conversion run ("Invalid scrimmage ending"), which looks like a validator gap.
  2. Enforcement carried past a score: a foul during a touchdown Play enforced in a following Penalty Play (14-5).
     Clash accepts the records.
  3. A Kickoff replayed with the foul enforced from the foul spot (`spotFoul`). The `scrimmage` re-kick is supported.
- Not representable in Clash, so out of scope: untimed downs and enforcement at 0:00 (no Play may start at 0:00 except
  an extra point or two-point conversion), and overtime (deferred).

Step 3 gaps resolved (2026-12-05, user approved):
1. Fouls during an extra point or two-point conversion (11-3-3): declined fouls stand; an accepted foul that cancels the
   attempt replays it with both options offered; a foul with the score standing moves the Kickoff.
2. Enforcement after a score (14-2-3): a separate untimed `tackOn` Penalty Play moves the extra point and two-point
   spots after a touchdown, or the free kick after any other score. Game-level validation now allows it: no Drive before
   a free kick, the touchdown's Drive before a conversion, and the conversion still follows its touchdown.
3. A `spotFoul` re-kick is rejected: a replayed free kick is enforced from the previous spot (14-5-2-Item 1, Exc. 1).
Validator fix: a Penalty Play that cancels a two-point conversion is recognised by its outcome Event.
Also fixed: a declined foul's flag and decline after the same Event were anchored in reverse order.
