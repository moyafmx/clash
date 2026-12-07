# Game simulation plan

Status: resolved

> GameSim is not part of the Clash project. Its references here are historical; don't look for its source.

Clash gets a seeded Game simulator. Pre-game loads a Scheduled Game's Teams, Players, and the Rulebook's opening setup. In-game, a loop asks the Play Sheet for each Play Call, generates that action's Events, and hands them to the existing Rulebook. Post-game, the existing `calculateGameStats` produces Player Game Stats and Team Game Stats. The probabilistic logic is ported from GameSim, but it is reorganized into Clash's model. The Play Sheet selects. A new Action Generator produces Events. The Rulebook alone decides field position, score, Down, Clock, and the allowed next Play Types.

The rule the program enforces is that every simulated Game passes `checkGameRecords` with no special cases. A generator bug surfaces as a Rulebook or validator error, never as a silently wrong Game.

No Clash code imports, loads, or runs a GameSim file. GameSim's source and docs are reading material for the person or agent doing the port. Every formula, table, and constant the port needs is rewritten in Clash's own modules, types, and vocabulary, and `npm run check:sources` rejects any import that leaves the Clash repository. In this plan, "port" always means that rewrite. The calibration baseline reads only Clash-format records in `local-only/legacy-translation/translated`.

The phases run in order. P0 vocabulary, P1 scaffold, P2 outer loop and levers, P3 personnel, P4 rushing, P5 passing, P6 kicks, P7 Play Sheet decisions, P8 timeouts and hurry-up, P9 penalties, P10 season run and storage.

## How to read this

One box is one unit of work. Every box names the evidence that checks it. Check a box only when its evidence exists, such as a test run, a command's output, or a commit SHA. The body is a how-to. The appendices explain and record.

Each phase is one ticket under `.scratch/game-simulation/issues/` and one or more commits on `main`, per `docs/agents/issue-tracker.md`. No branches. Keep `.scratch/game-simulation/state.md` current per `docs/agents/feature-checkpoints.md`.

Tests alone are not sufficient verification. A phase is verified only when its unit, live, and perf boxes are all checked. Unit is `npm run check:fast`. Live is the seed sweep and the calibration report from P2. Perf is the sweep's wall time against the budget.

Execution starts only on the operator's explicit go. Open decisions D1 to D5 below come first.

## Target architecture

The work is shaped by three data structures and one loop. Each module owns one body of football knowledge. None is a pipeline step.

| Module | Owns | Input | Output |
| --- | --- | --- | --- |
| `src/random.ts` | Seeded randomness | seed | `Random` with `next`, `int`, `truncGauss`, `choice`, `weighted` |
| `src/personnel.ts` + `src/personnel/*` | Ratings and who plays | Team Roster, Base Ratings | `TeamPersonnel` (composites, position ratings, Depth Chart, return roles), Formation table, Players on Field, fatigue |
| `src/play-sheet.ts` + `src/play-sheet/*` | Selection | Game State, allowed Play Types, `TeamPersonnel`, `Random` | `PlayCall` (Play Type, both Formations, Players on Field) or a Timeout |
| `src/action-generator.ts` + `src/action-generator/*` | Event production | `PlayCall`, Initial Game State, `Random` | `{ events: ActionEvent[], elapsedClockSeconds }` |
| `src/game-simulation.ts` + `src/game-simulation/*` | The loop | Game, Players, seed | `GameRecords`, then `GameStatsResult` |

The **Game Recorder** inside `game-simulation/` is the bookkeeping that lives in `src/game-simulation/recorder.ts` as `GameRecorder`. It supplies Play IDs, Drive context, overtime history, and each Play's Initial Game State. Between Plays it applies runoff (`src/game-simulation/runoff.ts`) to a running Clock, calls `adjudicateClock` for a warning, a timeout, or Period expiry, and stops when the allowed set is empty.

The **Action Generator** is a registry keyed by starting Play Type. Each entry is a short script ported from one GameSim method (`doRun`, `doPass`, `doKickoff`, `doPunt`, `doFieldGoal`, `doTwoPointConversion`, `doKneel`), sharing helpers ported from `doTackle`, `doFumble`, `doSack`, `doInterception`, and `doSafety`. GameSim's scripts branch on what `Play.updateState` returns mid-action. The Clash scripts keep a minimal ball spot instead (yards to the current possessor's goal, flipped on a possession change) to choose `touchdown`, `safety`, or `touchback`. The Rulebook then adjudicates the completed action and rejects any disagreement.

GameSim concepts map onto Clash as follows.

| GameSim | Clash |
| --- | --- |
| `getPlayType`, `probPass`, `probOnside`, `probMadeFieldGoal`, two-point chart | Play Sheet, choosing only from the Rulebook's `allowedPlayTypes` |
| `formations.ts`, `updatePlayersOnField`, depth, fatigue | Personnel. Formation follows the selected action only, per the glossary |
| Play methods and `PlayEvent` | Action Generator emitting PLAY-TYPES.md Event Branches |
| `Play.updateState`, `commit`, `checkDownAtEndOfPlay` | Existing Rulebook. Not ported |
| Per-event random Clock stop (85% run, 75% catch) | Choose `playerOutbounds` versus `tackleInbounds` at those rates. The Rulebook stops the Clock |
| `dtClockRunning`, hurry-up, `pace` | Game Recorder runoff between Plays |
| Random and late-game timeouts | Play Sheet Timeout selection, then `adjudicateClock({ kind: 'timeout' })` |
| `recordStat`, `getStatChanges` | Existing `calculateGameStats`. Not ported |
| `Math.random` (57 direct calls) and league factors (`g.get`) | Injected `Random` and a typed `SimulationSettings` with GameSim's defaults |
| Injuries during a Game | Out of scope. Pre-game excludes injured Players |

## Open decisions

The operator decides these. Each has a default the plan assumes until told otherwise.

- [x] **D1. Ratings in Play Type selection.** The operator chose the default on 2026-12-06. The glossary lists only the situation (Down, distances, scores, Period, Clock, timeouts). GameSim also tilts pass versus run by Team ratings (about plus or minus 10 points around 55%) and uses the kicker's ratings for field goal decisions. The default allows both, computed once pre-game as a Team profile, and amends the Play Sheet glossary entry in P0.
- [x] **D2. GameSim quirks.** The operator decided on 2026-12-06. The 4th-down rule for a tied Game with a likely field goal applies only in overtime. The receiver rotation becomes the setting `receiverRestShare` in `SimulationSettings`, defaulting to 0.25 to match GameSim. A WR plays a snap with probability fatigue times (1 minus `receiverRestShare`), so 0 means a fully rested WR never sits. The stand-in lineup is dropped, because Clash picks the Play Type before the Players. Every other tuning constant is kept.
- [x] **D3. Storing Formation and Players on Field.** The operator chose the default on 2026-12-06. Neither has a schema today. The default keeps them in memory only for this program. A later spec adds them when a stat such as snaps needs them.
- [x] **D4. Production storage of simulated Games.** The operator decided on 2026-12-06. P10 stores a simulated Season in its own League, such as `SIM1`. `db:rebuild` keeps its behaviour and may drop that League, because `sim:season` with the same seed recreates it exactly. Clash keeps TypeScript, DuckDB, and JSON consistent, so every simulated Game also saves as a Game File. That file is the JSON form the translated legacy Games already use, `{ game, plays, events, gameStates }` as snake_case rows through `src/rows.ts`. P2 adds the Game File writer and reader. P10 proves that one Game's TypeScript records, Game File, and DuckDB rows agree.
- [x] **D5. Calibration target.** The operator decided on 2026-12-06. Calibrate against GameSim's 272 legacy Games for this program. Compare Season totals for Teams and for offensive Players with a 30% gate, as set out in "Calibration" below. The goal is estimates that are not radically different, not an exact match. Tuning toward real NFL averages is a later spec.

## Calibration

Calibration checks that the port's estimates are not radically different from GameSim's. It does not try to reproduce GameSim exactly. Every comparison uses Season totals, meaning one simulated Season of 272 Games (17 per Team) against the 272 legacy Games. Nothing is compared per Game.

The gate is 30%. A value passes when the simulated Season total is within 30% of the legacy Season total.

**Teams.** League Season totals from Team Game Stats, such as points, plays, pass attempts, completions, rush yards, sacks, interceptions, fumbles lost, punts, field goal attempts, two-point attempts, timeouts, and penalties.

**Players.** The legacy Games and the simulated Games use the same Players, rosters, and schedule, so the report compares each Player with himself. It covers the offensive positions with existing Player Game Stats metrics from `docs/design/METRIC-REFERENCE.md`.

| Position | Yards | Other metrics |
| --- | --- | --- |
| QB | `pass_yards`, `rush_yards` | `pass_completions`, `pass_attempts`, `pass_touchdowns`, `interceptions_thrown` |
| RB | `rush_yards`, `receiving_yards` | `rush_attempts`, `rush_touchdowns`, `receptions` |
| WR | `receiving_yards` | `receptions`, `targets`, `receiving_touchdowns` |
| TE | `receiving_yards` | `receptions`, `targets`, `receiving_touchdowns` |
| K | none | `fg_made` and `fg_attempts` per distance band, `xp_made`, `xp_attempts` |

A Player's Season total for a metric is the sum of his Player Game Stats over the Season. The report lists every Player with a legacy Season total at or above a volume floor, such as 300 yards or 10 field goal attempts, since a backup's 20 yards can miss by 30% on one play. For each position it prints the Players in the gate, the share within 30%, and the largest misses.

A position passes when at least 80% of its Players in the gate are within 30%. The floor and the 80% are first guesses. P2 sets them from two simulated Seasons with different seeds. If two simulated Seasons of the same code disagree, the gate has to allow at least that much.


**Player floors, measured in P5.** Three simulated Seasons (seeds 1 to 3) were compared pairwise. Each floor is the lowest Season total at which two Seeds agree within 30% for at least 80% of Players. QB: pass yards 300, rush yards 500, completions and attempts 30, pass touchdowns 5. RB: rush yards 100, rush attempts 30, receptions 30. WR: receiving yards 500, receptions 20, targets 30. TE: receiving yards 700, receptions 20, targets 30. Seed noise alone keeps interceptions, rushing and receiving touchdowns, and RB receiving yards below 80% at every floor, so those are reported but not gated. The 80% share stays. With these floors, seed 1 against seed 2 fails only `overtimeGames` (45 against 31), which the placeholder kick and conversion choices drive. K floors are measured in P6. In P6, no K floor works. The operator decided on 2026-12-06 not to baseline individual kickers. Kicking is judged only by Season totals in the Teams table, including field goals by distance band.

## Program checklist

### Arm the program

- [x] State this plan to the operator, then stop. Start execution only on the operator's explicit go.
- [x] Record the operator's answers to D1 to D5 in this file and in `state.md`.
- [x] Create one ticket per phase under `.scratch/game-simulation/issues/`, `Status: ready-for-agent`, with the phase's boxes copied in.

### For every phase

These are instructions each phase ticket follows, not program-level boxes. All 11 phase tickets are resolved.

- Read the GameSim source named in the phase, not only the docs. Cite `index.ts` line ranges in the ticket.
- Name the data shape before writing logic.
- Run `npm run check:fast`, then the live and perf boxes.
- Resolve the ticket in the same commit as the work, per `docs/agents/issue-tracker.md`.
- Update `state.md`.

## Settle the vocabulary (P0)

**Depends on.** D1 to D5 answered.

**Files.**

- [x] Edit `GLOSSARY.md`.
- [x] Create `docs/adr/0007-action-generator-and-rulebook-split.md`.

**Build.**

- [x] Add glossary terms with the `domain-modeling` skill. The terms are Action Generator, Play Call, Depth Chart, and Team Ratings. Seed was dropped as a general programming concept. Amend Play Sheet per D1.
- [x] Record in the ADR that the Action Generator never adjudicates and the Rulebook never generates.

**You see.**

- [x] `npm run check:docs` passes with the new terms.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] `npm run check:fast` passes.

**Verify, live.** None. P0 changes no behavior.

**Verify, perf.** None. P0 changes no code.

## Lay the scaffold (P1)

**Depends on.** P0.

**Files.**

- [x] Create `src/random.ts`, `test/random.test.ts`.
- [x] Edit `scripts/check-sources.ts`.
- [x] Create `src/game-simulation.ts`, `src/game-simulation/recorder.ts`.
- [x] Edit `test/rulebook-game.test.ts`.

**Build.**

- [x] Make `scripts/check-sources.ts` reject any import or dynamic `import()` in `src/`, `test/`, or `scripts/` whose specifier is absolute or resolves outside the repository root, with the message `imports must stay inside the Clash repository`.
- [x] Write `truncGauss`, `randInt`, `choice`, and weighted choice in Clash, following GameSim `src/engine/common/random.ts` as a reference, on a mulberry32 `Random`.
- [x] Move `Recorder` from `test/rulebook-game.test.ts` into `src/game-simulation/recorder.ts` as `GameRecorder`. Migrate the test to import it and delete the test copy in the same commit.

**You see.**

- [x] `test/rulebook-game.test.ts` passes unchanged in its assertions, now driving the production recorder.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] `test/random.test.ts` asserts one seed gives one sequence and that `truncGauss` stays in bounds. Run `npm run check:fast`.
- [x] Add a temporary absolute-path import of a GameSim file to a test file, confirm `npm run check:sources` fails with the new message, then remove it.

**Verify, live.** None. The loop arrives in P2.

**Verify, perf.** None. No runnable Game yet.

## Run whole Games and build the levers (P2)

This lands the outer wrapper first, with a placeholder Play Sheet, so every later phase plugs into a running Game and is measured by the same two levers.

**Depends on.** P1.

**Files.**

- [x] Create `src/game-simulation/runoff.ts`, `src/game-simulation/pre-game.ts`.
- [x] Create `src/game-files.ts`, `test/game-files.test.ts`.
- [x] Edit `scripts/translated-games.ts`.
- [x] Create `scripts/simulate-game.ts`, `scripts/simulate-sweep.ts`, `scripts/calibration-report.ts`.
- [x] Edit `package.json` to add `sim:game`, `sim:sweep`, `sim:calibrate`.
- [x] Create `test/game-simulation.test.ts`.

**Build.**

- [x] `simulateGame({ game, players, seed, settings })` in `src/game-simulation.ts`. It loads Teams and Players with the existing row parsers, creates the Rulebook with a seeded toss, loops to End of Game including overtime, and returns `GameRecords` plus `calculateGameStats` output.
- [x] A placeholder Play Sheet and Action Generator taken from `.scratch/game-simulation/prototype/proto-loop.ts`, extended with overtime and with Players drawn from the real rosters.
- [x] Runoff between Plays from GameSim `simPlay` steps 12 to 14 (37 to 62 seconds normal), with the warning and Period-expiry calls the prototype proved.
- [x] Move the Game File reader out of `scripts/translated-games.ts` into `src/game-files.ts` as `readGameFile`, and add `writeGameFile`. Both go through the `src/rows.ts` parsers and mappers. Migrate `scripts/translated-games.ts` to the new reader and delete its private copy in the same commit.
- [x] `sim:game -- <gameId> --seed N --out <dir>` writes the simulated Game as `<dir>/<gameId>.new-format.json`.
- [x] `sim:sweep -- --seeds N` runs all 272 Scheduled Games per seed in parallel workers and reports failures by seed and Scheduled Game.
- [x] `sim:calibrate -- --seed N` simulates one Season and computes the Team and Player Season totals in "Calibration" for it and for the 272 translated legacy Games in `local-only/legacy-translation/translated`, both in memory. It prints each metric's legacy value, simulated value, and difference, and marks each gate pass or fail.
- [x] Set the Player volume floor and the 80% share from two Seasons with seeds 1 and 2, and record them in this spec. Superseded: measured in P5 over seeds 1 to 3 and re-measured in P8 (the re-measure boxes in P5 and P8), and recorded in "Calibration". Deferred to P5 and P6: the placeholder produces no passing, receiving, or field goal metrics to measure.

**You see.**

- [x] `npm run sim:game -- gm0001 --seed 1` prints the final score and both Teams' box score lines.
- [x] `npm run sim:sweep -- --seeds 10` prints `2720 Games, 0 failures`.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] `test/game-files.test.ts` asserts that a simulated Game written with `writeGameFile` and read with `readGameFile` returns records equal to the originals, and that a translated legacy Game file reads unchanged.
- [x] `test/game-simulation.test.ts` asserts that a seeded Game completes, passes `checkGameRecords`, reaches overtime for a tied seed, and that the same seed yields identical records. Run `npm run check:fast`.

**Verify, live.** Tests alone are not sufficient verification.

- [x] Sweep. `npm run sim:sweep -- --seeds 10` reports 0 failures.
- [x] Calibration baseline. Save `sim:calibrate -- --seed 1` output to `.scratch/game-simulation/calibration/p2.md`. The placeholder is expected to miss every target. This is the baseline later phases close.

**Verify, perf.** Tests alone are not sufficient verification.

- [x] Metric. Median milliseconds per Game in the sweep, excluding process start.
- [x] Baseline. P2 measured a 6.0 to 10.2 ms median per Game across two sweeps. The prototype measured 0.25 s wall for 20 Games including Node start. Record P2's median first.
- [x] Rule. Budget 50 ms median per Game. A phase that more than doubles the previous phase's median must explain it in its ticket.

## Staff the field (P3)

**Depends on.** P2.

**Files.**

- [x] Create `src/personnel.ts`, `src/personnel/composites.ts`, `src/personnel/formations.ts`, `src/personnel/depth-chart.ts`, `src/personnel/players-on-field.ts`. Team composites went to `src/personnel/team-ratings.ts`.
- [x] Create `test/personnel.test.ts`.

**Build.**

- [x] Port `COMPOSITE_WEIGHTS` (GameSim `constants.football.ts` 11 to 136) and the position ratings from `ovr.football.ts` onto Clash `BaseRatings`. The rating keys are identical.
- [x] Port `getCompositeFactor` and `getBlockingFactors` as Team composites for a set of Players on Field, plus the home-field factor.
- [x] Derive each Team's Depth Chart pre-game by position rating, including KR and PR return roles. Map Clash Detailed Positions to GameSim positions (FS and SS to S, DE, DT, and NT to DL).
- [x] Port the formation table and fill each spot with GameSim's fatigue rolls and fallbacks. Apply `receiverRestShare` to WR spots, per D2. The seed rosters have no NT or LS Players, so the long snapper falls back to the Team's center.

**You see.**

- [x] Every Formation fills for all 32 Teams from `data/players.json`.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] `test/personnel.test.ts` asserts full Formations for every Team, no injured Player on the field, and that a higher-rated receiver gets more snaps over 10,000 seeded fills. It also asserts that a fully rested top WR plays about 75% of snaps at the default `receiverRestShare` of 0.25 and every snap at 0. Run `npm run check:fast`.

**Verify, live.** Tests alone are not sufficient verification.

- [x] Sweep with 10 seeds reports 0 failures, with placeholder Events now naming real Players on Field.

**Verify, perf.** Tests alone are not sufficient verification.

- [x] Rule. Median per Game within budget and within 2x of P2. Single-threaded, 3.0 ms per Game at P2 and 4.8 ms at P3 (1.6x).

## Generate rushing actions (P4)

**Depends on.** P3.

**Files.**

- [x] Create `src/action-generator.ts`, `src/action-generator/ball.ts`, `src/action-generator/rush.ts`, `src/action-generator/tackle.ts`, `src/action-generator/fumble.ts`.
- [x] Create `test/action-generator.test.ts`.

**Build.**

- [x] Port `doRun`, `doKneel`, `doTackle` (tackler by distance, 25% assists as `tackleAssist`), `doFumble`, and `doSafety` with GameSim's formulas and durations.
- [x] Map GameSim's per-event Clock stop to `playerOutbounds` versus `tackleInbounds`.

**You see.**

- [x] Every generated Rush action matches a branch in `documentedBranches('rush')` or `documentedBranches('fumble')`.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] Property test over 5,000 seeded situations asserts that each Rush action matches a documented branch and that `adjudicatePlay` accepts it. Run `npm run check:fast`.

**Verify, live.** Tests alone are not sufficient verification.

- [x] Sweep with 10 seeds reports 0 failures.
- [x] Calibration. Season rush yards, rush attempts, and fumbles lost are within 30% of legacy. Met in P8: rush yards −2%, rush attempts +2%, fumbles lost −12%; at close, −1%, +0% and −12% (`calibration/p10-final.md`). The RB Player gate rows moved to the P10 Player gate box. The RB rows and QB `rush_yards` pass the Player gate. Save to `calibration/p4.md`. Deferred to P7: every scrimmage Play is a run until the Play Sheet chooses between run and pass, so Season totals cannot match. Rates were compared instead.
- [x] Calibration by rate (`calibration/p4.md`, seed 1). Yards per carry 4.83 against legacy 4.74 (+2%). RB yards per carry 4.85 against 4.93. RB lost fumbles per 1000 team rushes 4.9 against 6.3 (-22%). RB share of carries 81.5% against 74.9%; QB 15.6% against 22.3%, as scrambles (P5) and kneels (P7) are missing.

**Verify, perf.** Tests alone are not sufficient verification.

- [x] Rule. Median per Game within budget and within 2x of P3. Single-threaded, 4.8 ms per Game at P3 and 6.1 ms at P4 (1.27x).

## Generate passing actions (P5)

**Depends on.** P4.

**Files.**

- [x] Create `src/action-generator/pass.ts`.
- [x] Edit `test/action-generator.test.ts`.

**Build.**

- [x] Port `doPass`, `doSack`, `doInterception`, and scrambles through the P4 run script, keeping GameSim's single yardage draw and its separate completion and interception rolls.

**You see.**

- [x] Every generated Pass action matches a branch in `documentedBranches('pass')`, `'interception'`, or `'fumble'`.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] The P4 property test is extended to Pass. Run `npm run check:fast`.

**Verify, live.** Tests alone are not sufficient verification.

- [x] Sweep with 10 seeds reports 0 failures.
- [x] Calibration. Season pass attempts, completions, pass yards, sacks, and interceptions are within 30% of legacy. Met: at close, attempts +0%, completions +0%, yards −0%, sacks −10%, interceptions −9% (`calibration/p10-final.md`). The Player gates moved to the P10 Player gate box. The QB, WR, and TE rows and RB `receiving_yards` pass the Player gate. Save to `calibration/p5.md`. Team gates pass (`calibration/p5.md`): attempts −21%, completions −22%, yards −23%, sacks −29%, interceptions −12%. The Player gates fail. Target share by receiver rank matches legacy, so the cause is which Players fill the ranks (ticket 12, Depth Charts), plus about 20% fewer scrimmage Plays until punts, field goals, and timeouts arrive (P6 to P8). Re-check in P7.
- [x] Re-measure the Player volume floor and the 80% share with `npm run sim:calibrate -- --seed 1 --baseline-seed 2`, and record them in "Calibration". Done over seeds 1 to 3. Recorded in `scripts/calibration-report.ts` and "Calibration".

**Verify, perf.** Tests alone are not sufficient verification.

- [x] Rule. Median per Game within budget and within 2x of P4. Single-threaded, 5.9 ms per Game at P4 and 7.2 ms at P5 (1.22x).

## Generate kicking actions (P6)

**Depends on.** P5.

**Files.**

- [x] Create `src/action-generator/kickoff.ts`, `src/action-generator/punt.ts`, `src/action-generator/field-goal.ts`, `src/action-generator/conversion.ts`.

**Build.**

- [x] Port `doKickoff` (normal and onside), `doPunt`, `doFieldGoal` (field goal and extra point), and `doTwoPointConversion`, which reuses the P4 and P5 scripts.
- [x] Emit `kickFirstTouch` on every Kickoff, as the Rulebook requires.

**You see.**

- [x] The placeholder's kick shortcuts are deleted. Every Play Type the placeholder Play Sheet selects is generated by a ported script.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] The property test covers every starting Play Type. A coverage report lists the documented branches that are never generated, such as fair catches and blocked kicks. Run `npm run check:fast`.

**Verify, live.** Tests alone are not sufficient verification.

- [x] Sweep with 10 seeds reports 0 failures.
- [x] Calibration. Season kickoff touchbacks, punt yards, and field goals made and attempted by distance band are within 30% of legacy. Met at close: touchbacks −6%, punt yards −3%, and every field goal band from −19% to +12% (`calibration/p10-final.md`). The K rows pass the Player gate. Save to `calibration/p6.md`. Partly met (`calibration/p6.md`). The rates match legacy: field goals made 78.0% against 75.4%, extra points 90.3% against 91.4%, touchbacks 19.0% against 18.9% of kickoffs, and 47.6 against 47.4 yards per punt. Season totals run about 25% low because Games have 91 scrimmage Plays against 123 (no timeouts or penalties yet, P8 and P9). The 30 to 39 yard band misses at −39% because of the placeholder's 4th-down rule, which P7 replaces. Individual kickers are not baselined (operator decision).
- [x] Re-measure the K floors with `npm run sim:calibrate -- --seed 1 --baseline-seed 2`, and record them in "Calibration". No floor works. A kicker's Season is too few kicks for seeds 1 to 3 to agree within 30% for 80% of kickers (best: 79% on extra points, 73% on field goal attempts). The operator decided on 2026-12-06 not to baseline individual kickers. The K rows were removed, and Season field goals by distance band are gated with the Team totals.

**Verify, perf.** Tests alone are not sufficient verification.

- [x] Rule. Median per Game within budget and within 2x of P5. Single-threaded and back to back on a loaded machine: 12.9 ms per Game at P5 and 12.4 ms at P6 (no change).

## Port the Play Sheet decisions (P7)

**Depends on.** P6.

**Files.**

- [x] Create `src/play-sheet.ts`, `src/play-sheet/play-type.ts`, `src/play-sheet/field-goal.ts`, `src/play-sheet/onside.ts`, `src/play-sheet/conversion-chart.ts`.
- [x] Create `test/play-sheet.test.ts`.

**Build.**

- [x] Port `getPlayType` as an ordered rule table (kick, conversion, kneel, late field goal, overtime field goal, 4th down, pass or run), filtered to the Rulebook's allowed set. Apply D1 and D2.
- [x] Port `probPass`, `probOnside`, `probMadeFieldGoal`, the two-point chart, and the 4th-down table. The tied-game field goal rule applies only in overtime, per D2, and a test pins a tied regulation 4th and 1 that can go for it.
- [x] Delete the placeholder Play Sheet.

**You see.**

- [x] The Play Sheet never selects a Play Type outside `allowedPlayTypes`. The test asserts this over all states the sweep reaches. The game loop throws on any choice outside the allowed set, so every sweep Game checks it.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] `test/play-sheet.test.ts` pins each rule with a constructed Game State, such as 4th and 1 at the opponent's 30 or a kneel with a lead at 1:30 in Q4. Run `npm run check:fast`. 12 Play Sheet tests; check:fast 442 tests, 319 passed, 123 DuckDB skipped, 0 failed.

**Verify, live.** Tests alone are not sufficient verification.

- [x] Sweep with 10 seeds reports 0 failures. 2720 Games, 0 failures, 181 overtime Games.
- [x] Calibration of the decisions. Volume-free rates match legacy: dropback share 56.0% against 56.2%, 4th downs punt / field goal / go 65 / 20 / 16% against 64 / 21 / 15%, two-point share 9.0% against 10.1%, points per 100 scrimmage Plays 35.4 against 35.2, overtime Games 14 against 13. Kneels (0.07 against 1.41 per Game) and onside kicks (0.9% against 2.0%) wait on timeouts. Saved to `calibration/p7.md`. The Season-volume calibration boxes moved to P8, since Plays per Game (93 against 123) depend on timeouts, hurry-up, and penalties.

**Verify, perf.** Tests alone are not sufficient verification.

- [x] Rule. Median per Game within budget and within 2x of P6. Single-threaded, back to back: 8.0 to 8.2 ms per Game at P6 and 8.1 to 8.4 ms at P7.

## Manage the Clock between Plays (P8)

**Depends on.** P7.

**Files.**

- [x] Edit `src/game-simulation/runoff.ts`.
- [x] Create `src/play-sheet/timeout.ts`.

**Build.**

- [x] Port hurry-up runoff (5 to 13 seconds, or 0 to 4 to save a field goal) and GameSim's random and late-game timeouts as a Play Sheet Timeout selection. Out-of-bounds endings and kneels also stop the Clock between Plays as GameSim does: no runoff after out of bounds, 39 to 40 seconds after a kneel, and no late timeout after either. The setting `clockBetweenPlays` switches this: `gameSim` (default) as described, `nfl` keeps the Rulebook's NFL Clock status (operator decision, 2026-12-06).
- [x] Timeout selection decides for both Teams, not only the Team with possession. Port GameSim's defensive cases: a random 0.3% after any Play, and, in the 4th quarter with the offense leading by less than 24, a defensive timeout whenever the Clock runs under 2:30 (operator note, 2026-12-06).

**You see.**

- [x] Late-game trailing Teams spend their timeouts. Final drives run on a hurry-up Clock. Q4 inside 2:00, a trailing or tied offense uses 13.5 seconds per snap (legacy 10.5); Q1 uses 44.3 (legacy 44.2).

**Verify, unit.** Tests alone are not sufficient verification.

- [x] Tests pin a trailing offense at 1:20 in Q4 calling a timeout and the 2:00 warning never being charged as a timeout, and a defense trailing at 2:10 in Q4 stopping a running Clock. Run `npm run check:fast`. Six timeout tests in `test/play-sheet.test.ts`; check:fast 448 tests, 325 passed, 123 DuckDB skipped, 0 failed.

**Verify, live.** Tests alone are not sufficient verification.

- [x] Sweep with 10 seeds reports 0 failures. 2720 Games, 0 failures.
- [x] Calibration. Season plays and timeouts used are within 30% of legacy: scrimmage Plays +3%, timeouts used +7%. Saved to `calibration/p8.md`.
- [x] Calibration (moved from P7). Season points +7%, plays +3%, pass attempts +5%, rush attempts +2%, punts −3%, field goal attempts +7%, two-point attempts −2%, overtime Games 13 against 13. Onside kicks moved to P9.
- [x] Season rush yards −2%, rush attempts +2%, fumbles lost −12%, QB `rush_yards` passes. The RB `rush_yards` row moves to P9 with the other Player gates.
- [x] League field goals in the 30 to 39 yard band within 30% of legacy (moved from P6 via P7). Attempts +2%, made +6%.
- [x] Re-measure the Player floors. Each floor is the higher of the P5 and P8 measurements; TE receptions rises to 30. Lower floors judge backups whose legacy volume reflects who started each week. Seed 1 against seed 2 fails only QB rush yards (6 judged).
- [x] Kneels per Game within 30% of legacy: 1.59 against 1.41. Onside kicks moved to P9.

**Verify, perf.** Tests alone are not sufficient verification.

- [x] Rule. Median per Game within budget and within 2x of P7. Single-threaded, back to back: 8.3 to 8.5 ms per Game at P7 and 10.7 to 11.2 ms at P8 (1.3x, with about 30% more Plays per Game).

## Generate penalties (P9)

**Depends on.** P8.

**Files.**

- [x] Create `src/action-generator/fouls.ts`, `src/play-sheet/penalty-choice.ts`.

**Build.**

- [x] Port the GameSim fouls that have a Clash Foul Name in `src/penalties.ts`, with their `numPerSeason` rates, phases, and position odds. Record the dropped fouls in the ticket. Leverage (6 a Season) has no Clash Foul Name and is dropped. The foul generator draws at most one foul per Play, although GameSim draws up to two and Clash supports two flags with offsetting fouls; so simulated Games have no second flag and no offsetting fouls yet. No fouls on extra points or two-point conversions.
- [x] Choose accept or decline by adjudicating each option with the Rulebook, which is pure, and keeping the best for the offended Team. Port the ordering from GameSim `getBestPenaltyResult.ts`. `src/play-sheet/penalty-choice.ts`.

**You see.**

- [x] Penalty Plays appear in simulated Games and validate. 2850 accepted penalties in the seed 1 Season, every Game validated.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] The property test includes Flags. A test pins a declined holding foul on a 40-yard completion. Run `npm run check:fast`. 3,000 seeded fouls across every fouled phase; the 40-yard completion test pins both holding decisions. check:fast 451 tests, 328 passed, 123 DuckDB skipped, 0 failed.

**Verify, live.** Tests alone are not sufficient verification.

- [x] Sweep with 10 seeds reports 0 failures. 2720 Games, 0 failures.
- [x] Calibration. Season accepted penalties −4% and penalty yards −8% against legacy. Saved to `calibration/p9.md`. The Player gate is the moved box below.


**Verify, perf.** Tests alone are not sufficient verification.

- [x] Rule. Median per Game within budget. Adjudicating both penalty options may cost more, so the ticket states the measured ratio. Single-threaded, back to back on a loaded machine: 17.4 to 17.9 ms per Game at P8 and 22.9 to 24.2 ms at P9 (1.33x).

## Run a Season and store it (P10)

**Depends on.** P9 and D4.

**Files.**

- [x] Create `src/game-simulation/season.ts`, `scripts/simulate-season.ts`. The Game File loader moved from `scripts/translated-games.ts` to `loadGameFiles` in `src/league-games.ts`, which adds stats only for the Leagues it loads.
- [x] Edit `package.json`. `sim:season`.

**Build.**

- [x] Simulate every Scheduled Game in Week order for a new League and store the records and stats through production code, per D4. A Game ID is unique within its League (schema key `(league_id, game_id)`, LOGICAL-DATA-MODEL 0.59), so each simulated Game takes its Scheduled Game's ID; SIM1 and DEFAULT both hold `gm0001` to `gm0272`. Each Game's draws depend only on the seed and its Scheduled Game.
- [x] Write each Game's Game File under `local-only/simulated/<leagueId>/`, and load the League into DuckDB from those files with the Game File reader. TypeScript, JSON, and DuckDB then share one path.

**You see.**

- [x] `npm run sim:season -- --league SIM1 --seed 1` stores 272 Games in DuckDB and writes 272 Game Files, and `npm run db:validate` passes. 272 Games and 544 Team and 28,288 Player stat rows per League; `db:validate` passes.
- [x] Running it again with the same seed writes byte-identical Game Files. Same SHA-256 over all 272 files.

**Verify, unit.** Tests alone are not sufficient verification.

- [x] A `dbTest` simulates one Game and checks it three ways. Its TypeScript records equal the records read back from its Game File and from DuckDB. Its TypeScript stats from `calculateGameStats` equal the SQL stats, through the existing `checkStatsRoundTrips`. Run `npm run check`, which the operator asked for at this step. `test/season.test.ts`. `npm run check` 452 tests, 452 passed; it also caught a stale branch count in `test/play-types-storage.test.ts` from P4's PLAY-TYPES 0.77 (76 to 78).

**Verify, live.** Tests alone are not sufficient verification.

- [x] `db:validate` passes, and `db:rebuild` still keeps the legacy Games. After `db:rebuild`, DEFAULT holds 272 Games and SIM1 is gone, per D4; `sim:season` restored it.

- [x] Onside kicks within 30% of legacy (moved from P8 via P9). Accepted by the operator on 2026-12-06: onside kicks are rare, and +30% is within tolerance. At P9 seed 1 gives 69 against 53 (+30%); at P8 seeds 1 to 5 gave 63 to 73; the rule matches legacy, and the simulation reaches late trailing kickoffs more often (64 against 46).
- [x] Every position passes the Player gate (moved from P8 via P9). Accepted as not met on 2026-12-06. At P9, RB `rush_yards`, WR `receiving_yards` and `receptions`, and TE `receptions` and `targets` fail. Each position's totals match legacy within 2%, so the cause is which Players get the work. The operator keeps the derived Depth Charts (ticket 12, wontfix), and Clash has no in-game injuries. Seed noise alone also keeps three of the five metrics below 80% at the current floors. Evidence: `calibration/player-gate-check.md`.

**Verify, perf.** Tests alone are not sufficient verification.

- [x] Rule. A full Season stores in under 2 minutes on this machine. 51.6 to 55.8 s.

## Close the program

- [x] Every box above is checked with its evidence. Two P10 calibration boxes are accepted rather than met: onside kicks and the Player gate.
- [x] Set this spec's `Status:` to `resolved` with its last ticket. Ticket 11 is resolved and ticket 12 is wontfix.
- [x] Update `README.md` "Current status".

## Appendix A. Prototype evidence

**Question.** Can a simple loop drive the real Rulebook from the opening Kickoff to End of Game, applying runoff between Plays by editing the next Initial Game State, and produce records that `checkGameRecords` and `calculateGameStats` accept?

**Answer.** Yes, for regulation. `.scratch/game-simulation/prototype/proto-loop.ts`, run from the repo root at `dd4454f`, uses Kickoff touchbacks, good Extra Points, and seeded random rushes built with `makePlayCase`.

- 18 of 20 seeds completed with 113 to 145 Plays. All 18 passed `calculateGameStats`, which runs `checkGameRecords` first.
- 2 seeds tied at the end of regulation and stopped. The prototype has no overtime. P2 adds it.
- Between-Play runoff worked as a plain edit of the next state's `clockSecondsRemaining`, with `adjudicateClock` for the warning and for Period expiry.
- Two runs gave byte-identical output (same md5).
- 0.25 s wall for 20 Games, including Node start.

**Still unproven.** Overtime through the loop. Generator ball geometry for returns and turnovers, which P4 to P6 test against the Rulebook. Calibration closeness, which the P2 lever measures.

## Appendix B. Alternatives rejected

- **Run GameSim and translate its output.** The legacy translator already does this for 272 Games. Ruled out by the same requirement, and also because GameSim applies its own rules (the legacy files needed hand edits to validate) and its Play Type choice cannot see the Rulebook's allowed set. It would keep two engines. The translator stays as a reference for the Event mapping.
- **Copy the GameSim class and replace `Play.ts` with the Rulebook.** Ruled out by the operator, who requires a full reimplementation inside Clash with no GameSim files. It would also fail on its own merits, because GameSim's scripts branch on mid-action state from `updateState`, read 21 `g.get` settings, and call `Math.random` directly 57 times. That code would need a rewrite anyway.
- **Have the generator call the Rulebook mid-action.** Rejected because the Rulebook takes completed actions. A small ball tracker in the generator, checked by the Rulebook afterwards, keeps both pure.
- **Build the Play Sheet decisions before the generators.** Rejected because every decision would then be untestable until Events existed. The placeholder Play Sheet keeps Games running from P2 on.

## Appendix C. Risks

- **Generator and Rulebook disagree on geometry** (P4 to P6). The property test and the sweep fail loudly. Watch for return touchdowns and touchbacks after possession changes.
- **Clash has branches GameSim never produced**, such as fair catches, out-of-bounds and downed punts, and blocked kicks (P6). The coverage report lists them. Adding generator rules for them is a separate scope call, given the simplicity-over-accuracy rule.
- **Calibrating against GameSim inherits its quirks** (P4 to P9), per D5.
- **The derived Depth Chart may differ from GameSim's** (P3, P5). GameSim read its depth from the league file. Clash derives it from ratings. The Player gate shows it as Players whose Season totals miss by more than 30%.
- **One legacy Season is a single sample** (P2). A Player's legacy total carries its own luck, which is why the Player gate uses a share of many Players and two simulated Seasons set its floor.
- **Seed rosters lack NT and LS Players** (P3). The formation filler falls back to the center as long snapper, as the legacy translator did.
- **Play ID cap of 998** (P2). The prototype used up to 145. GameSim Games plus Clock Plays should stay far below the cap. The sweep reports the maximum.
- **Default toss uses `Math.random`** (P2). Always inject the seeded toss, or determinism breaks.

## Appendix D. Links and reading list

The GameSim files below are references to read. Nothing in Clash imports or loads them.

- GameSim `docs/game-simulation.md` and `docs/play-selection.md`.
- GameSim `src/engine/worker/core/GameSim.football/index.ts`, `Play.ts`, `penalties.ts`, `getBestPenaltyResult.ts`, `getCompositeFactor.ts`, `formations.ts`, and `src/engine/common/constants.football.ts`.
- Clash `docs/design/RULEBOOK.md`, `docs/design/PLAY-TYPES.md`, `src/rulebook.ts`, `src/rulebook/types.ts`.
- Clash `test/rulebook-game.test.ts` (the Recorder) and `test/support/play-cases.ts` (`makePlayCase`, `documentedBranches`).
- Clash `src/game-records.ts`, `src/game-stats.ts`, `GLOSSARY.md`, ADR-0003, ADR-0004, ADR-0006.
- `scripts/legacy-translation/translate-game.ts` for the GameSim to Clash Event mapping.
