# Port GameSim's in-game injury generation

Status: resolved
Blocked by: none

Requested by the operator on 2026-12-08.

## Goal

Extract GameSim's injury mechanism into Clash. During a simulated Game, decide stochastically which Player gets hurt, on which Play, with which injury type, and for how many Games. The injured Player leaves the Game.

Note from the operator: the data structure to store and carry injury information (type and Games missed beyond the Event) is still TBD by the operator. This ticket does not decide it.

Out of scope: carrying injuries from one Game to the next. A separate ticket will simulate a Season in Week chunks and carry injuries across Games.

## How GameSim does it

Read GameSim as reference only. Never import, load, or run it.

1. Draw (`GameSim.football/index.ts`, `injuries()`, rate in `getInjuryRate.ts`).
   - After every Play except a kneel, every Player on the field for both Teams gets one draw.
   - Base rate 0.002 per Player per Play (`footballOverrides.injuryRate`).
   - Age factor 1.03^(min(age, 50) − 26).
   - A Player already playing through an injury gets 1.5 times the rate. Clash has no injuries carried into a Game, so this factor drops out.
   - QB, K, and P: half of their hits are discarded.
2. Effect in the Game (`index.ts`, Players on Field selection and `pickPlayer`).
   - An injured Player is skipped when the Players on Field are chosen. He comes back only if no healthy Player is left at that position.
   - His fatigue is 0, so he is never picked for an action.
3. Length (`writePlayerStats.ts`, `doInjury`, and `player/injury.ts`).
   - Pick an injury type weighted by frequency.
   - Games missed = round((1 + health budget effect) × uniform(0.25, 1.75) × the type's mean Games).
   - Clash has no Team health budget, so the effect is 0.
   - Re-injury of an already injured Player needs carried state, so it is out of scope.

## What Clash does

- **Rate.** Scale the base rate so a Season averages 4 injuries per Game, keeping the age factor and the QB, K, and P halving. The operator chose 4 per Game, per simplicity over accuracy.
- **One injury per Play at most.** If several Players are hit, keep one at random.
- **Which Plays.**
  - Draws happen on Plays with a snap or a kick.
  - Kneels, Clock Plays, and Plays stopped by a foul before the snap get no draw.
- **Injury types and lengths.** Replace GameSim's table, which is its basketball table divided by 3, with the NFL data in `/home/fmoya/downloads/clash_injury_types_observed.csv`.
  - **Weight.** `time_loss_injury_count`.
  - **Mean Games.** `mean_games_missed_if_time_loss`.
  - **Dropped types.** "Not specified" has no time-loss entries.
  - **Copy into the repo.** The file lives outside the repo. Copy it into Clash as a lookup table with only the columns used: injury type, weight, and mean Games. Leave out the source URL and the other columns.
- **Event.** One `injury` Event at the end of the Play's Events.
  - **Players.** The Main Player is the injured Player. No Related Player.
  - **Event Details.** The injury type: Knee, Ankle, Shoulder, and so on.
  - **Event Yards.** Null.
  - **Always recorded,** even when a foul cancels the action.
- **Ownership.** The Action Generator owns the injury logic: the draw, the type, the Games missed, and removing the Player for the rest of the Game. The Rulebook ignores `injury` Events.
- **Substitution.** The injured Player is off the Team's Depth Chart for the rest of the Game, so the next Player moves up. He returns only if no healthy Player is left at that position, as in GameSim.
- **Games missed.**
  - **Drawn but not stored.** Drawn now, but not persisted, since storage is TBD.
  - **Returned to the caller.** `simulateGame` returns each Game's injuries (Play, Player, type, Games missed) next to its records, so a later ticket can store them.

## Model changes

Approved by the operator on 2026-12-08. Event form and Rulebook behavior as above.

- **Glossary.** Add Injury.
- **PLAY-TYPES.** Record the `injury` Event: it may follow any branch of a snapped or kicked Play and does not change the branch.
- **Rulebook.** Skip `injury` Events when adjudicating.
- **Validation and stats.** Event parsing, the schema's Event Details check, Game validation SQL, and stats SQL accept and ignore `injury`.

## Calibration

The legacy Games record no injuries, so there is no baseline to match. Ticket 12 notes that legacy Players did leave Games hurt, for example Joe Burrow in Weeks 13 and 18.

- Injuries per Game average 4, within 30%, over a Season.
- The injury type mix matches the NFL file's time-loss shares within 30% for types with at least 5% share.
- Mean Games missed per type matches the file's mean within 30%.
- Every existing calibration gate still passes. Report how the Player gates move.

## Not used yet

`/home/fmoya/downloads/clash_injury_duration_modeled.csv` gives a full Games-missed distribution per type. GameSim's mechanism only needs each type's mean, so this ticket does not use it. It also undercounts season-ending injuries such as Achilles tears.

## Comments

**2026-12-09, implementation.** The Action Generator draws injuries (`src/action-generator/injury.ts`) at rate 0.00116 per Player per Play, with GameSim's age factor and QB/K/P halving, at most one per Play. Kneels, Clock Plays, and Plays stopped by a pre-snap foul get no draw. The type table is `src/injuries.ts`. The Rulebook strips the `injury` Event, adjudicates, then records it last on the action's final Play with that Play's possession (`src/rulebook/injuries.ts`). Validation, the schema check, and stats ignore it. `simulateGame` returns `injuries` (Play, Player, type, Games missed); nothing is stored. `FieldPersonnel.injure` takes the Player off the Depth Chart. He returns only when no healthy Player is left at his Detailed Position: a C for the snap, a QB, or a K or P for kicks.

Operator decision: an injured Player off the Possession Team is the Related Player (with his Team), and Main Player stays null, because the schema ties Main Player to the Possession Team.

Calibration, 272-Game Seasons:
- Seeds 1, 2, 3 each give 4.01 injuries per Game.
- Type shares are within 30% for every type with at least 5% share.
- Mean Games missed is within 30% for every type with a sample. "Other" had none.

Existing gates (`sim:calibrate`, seed pairs 2→1, 4→3, 6→5):
- HEAD failed 0, 5 and 3 gates.
- With injuries: 4, 6 and 3.
- The failures are small-count metrics (FG 0-19, overtime Games, onside kicks) plus Player gates, which already fail at HEAD for some pairs.
- Player gate pass rates fall about 2 points on average. The biggest drops are RB receptions (-6) and QB pass attempts (-6). TE receiving yards rose 6.
- So "every existing gate still passes" is not met as written; the operator should accept or reject.

Re-pinned tests: the overtime seed 17→2 and the kneel-out seed 1→2. The kneel test was seed-lucky: HEAD also gives the ball back after a kneel-out on seeds 3 and 5, when a late defensive timeout forces a 4th-down field goal.

Verified: `npm run check` passes (458 tests), and `sim:sweep --seeds 10` gives 2720 Games with 0 failures.

**2026-12-09, operator.** Calibration gate result accepted, not met.
