# Carry injuries across a Season's Weeks

**Status:** resolved

Requested by the operator on 2026-12-09. Follows [ticket 13](../game-simulation/issues/13-in-game-injuries.md), which draws in-game injuries but does not store or carry them.

## Problem Statement

A Season is simulated as 272 independent Games. Ticket 13 draws each injury's type and length, but the length is discarded: every Player is healthy again in his next Game. Separately, `dim_players.injury_status` marks three Players injured for the whole Season, a fixed attribute unrelated to Games.

## Solution

Simulate a Season Week by Week, in one run, carrying injuries in memory. Store each injury as a row of a new table, `fact_injury_players`, whose rows travel in Game Files. A Player is unavailable for the Weeks his injury lasts. Every Player starts the Season healthy.

## Data model

### `fact_injury_players`

One row per `injury` Event of a simulated Game.

| Column | Rule |
| --- | --- |
| `league_id` | The Game's League. |
| `season_id` | The Game's Season. |
| `game_id` | The Game of the injury Event. |
| `play_id` | The Play of the injury Event. |
| `team_id` | The injured Player's Team; must equal his Team in `dim_players`. |
| `player_id` | The injured Player; the Event's Main Player or Related Player. |
| `injury_type` | One of the injury types in `src/injuries.ts`; equals the Event's Event Details. |
| `injury_week_start` | The Week of the Game. |
| `injury_week_end` | The last Week the Player misses. Not capped: may exceed 18. |
| `total_injury_weeks` | `injury_week_end - injury_week_start`, at least 0. 0 means he can play next Week. |

- **Key.** (`league_id`, `game_id`, `play_id`): a Play has at most one injury.
- **References.** (`league_id`, `game_id`, `season_id`) to `dim_games`; (`season_id`, `player_id`, `team_id`) to `dim_players`.
- **Redundancy.** `total_injury_weeks` and `team_id` are derivable; kept for legibility (ADR 0001).

### Weeks, not Games

The drawn length is Weeks out, not Games missed. A bye Week counts toward recovery. The draw is `round(uniform(0, 2) × meanGames)`, with the type's mean read as Weeks; the uniform(0, 2) factor keeps each type's mean and lets a short draw round to 0 Weeks (operator decision, 2026-12-09, replacing GameSim's uniform(0.25, 1.75), which never gave 0). Rename `gamesMissed` to Weeks out in code.

Example: hurt in Week 6 with 2 Weeks out, bye in Week 7. Row: start 6, end 8, total 2. He misses Week 8's Game and plays in Week 9.

### Availability

A Player is out in Week *w* when any of his rows in the League has `injury_week_start < w <= injury_week_end`. Overlapping rows are not merged; each stays the record of one injury Event.

### Season-start injury status removed

Drop `dim_players.injury_status`, its seed values in `data/players.json`, and `Player.injuryStatus`. Every Player starts the Season healthy, including the three now marked injured (Aaron Donald, Brian Branch, Kerby Joseph).

## Behavior

### Depth Chart and shortage fallback

- Each Game's Depth Chart leaves out every Player who is out that Week.
- A Player hurt during the Game leaves the Depth Chart for the rest of it (unchanged from ticket 13).
- **Fallback.** When a Team has no healthy Player to snap (C), play quarterback (QB), or kick (K or P), the injured Player closest to returning (earliest `injury_week_end`) fills that role. This applies within a Game and across Weeks, and replaces ticket 13's in-Game return rule with the same ordering. Ties break by Player ID.
- Play validation is unchanged: those roles still require Detailed Position C, QB, or K/P.
- A Player filling in while out can be hurt again; that adds a new row.
- No Player-playing-hurt rate factor (GameSim's 1.5×), per simplicity over accuracy.

The operator expects the fallback to be rare.

### Season runs

- `simulateSeason` runs Weeks 1 to 18 in order. Before each Week it computes availability from the injuries so far; after each Week it adds that Week's injuries.
- One run covers the whole Season and stores it at the end. Simulating one Week per run is out of scope.
- Determinism: the same seed gives the same Season. Each Game keeps its seed from `gameSeed`.
- `sim:season`, `sim:sweep`, and `sim:calibrate` use this loop.
- `sim:game` stays stateless: every Player healthy, in-game injuries still drawn and returned, no `injuries` rows written.

### Storage

- Each simulated Game File gains an `injuries` array: its `fact_injury_players` rows, in snake_case row form.
- The loader inserts them with the other Game tables; replacing a League replaces its injury rows.
- League DEFAULT loads its Game Files as they are, with no `injuries` array and no rows. DEFAULT is not re-simulated.

## Validation

`db:validate` checks:

1. Every row has its `injury` Event, with the same Player and `injury_type` equal to Event Details. The reverse is not required, so DEFAULT's Games, which have injury-free records, pass.
2. `injury_week_start` equals the Week of the row's Game.
3. `injury_week_end = injury_week_start + total_injury_weeks`, and `total_injury_weeks >= 0`.
4. `team_id` equals the Player's Team in `dim_players`.
5. A Player out in Week *w* appears in that Week's Events only in a snap, QB, or kick role (the fallback).

## Docs

- `GLOSSARY.md`: Injury, Depth Chart, and Player Attributes already updated in this session.
- `docs/design/LOGICAL-DATA-MODEL.md`: add `fact_injury_players`; remove `injury_status` from the Player table; replace "Tracking League-specific Player status across Weeks is deferred" with the availability rule.
- `sql/schema.sql`: add the table; drop `injury_status`.
- `docs/design/CONCEPTUAL-MODEL.md`: mention injuries carried across Weeks if it covers Player state.

## Calibration

Over seeds 1, 2, 3 (272-Game Seasons):

- **Gate.** Injuries per Game average 4, within 30%.
- **Reported, for the operator to accept:**
  - mean `total_injury_weeks` and the share of 0-Week injuries;
  - Player-Weeks lost per Team per Season;
  - fallback count: Games where an out Player filled a snap, QB, or kick role;
  - how each `sim:calibrate` gate moves against HEAD.

## Acceptance

- `fact_injury_players` exists in the schema and LDM; `injury_status` is gone.
- `sim:season` stores one row per injury Event; `db:rebuild` reproduces them from the Game Files.
- An injured Player misses exactly the Weeks his row says, except as a fallback.
- `db:validate` passes checks 1 to 5 on DEFAULT and on a simulated League.
- The calibration gate passes and the report is attached to this spec.
- `npm run check:fast` passes.

## Out of scope

- Simulating one Week per run, or resuming a partial Season.
- Re-simulating League DEFAULT.
- Roster moves, signings, or out-of-position fallbacks.
- Playing-hurt rate factor and re-injury length rules.
- Playoffs.

## Comments

**2026-12-09, calibration (ticket 04).** 272-Game Seasons with carried injuries, at `af37b7c`.

| Seed | Injuries | Per Game | Mean Weeks out | 0-Week share | End past Week 18 | Player-Weeks lost per Team | Games with an out Player in Events |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1108 | 4.07 | 3.14 | 0% | 195 | 93.6 | 36 (C 26, P 9, K 2, QB 1) |
| 2 | 1085 | 3.99 | 3.21 | 0% | 193 | 93.3 | 28 (C 22, P 6, K 2, QB 1) |
| 3 | 1008 | 3.71 | 3.16 | 0% | 182 | 85.5 | 33 (C 31, K 5, P 1) |

- **Gate met.** Injuries per Game average 3.92, within 30% of 4.
- **No 0-Week injuries.** The draw `round(uniform(0.25, 1.75) × mean)` is at least `round(0.25 × 2.14) = 1` for the shortest type (Head & face), so `total_injury_weeks` is never 0. The schema and model allow 0; the draw does not produce it.
- **Fallback.** About 1 Game in 9 has an out Player filling a role, nearly always a C (three Teams carry one). Counted from Events, so a lower bound: a C who snaps is not always named.
- **Player-Weeks lost.** About 90 per Team per Season, about 5 Players out per Team per Week.
- **`sim:calibrate` gates against `511bcb7`** (no carry), seed pairs 2→1, 4→3, 6→5: failed gates 2, 2, 7 became 16, 13, 14. Team gates barely move (the small-count FG 0-19 and overtime metrics, as before). The Player gates fall: the average within-gate rate goes from 77% to 54%. The biggest drops are QB passYards and passCompletions (−46), RB rushAttempts (−43), QB passAttempts (−36), and RB rushYards (−35). Expected: the gate compares two seeds Player by Player, and carried injuries make who plays differ between seeds (for example, Tyler Huntley 509 passing yards to 0).
- `sim:sweep --seeds 10`: 2720 Games, 0 failures.

Pending: the operator accepts or rejects the reported metrics.

**2026-12-09, operator.** Calibration accepted. The operator asks that the draw also produce 0-Week injuries.

**2026-12-09, 0-Week injuries.** Draw changed to `round(uniform(0, 2) × mean)`. Seeds 1 to 3: 3.97, 3.97, 3.93 injuries per Game; mean Weeks out 3.19, 3.15, 3.17; 0-Week share 7.7%, 8.4%, 8.9%; about 89 Player-Weeks lost per Team; 45, 35, 30 Games with an out Player in Events. `sim:sweep --seeds 10`: 2720 Games, 0 failures.
