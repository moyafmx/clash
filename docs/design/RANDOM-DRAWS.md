# Random Draws

Every place the simulation draws a random outcome, with its probability or range and what it decides. Each draw names the function or constant that makes it, so references survive edits; values were recalibrated against NFL 2016–2025 league totals on 2026-12-10.

## How draws work

All randomness comes from one seeded `Random` per Game (`src/random.ts`), so the same seed and inputs reproduce the same Game. Its methods:

| Method | Draw |
|---|---|
| `next()` | Uniform in [0, 1). Most gates are `random.next() < p`. |
| `chance(p)` | True with probability `p`. |
| `int(min, max)` | Uniform integer, both ends inclusive. |
| `truncGauss(mean, sd, min, max)` | Normal draw, redrawn until it falls in [min, max]. |
| `choice(items, weight?)` | One item, uniformly or in proportion to the weights. |

Base rates, coefficients and tables are literals in the code. Many probabilities are formulas over Player composites and on-field Team ratings, so they vary by matchup. No caller setting changes them.

## Play calling (`src/play-sheet/`)

| Name | Probability / range | Use |
|---|---|---|
| `passChance()` in `play-type.ts` | 0.98 when desperate; else 0.6 or a ratings formula (pass weight 1.7) bounded to [0.48, 0.68]; divided by `(6 − yardsToGoal)^0.5` inside the 5 | Pass or run on a normal scrimmage down (`scrimmageRules()`). |
| `goForItChance()` in `play-type.ts` | By yards to go: 1→0.9, 2→0.7, 3→0.55, 4→0.4, 5→0.1, 7→0.01, 10→0.001; 0 inside own 40 | Within the opponent’s 31, use 0.52, 0.32 and 0.22 for 2–4 to go. From the 2 through 11 use 0.8 for 1 to go. On 4th down, whether the offense goes for it (`scrimmageRules()`, capped at 0.99). |
| Field goal or punt | `bound(min((makeChance − 0.2) / 0.5, (41 − yardsToGoal) / 6), 0, 1)` | Fourth-down field goal probability after declining to go for it. Otherwise punt when permitted. |
| Field goal cutoffs | Late half 0.45 (0.02 when tied or trailing from Q4), winning overtime 0.9, late Q4 0.5 | Minimum make probability for each automatic kick decision. |
| No room to kneel `scrimmageRules()` in `play-type.ts` | 0.9 | A team protecting a lead without room to kneel runs. |
| `onsideChance()` in `onside.ts` | 0.001 before Q4; in Q4: 1 under 120s, 0.9, 0.8 or `scoresDown / 20` by time and score; 0 in overtime and after a safety | Whether a kickoff is onside (`chooseNextPlay()` in `play-sheet.ts`). |
| `goForTwo()` in `conversion-chart.ts` | 0.7 when down 2; else 0.02, unless the `CHART` lookup decides from Q3 on | Two-point conversion or extra point. |
| `RANDOM_OFFENSE` / `RANDOM_DEFENSE` in `timeout.ts` | 0.01 / 0.003 | A random timeout after a Play (offense excluded after kneeling), before the late-half Clock rules. |
| Penalty tie `choosePenaltyOption()` in `penalty-choice.ts` | Uniform `choice` | Picks among accept/decline options that score equally. |

## Pass (`src/action-generator/pass.ts`)

| Name | Probability / range | Use |
|---|---|---|
| Dropback fumble `generatePass()` | `0.75 × fumbleChance` | Fumble before the throw, with at least 2 yards of room; loss `int(2, room)`. |
| `sackChance()` | `0.06 × passRushing / (0.5 × (QB avoidingSacks + passBlocking))` | Whether the QB is sacked; loss `int(−12, −1)`. |
| `scrambleChance()` | `0.02 + 0.70 × max(0, QB's RB rating − 30) / 100` | Whether the QB scrambles, which becomes a run. |
| Target rating `generatePass()` | 0.2 | Picks the target by `catching`, else by `gettingOpen`. Outside two-point conversions, multiply RB weights by `0.75 × ((0.8 × gettingOpen + 0.2 × catching) / 0.41)^p` (p = 1.5 at the opponent’s 20 or closer, 0.5 elsewhere) and TE weights by `0.60 × (gettingOpen / 0.556)^1.8` after applying the 1.5 power. On ordinary passes, split 80% of the combined WR weight equally among eligible WRs and allocate the remaining 20% proportionally to their original weights. |
| Back factor `generatePass()` | 0.75 | For a target lined up at RB, scales the yardage spread by `gettingOpen`. |
| Deep-ball bonus `generatePass()` | `QB passingDeep × 0.05` | Adds `int(0, 109)` yards. |
| Receiver speed bonus `generatePass()` | `target speed × 0.025` | Adds `int(0, 109)` yards. |
| `completionChance()` | `bound(0.22 + 0.4 × factor^1.25 + adjustment, 0, 0.95)`, factor from QB, target, defender and line ratings | Outside conversions, adjust by +0.196 for RB, −0.038 for WR and +0.067 for TE. Scale the probability by 0.957 and reserve the top 4.3% of the draw for unnamed incompletions. Interceptions take precedence. Conversions use zero adjustment and the full draw. |
| `interceptionChance()` | `(0.0035 × team coverage + 0.019 × defender coverage) / (0.5 × (QB vision + accuracy)) × passRushing / passBlocking` | Whether the pass is intercepted; beats a completion. |
| WR completion, 10–19 yards | One roll. First 14% with at least 35 yards to goal, next 17% regardless of room | First band draws `int(30, 46)` capped at the goal line. Second band draws `int(6, 9)`. |
| WR completion, 60+ yards | 35% | Replace the gain with `int(40, 59)`. |
| Interception-return breakaway `interception()` | 0.075 | Adds `int(0, 109)` yards to the return. |
| `COMPLETION_CLOCK_RUNNING` | 0.75 | Share of completions that keep the Clock running. |

On completed passes to RBs from at least 40 yards out, subtract 45% of the combined deep-ball and speed bonuses, rounded to the nearest yard, before capping the gain at the goal line. Two-point conversions keep the full bonuses.

WR and TE completed yardage adjustments apply only outside the red zone and exclude two-point conversions. A TE gain of at least 12 yards that earns a first down without scoring loses up to three yards, stopping at the line to gain. This adjustment uses no random draw.

## Run, fumble and tackle

| Name | Probability / range | Use |
|---|---|---|
| Runner pool `rush.ts` | RB or QB by yards to goal (1 → 90%, 2–5 → 35%, 6–10 → 40%, 11–20 → 32%, 21+ → 17%), then RB or WR with probability `0.083 + 1.6 × (best WR rushing − 0.34)` bounded to 3.5–18%, otherwise RB only | On ordinary designed runs, use the highest rushing rating in the WR lineup for eligibility. If a WR wins the mixed pool draw, give the carry to the WR with the highest rushing × fatigue, keeping the original pick on ties. |
| RB carry selection `rush.ts` | `rushing⁴ × fatigue` among RBs lined up at RB | On designed runs at the opponent’s 10 or closer, only the highest-rated RBs on the field share the combined RB weight, with ties weighted by fatigue. Elsewhere use the fourth power. QB and WR odds stay unchanged. Excludes two-point conversions. |
| Long run breakaway `rush.ts` | First 1% of the breakaway roll | Adds `int(0, 109)` yards. |
| Medium WR breakaway `rush.ts` | Next 35% of the same roll on gains of at least 5 yards with at least 16 yards to goal, excluding conversions | Replace the gain with `int(12, 26)`, capped at the goal line. |
| Medium RB breakaway `rush.ts` | Next 14% of the same roll on 6–9 yard draws with at least 16 yards to goal, excluding conversions | Replace the gain with the minimum of two `int(16, 39)` draws and one `int(16, 48)` draw, capped at the goal line. |
| `RUN_CLOCK_RUNNING` in `rush.ts` | 0.85 | Share of runs that keep the Clock running (`generateRush()`). |
| `fumbleChance()` in `fumble.ts` | `0.0125 × (1.5 − ballSecurity) × (tackling / 0.56)²`; 0 on two-point conversions | Scale by 0.64 on RB runs and 0.85 on WR runs and catches. |
| Fumble lost `fumble()` in `fumble.ts` | 0.60 on RB runs, 0.565 on WR runs and catches, otherwise 0.5 on scrimmage plays | Whether the defense recovers. |
| Fumble-return breakaway `fumble()` in `fumble.ts` | 0.01 if lost, 0.0001 if the offense recovers | Adds `int(0, 109)` yards. |
| Recovery out of bounds `fumble()` in `fumble.ts` | 0.05 | Whether the offense's own recovery stops the Clock. |
| `tacklerPositions()` in `tackle.ts` | Cutoffs 0.2–0.95 by yards past the line | Which positions (DL, LB, S, CB) can make the tackle. |
| Credited tackle `endCarry()` in `tackle.ts` | 0.9 | When the Clock stops, 10% of carries go out of bounds unforced. |
| Assisted tackle `endCarry()` in `tackle.ts` | 0.25 | Draws a second tackler for a `tackleAssist`. |
| Safety credit `safety()` in `tackle.ts` | 0.5 | Credits a pass rusher or a run stopper. |
| Two-point play `generateTwoPointConversion()` in `conversion.ts` | 0.76 | Call a pass, otherwise run. On passes, multiply RB target weight by 0.55 and add 0.025 to completion probability before bounding it. On designed runs, include the QB alongside RBs 85% of the time. WRs are excluded from the runner pool. |

## Kicks

| Name | Probability / range | Use |
|---|---|---|
| `makeChance()` and `MAKE_RATES` | Effective yards equal `yardsToGoal + 18 − 20 × (power − 0.71)`. Adjust table probability by `(accuracy − 0.58) / 3`, floored at zero total and with a positive boost capped at half the smaller of make and miss probability. | Field goals, extra points and play selection. |
| Kickoff touchback `generateKickoff()` in `kickoff.ts` | 0.8 when landing 1–9 yards deep; certain at 10+ | Whether a kickoff into the end zone is a touchback. |
| Kickoff-return breakaway `generateKickoff()` in `kickoff.ts` | `speed³ × 0.025` | Adds `int(0, 109)` yards. |
| Kickoff return fumble | RB 0.009, WR 0.012, otherwise zero | Only on non-scoring returns. Kicking team recovers 48%. |
| Punt return fumble | Base rate × (1.7 − ball security), multiplied by 1.75 for WRs | Only on non-scoring returns. Kicking team recovers 35% for WRs and 15/38 otherwise. |
| Onside recovery `generateOnsideKick()` in `kickoff.ts` | 0.1 | Whether the kicking Team recovers. |
| Onside-return touchdown `generateOnsideKick()` in `kickoff.ts` | 0.003 | Whether the recovered onside kick goes all the way. |
| Punt outcome `generatePunt()` in `punt.ts` | Weighted `choice` over the field-position band's 2023–25 counts: returns ×1.2, touchbacks ×(1 − accuracy), downed ×(1 + accuracy), with accuracy `puntingAccuracy − 0.55` | Touchback, fair catch, downed, out of bounds or return. |
| Punt-return outcome `generateReturn()` in `punt.ts` | Weighted `choice` over 2023–25 return counts; touchdown weight ×max(0, 1 + advantage), with advantage `rushing − coverage tackling − 0.3` | Touchdown, loss, no gain or gain. |

## Injuries (`src/action-generator/injury.ts`)

| Name | Probability / range | Use |
|---|---|---|
| `INJURY_RATE` × `AGE_FACTOR` in `drawInjury()` | `0.00116 × 1.03^(min(age, 50) − 26)` per Player on the field | Whether each Player is hurt on a Play with a snap or a kick. |
| `HALF_RATE_POSITIONS` in `drawInjury()` | 0.5 | Discards half the hits on QB, K and P. |
| Hurt Player `drawInjury()` | Uniform `choice` | When several Players are hit, only one is hurt. |
| `injuryTypes` `injuries.ts` | Weighted `choice` by NFL time-loss counts (Knee 1400 … Other 2) | The injury type. |
| Weeks out `drawInjury()` | `round(2 × next() × meanGames)` | Weeks missed; keeps the type's mean and can round to 0. |

## Fouls, personnel and Game setup

| Name | Probability / range | Use |
|---|---|---|
| `chancePerPlay` in `foul-table.ts` | `SIDE_SCALE × perSeason / Σ PHASE_PLAYS[phase]` (holding: 709 per Season; offense ×1.15, defense ×1.2) | Each foul's chance on one Play of a phase, drawn separately (`drawFouls()` in `fouls.ts`). |
| Foul subset `drawFouls()` in `fouls.ts` | `int(0, n − 1)` | With more than 2 fouls drawn, keeps a random 2. |
| `FoulEntry.positions` `fouler()` in `fouls.ts` | Weighted `choice`, e.g. holding OL 0.83, TE 0.1, WR 0.05, RB 0.02 | Which position commits the foul; then a uniform Player. |
| `pick()` in `action-generator/action.ts` | Weighted `choice` by `(composite × fatigue)^power` | The Player who makes the play: runner, target, tackler and so on. |
| `fatigue()` + `RECEIVER_REST_SHARE` `players-on-field.ts` | `odds × min(1, energy + 0.05)`; WR odds `1 − RECEIVER_REST_SHARE` (0.25) | Whether a depth-chart Player takes the field this Play. |
| Formation `fill()` in `players-on-field.ts` | Uniform `choice` | The Formation for the Play. |
| Primary returner | KR weights RB 43, WR 49, defense 8. PR weights RB 6, WR 84, defense 10. | Select once per team and role per game, replacing injured returners. Exclude healthy RB1 and WR1 from normal selection. Weight by return rating with RB2 ×0.6, WR2 ×0.1 and WR3 ×0.75. For WR, first give the highest return rating among WR3 and deeper an 85% chance. A TE substitutes on 0.2% of kickoff formations. |
| Coin toss `simulateGame()` in `game-loop.ts` | `chance(0.5)` | Home or away for the toss. |

## Yardage and time

Ranges drawn, not yes/no gates.

| Where | Draw |
|---|---|
| RB run yards outside conversions `rush.ts` | `truncGauss(meanYards, 4.5, −5, 20)`, mean `2.65 × 0.5 × (rushing + runBlocking) / runStopping`, ×0.7 inside the 20. Add `int(0, 5)` when negative. |
| Other run yards including conversions `rush.ts` | `truncGauss(meanYards, 6, −5, 15)`, mean `3.0 × 0.5 × (rushing + runBlocking) / runStopping`, ×0.4 for keepers or ×3 for scrambles, ×0.7 inside the 20; `+int(0, 5)` when negative |
| Pass yards `generatePass()` in `pass.ts` | `truncGauss(mean, backFactor × 7, −5, 100)`, mean ×0.7 inside the 20; `+int(0, 5)` when negative |
| Kickoff landing `generateKickoff()` in `kickoff.ts` | `int(−5, 15)`, or `int(15, 35)` after a safety; both shifted deeper by `round(30 × (0.7 − kickingPower))` when kicking power is below 0.7 |
| Onside kick spot `generateOnsideKick()` in `kickoff.ts` | `int(40, 55)` |
| Kickoff return `generateKickoff()` in `kickoff.ts` | `truncGauss(15 + 10 × rushing, 5, −10, 109)` |
| Punt distance `generatePunt()` in `punt.ts` | `truncGauss(min(yardsToGoal − 1, bandMean + (puntingPower − 0.7) × 15), bandSpread, 0, 90)`, bounded to [0, yardsToGoal − 1]; a touchback reaches the goal line |
| Punt return `generateReturn()` in `punt.ts` | A gain is a uniform pick from 20 sampled gains `+ 5 × advantage`, bounded to [1, ahead − 1]; a loss is weighted by its 2023–25 count |
| Interception return `interception()` in `pass.ts` | `truncGauss(4, 6, −5, 15)` |
| Fumble movement `fumble()` in `fumble.ts` | `truncGauss(2, 6, −5, 15)` |
| Kneel loss `generateKneel()` in `rush.ts` | `int(1, 2)` |
| Foul spots `returningTeamFoul()` and `passInterferenceSpot()` in `fouls.ts` | `int` within the return or the gain |
| Clock between Plays `runBetweenPlays()` in `runoff.ts` | `int(34, 59)`; after a kneel `KNEEL_SECONDS.untilSnap`; else `int(5, 13)` or `int(0, 4)` |
| Play durations | Dropback `int(2, 6)`, sack `int(3, 8)`, run `int(2, 4)`, kneel `KNEEL_SECONDS.action`, punt `int(5, 9)`, onside kick `int(2, 5)`, field goal `int(4, 6)` |
