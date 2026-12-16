# Clash calibration guide

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 1.0 | Draft | 2026/12/15 |

Use this guide to tune generated football outcomes against the 2021–2025 NFL regular seasons. The control names and starting values below describe commit `846d754`. Search for the named symbols in the current source before editing. The [Metric Reference](METRIC-REFERENCE.md) defines what earns credit. The [Play Types](PLAY-TYPES.md) guide defines legal Event sequences.

## Choose the smallest change

| Symptom | First experiment | Protect |
| --- | --- | --- |
| Too many or too few opportunities across teams | Compare plays per game, call mix and attempts before changing play selection. | Clock, field position, scoring, punts and kicks |
| Attempts look right but yards are off | Compare yards per attempt, ordinary gains and breakaways. Tune the affected position first. | Attempts, first downs and TDs |
| Yards look right but TDs are off | Split scores by starting distance, especially inside the 10 versus long gains. | Overall yardage and other positions' scoring |
| Position total looks right but the top ten are off | Compare opportunity shares and efficiency. Redistribute existing group weight among eligible players. | Combined weight and team totals |
| Only the leader is off | Check who leads across seeds, games played, depth, fatigue, injuries and rare long plays. | Top ten and position total |
| One report disagrees with the recorded action | Trace an individual Game through the credit paths below before tuning probabilities. | Stat definitions and historical comparability |

Start with the [benchmark](#benchmark) and [runner](#run-the-checks). Hold the schedule, roster, settings and seeds fixed. Change one mechanism per trial. Recheck all three levels after each change. A different gain can change possession, subsequent random draws and later injuries. Matching seeds improves comparisons but cannot keep later plays identical.

## Benchmark

Use NFL regular-season weekly player stats and play-by-play from nflverse. Filter both to REG. Group by season, position and player ID across teams, folding NFL FB into RB. For Clash join player IDs to `detailed_position` in `data/players.json`. Sum each player's games first. For each position and metric independently, calculate the following within each season.

| Level | Calculation |
| --- | --- |
| Aggregate | Sum every player's season value at that position. |
| Player level | Sort descending and average the ten highest season values, retaining zeros. |
| Top players | Take the highest single season value. The receiving TD leader can differ from the receiving yards leader. |

Average each statistic across 20 Clash seasons, seeds 1–20, 272 games each. Compare the unrounded mean to the inclusive minimum and maximum of the five NFL season statistics. Use observed NFL season totals without rescaling. Do not pool seasons before ranking. The observed range describes those five seasons. It carries no statistical confidence level.

The scope is 12 metrics each for QB, RB, WR and TE, plus six for K. That gives 54 checks per level and 162 overall. Count every strict miss. Separately describe material discrepancies using magnitude, frequency and consistency across seeds. Label judgment calls, especially rare non-QB passes, QB catches and single return TDs. Three failed levels can reflect one problem. Use fresh seeds for confirmation when choosing between similar trials.

## Where to tune

In the following sections, bare filenames refer to `src/action-generator/`. The play call comes from `src/play-sheet.ts` (`chooseNextPlay`, `CALLS`, `callPlay`). For ordinary calls inspect `src/play-sheet/play-type.ts` (`scrimmageRules`, `scrimmageChoice`, `passChance`, `GOAL_LINE_POWER`). The first permitted rule wins. Increasing the 1.7 passing multiplier in `passChance` raises ordinary pass odds until the upper bound. Increasing `GOAL_LINE_POWER` reduces pass odds inside the five. A change there affects every position. If volume is off across the board, inspect `src/game-simulation/runoff.ts` and action durations before changing skill ratings.

### When totals fit but individuals do not

Start in `src/personnel/depth-chart.ts` at `ratePlayer` and `depthChart`. Compare games available, playing time, opportunities per game and productivity per opportunity. Check the intended position in `src/personnel/formations.ts` against the actual player selected by `#fillSide`. Compare the leader's share of the position total to the same share in each NFL season. Never assign a bonus to a named player or to last season's leader.

| Leader or top ten | First place to look |
| --- | --- |
| QB passing or interceptions | Compare dropbacks by team, then QB-specific accuracy, vision and avoidance terms. A team with more throws can lead in interceptions with an ordinary interception rate. |
| QB rushing TD | Separate keepers near the goal from scrambles. Raising eligibility for every QB can overshoot the aggregate. Test a rating-dependent split only if the shortfall persists. |
| RB rushing versus receiving | Compare the share of carries to the share of targets. `rbCarryMultiplier` affects only the former. Check the two RB target exponents separately for the latter. |
| WR or TE | Compare snaps, target weights and yards per catch before changing the long-gain tail. For WR rushing and returns, inspect the specialist choices separately. |
| K | Compare each team's field position, tries, attempts by band and assigned kicker. Inspect `kickingPower` and `kickingAccuracy` in `makeChance` for persistent accuracy differences. The same kicker may lead one band and trail another. |

### QB and shared passing

| Metric | Source and adjustment |
| --- | --- |
| Passing yards | In `pass.ts`, follow `generatePass` through dropback fumble, `sackChance`, `scrambleChance`, target, completion and depth. Separate throws from dropbacks. The depth mean uses 8.6, blocking, pass rush, `backFactor` and `action.ts` → `redZoneFactor`. Spread is 7 × backFactor. These are inputs to a truncated draw, not observed yards per completion. |
| Passing TD | Check `passChance` near the goal, `completionChance`, then deep and speed bonuses in `generatePass`. A completed gain reaching the goal scores in `rush.ts` → `finishCarry`. Compare receiving TD by position before changing all passes. |
| Interceptions thrown | `pass.ts` → `interceptionChance` weights team coverage (0.0035) and defender coverage (0.019) against QB vision, accuracy and line play. Compare interceptions per attempt first. Interceptions override completions. `interception` resolves the return. |
| Rushing yards and TD | Separate keepers, scrambles and kneels. In `rush.ts`, `qbRunEligibility` gates QB participation by distance and `QB_KEEPER_MULTIPLIER` (0.4) changes designed gain. For a leader-only TD issue, inspect short-yardage opportunities by QB first. `pass.ts` → `scrambleChance` uses the QB's RB rating. Scrambles use a 3× modifier in `generateRush`. `generateKneel` loses 1–2 yards. Exclude sacks from rushing. |

For non-QB passing or QB receiving, inspect the actual thrower and target pools in `generatePass` and the formation in `CALLS`. Ordinary passes target WR, TE and RB. Adding trick plays is a separate play-design decision. A global completion adjustment cannot create a missing participant.

### RB, WR and TE receiving

In `pass.ts` → `generatePass`, `pick` uses catching 20% of the time and getting open otherwise, with power 1.5. `action.ts` → `pick` applies fatigue and a multiplier. Compare targets, catches per target and yards per catch in that order. `SCRIMMAGE.untargetedShare` reserves 4.3% of the ordinary draw for unnamed incompletions. Change `SCRIMMAGE.completionAdjustment` only after checking target share.

| Position | Receptions and player distribution | Receiving yards and TD |
| --- | --- | --- |
| RB | `targetWeight` uses 0.75 × (receiving / 0.41) raised to 0.5 outside the 20 and 1.5 inside or at the 20. Receiving blends getting open and catching 80/20. The exponent changes concentration and total weight. Completion adjustment +0.196. | `backFactor` shortens passes to the RB lineup slot. `RB_LONG_BONUS_REDUCTION` removes 45% of combined bonuses on completed RB passes from at least 40 yards out. Use the red-zone target weight for short TDs. |
| WR | `equalWrShare` in `generatePass` distributes 80% of combined WR weight equally in `pick`. Increase it to flatten concentration while preserving the group's weight. Completion adjustment −0.038. | `completionYards` reshapes 10–19 yard gains outside the red zone. The first 14% can become 30–46 with room, the next 17% become 6–9. A separate 35% of gains of 60+ become 40–59. Check QB totals and WR leaders together. |
| TE | `targetWeight` uses 0.60 × (gettingOpen / `TE_NEUTRAL_GETTING_OPEN`) raised to `TE_TARGET_POWER` (1.8). Tune scale for volume and power for concentration, then remeasure both. Completion adjustment +0.067. | `completionYards` trims up to three yards from qualifying first downs of 12+ outside the red zone, preserving the first down and TDs. For TDs, inspect targets close to goal. |

Check completed passing and receiving totals across **all** positions. Pair WR and TE gain adjustments when their misses offset and QB totals already fit. For playing time inspect `src/personnel/players-on-field.ts` (`#fillSide`, `RECEIVER_REST_SHARE`, `fatigue`) and `src/personnel/composites.ts` (`WEIGHTS_BY_COMPOSITE`). Changing shared ratings also changes other plays.

### Designed runs and breakaways

In `rush.ts` → `generateRush`, eligibility admits a position to a weighted draw. It does not guarantee a carry. Blocking, run stopping, red-zone scaling, truncation, negative-gain relief and the goal line all affect observed yards. Compare carries and yards per carry for the position and the ten highest yardage players separately.

| Position | Opportunity and concentration | Yards and scoring |
| --- | --- | --- |
| RB | `rbCarryMultiplier` preserves the backs' combined weight. Outside the 10, `RB_CARRY_POWER` (4) concentrates carries while fatigue stays linear. Inside or at the 10, the best rushing rating wins the RB share, with fatigue weighting ties. Inspect that branch for leader TDs. | `RB_YARDS` sets base 2.65, deviation 4.5 and maximum 20. `RB_MEDIUM_BREAKAWAY` adds a 14% band for 6–9 yard draws with at least 16 yards to goal. Tune ordinary gains before this band. |
| WR | `wrRunEligibility` uses the best rushing composite in the WR lineup. The baseline 0.083 shifts by 1.6 × (best − 0.34), bounded to 0.035–0.18. `wrSpecialist` redirects a winning WR selection to the strongest fatigue-adjusted runner. The rushing specialist need not lead in receptions. | `WR_MEDIUM_BREAKAWAY` gives eligible gains of 5+ the next 35% of the breakaway draw for 12–26 yards with at least 16 yards to goal. Trial T combined this with specialist selection and eligibility while keeping the shared base unchanged. Check displaced RB carries. |
| TE | Inspect lineup substitutions and the fallback pool in `pick` before adding eligibility. Ordinary designed runs have no dedicated TE slot in the runner draw. | Trace the actual slot. `DEFAULT_YARDS` (3, 6, 15) also affects WR and QB runs. Avoid tuning it for a rare TE outcome. |

`LONG_BREAKAWAY` uses the first 1% of the same draw across positions. Medium bands exclude conversions. The gain is capped at the goal line. Preserve the distinction between a player's roster position and lineup slot.

### Two-point conversions across positions

Diagnose the team decision, play outcome and individual credit separately. NFL 2021–2025 averaged 132.6 attempts and 63 successes per season (47.5% pooled), including 41.8 passing and 21.2 rushing successes. Matching player credits alone does not establish that the team success rate fits.

| Question | Control |
| --- | --- |
| How often does a team try? | `src/play-sheet/conversion-chart.ts` → `goForTwo`, the 70% draw when trailing by two, `CHART` from Q3 and the fallback probability. Check PAT attempts and makes whenever changing this decision. |
| Who gets the opportunity? | `conversion.ts` → `generateTwoPointConversion` calls a pass 76% of the time. A scramble can turn that into a run. In `rush.ts` → `generateRush` the QB joins RBs on 85% of designed conversion runs. The WR pool is excluded. |
| Who catches it? | `pass.ts` → `CONVERSION` scales RB targets to 0.55, leaving WR and TE at 1, and adds 0.025 to `completionChance` before bounding. The full draw is targeted. The `SCRIMMAGE` WR redistribution, position completion adjustments and gain reshaping do not apply. |
| What counts? | A successful pass credits both passer and receiver. A successful run credits the runner once. Sum the three player fields for position checks. Use team `twoPointMade / twoPointAttempts` for success rate. Never sum player credits to count successful plays. |

### Fumbles lost

Separate opportunities, fumbles per opportunity and losses per fumble. In `fumble.ts`, `fumbleChance` uses ball security and tackling and returns zero on conversions. Each kind of carry keeps a `FumbleTable` by position, where `rate` scales that carry's base chance and `lost` is the loss probability. A dropback fumble uses the even-odds default in `fumble`.

| Situation | Location and current controls |
| --- | --- |
| QB dropback | `pass.ts` → `generatePass` tests a 0.75 gate and fumble chance before the sack draw, with room for the loss. Check sack credits when changing this branch. |
| Scrimmage | `rush.ts` → `finishCarry` handles rushes and receptions. `CARRY_FUMBLES` in `fumble.ts` gives RB rushes ×0.64 and loss 0.60, WR carries and catches ×0.85 and loss 0.565, and everyone else ×1 and loss 0.5. |
| Kickoff return | `kickoff.ts` → `generateKickoff` takes its chance straight from `RETURN_FUMBLE_CHANCE`: 0.009 for RB, 0.012 for WR and zero otherwise, with `RETURN_FUMBLE_LOST` 0.48. |
| Punt return | `punt.ts` → `generateReturn` scales `fumbleRate` by ball security and by `RETURN_FUMBLES` in `punt.ts`: ×1.75 for WR. Loss is 0.35 for WR and 15/38 otherwise. |

Scoring returns bypass the fumble draw. A lost fumble may continue on another Play. Trace the original carrier, recovery, accepted or declined flags and recorded Events before counting it.

### Return yards, return TD and punting

1. **Position allocation.** In `src/personnel/players-on-field.ts` → `#primaryReturner`, `RETURNER_GROUPS` weights the available RB/WR/defense groups 43/49/8 for KR and 6/84/10 for PR, with each group's `minPlayers`. Normal groups exclude QB. `TE_KICKOFF_RETURN_CHANCE` gives a TE 0.2% of kickoff selections. Defense still takes a share even though it is outside the report.
2. **Player concentration.** The primary is cached by team and role during a game. Inspect each `RETURNER_GROUPS` row's `specialistChance` (85% for WR, at depth three or lower) and `depthUsage`, rating order and injury replacement. Check return yards for leading offensive players separately from the top returners.
3. **Kickoff opportunities and gains.** In `kickoff.ts` → `generateKickoff`, inspect landing spot, power and touchback before changing the return draw (15 + 10 × rushing, deviation 5). The speed-cubed bonus controls long returns. Trace `generateOnsideKick` separately.
4. **Punts.** In `punt.ts` → `generatePunt`, `bands` selects by yards to goal. Each outcome has a weight, distance mean and spread. Check the 1.2 return weight, accuracy adjustment, power shift and `PUNT_BLOCK_RATE`. In `generateReturn`, inspect `returnOutcomes`, `losses`, `gains` and the returner's advantage against tackling. Touchdowns have their own outcome weight. Recheck punt volume, distance, touchbacks, inside-20 results and blocks if changing these tables.

### K — made field goals and PATs

Split attempts from make rate for each distance. For attempts, inspect `src/play-sheet/play-type.ts` → `scrimmageRules`, `fieldGoalChance`, `goForItChance` and `neverPunt`. Check late-half decisions, fourth downs, drives reaching the band and displaced punts. For accuracy use `field-goal.ts` → `makeChance`. It also informs play selection.

| Made kicks | Starting point in `field-goal.ts` |
| --- | --- |
| 0–19 yards | First `MAKE_RATES` row. Check rare short attempts and goal-line decisions first. |
| 20–29 yards | Below-30 row and shared under-30 block rate. |
| 30–39 yards | Inspect the individual thresholds around 33 yards. Recheck PATs. |
| 40–49 yards | Compare by individual distance within this band before adjusting the curve. |
| 50+ yards | Combine 50–59 and 60+ for reporting. Diagnose them separately using the long tail, power adjustment and `LONG_FIELD_GOAL_BLOCK_RATE`. |
| PAT made | Check touchdowns and `goForTwo` first. Then inspect `kick`, the shared accuracy curve and `EXTRA_POINT_BLOCK_RATE`. |

`MAKE_RATES` uses exclusive upper bounds on **effective** distance (yards to goal + 18 adjusted for kicking power). Accuracy shifts the result. Report by **actual** kick distance. Inspect `fieldGoalBlockRate`, `blocked-kick.ts` → `blockChance` before changing blocks. Blocks consume misses first. Changing a block coefficient need not change makes.

## Run the checks

The table below stores all 162 NFL ranges. The first two columns are position and exact Clash player fields. A plus sign means sum those fields **before** ranking. The last three columns give inclusive low and high values. Preserve the column order and en dash when editing the table.

To rebuild it, use NFL weekly passing yards, TDs and interceptions thrown, rushing yards and TDs, receptions, receiving yards and TDs, kickoff plus punt return yards, passing plus rushing plus receiving two-point credits, total fumbles lost, made FG bands and made PATs. For return TDs count regular-season punt and kickoff plays where the TD player is the returner. Join by game and player once. Exclude defensive return scores. Keep each season separate until computing the ranges.

| Position | Player fields | Aggregate | Top ten mean | Leader |
| --- | --- | --- | --- | --- |
| QB | passYards | 122227–131303 | 4156.5–4666.2 | 4624–5316 |
| QB | passTouchdowns | 744–832 | 29.3–36.3 | 36–46 |
| QB | interceptionsThrown | 378–433 | 12.7–14.7 | 15–21 |
| QB | rushYards | 9062–11015 | 436.9–600.8 | 579–1143 |
| QB | rushTouchdowns | 94–110 | 5.1–6.7 | 10–15 |
| QB | receptions | 4–9 | 0.4–0.9 | 1–2 |
| QB | receivingYards | -1–38 | 1.4–6.6 | 6–33 |
| QB | receivingTouchdowns | 0–3 | 0–0.3 | 0–1 |
| QB | kickReturnYards+puntReturnYards | 0–0 | 0–0 | 0–0 |
| QB | kickReturnTouchdowns+puntReturnTouchdowns | 0–0 | 0–0 | 0–0 |
| QB | passTwoPointConversions+rushTwoPointConversions+receivingTwoPointConversions | 41–62 | 2.3–3 | 3–6 |
| QB | fumblesLost | 109–139 | 4.2–6 | 6–9 |
| RB | passYards | 3–42 | 0.3–4.2 | 3–34 |
| RB | passTouchdowns | 1–4 | 0.1–0.4 | 1–2 |
| RB | interceptionsThrown | 0–2 | 0–0.2 | 0–1 |
| RB | rushYards | 48693–52163 | 1107.7–1430.8 | 1459–2005 |
| RB | rushTouchdowns | 333–384 | 11.8–13.8 | 16–18 |
| RB | receptions | 2330–2729 | 57.1–67.6 | 74–107 |
| RB | receivingYards | 17325–20608 | 455.9–520.1 | 591–924 |
| RB | receivingTouchdowns | 87–110 | 3.8–4.7 | 6–9 |
| RB | kickReturnYards+puntReturnYards | 5653–22048 | 355.7–765.8 | 705–943 |
| RB | kickReturnTouchdowns+puntReturnTouchdowns | 2–4 | 0.2–0.4 | 1–2 |
| RB | passTwoPointConversions+rushTwoPointConversions+receivingTwoPointConversions | 14–23 | 1–1.5 | 1–3 |
| RB | fumblesLost | 65–75 | 2.3–3.2 | 3–4 |
| WR | passYards | 43–425 | 4.3–40.6 | 33–88 |
| WR | passTouchdowns | 2–3 | 0.2–0.3 | 1–1 |
| WR | interceptionsThrown | 0–2 | 0–0.2 | 0–1 |
| WR | rushYards | 2036–2799 | 90–117.4 | 127–365 |
| WR | rushTouchdowns | 13–24 | 1–1.9 | 1–8 |
| WR | receptions | 5977–6758 | 103–111.4 | 127–145 |
| WR | receivingYards | 75649–84359 | 1296.3–1451.3 | 1708–1947 |
| WR | receivingTouchdowns | 452–537 | 9.6–11.4 | 13–17 |
| WR | kickReturnYards+puntReturnYards | 14482–37283 | 638.6–1403.1 | 830–1986 |
| WR | kickReturnTouchdowns+puntReturnTouchdowns | 3–15 | 0.3–1.5 | 1–2 |
| WR | passTwoPointConversions+rushTwoPointConversions+receivingTwoPointConversions | 22–28 | 1.1–1.4 | 2–3 |
| WR | fumblesLost | 50–79 | 1.5–2.3 | 2–3 |
| TE | passYards | 21–978 | 2.1–97.8 | 21–978 |
| TE | passTouchdowns | 0–4 | 0–0.4 | 0–4 |
| TE | interceptionsThrown | 0–6 | 0–0.6 | 0–5 |
| TE | rushYards | 286–654 | 28.5–65.4 | 114–575 |
| TE | rushTouchdowns | 4–11 | 0.4–1.1 | 1–7 |
| TE | receptions | 2511–2867 | 71.1–83.2 | 107–126 |
| TE | receivingYards | 26391–29073 | 788.9–907.5 | 1020–1361 |
| TE | receivingTouchdowns | 174–230 | 6–7.7 | 9–12 |
| TE | kickReturnYards+puntReturnYards | 0–309 | 0–27 | 0–69 |
| TE | kickReturnTouchdowns+puntReturnTouchdowns | 0–0 | 0–0 | 0–0 |
| TE | passTwoPointConversions+rushTwoPointConversions+receivingTwoPointConversions | 8–19 | 0.8–1.2 | 1–2 |
| TE | fumblesLost | 13–20 | 1–1.4 | 1–3 |
| K | fgMade0To19 | 1–4 | 0.1–0.4 | 1–2 |
| K | fgMade20To29 | 202–238 | 8.5–10.1 | 10–15 |
| K | fgMade30To39 | 265–294 | 10.8–11.9 | 13–16 |
| K | fgMade40To49 | 218–264 | 8.9–11.1 | 13–16 |
| K | fgMade50To59+fgMade60Plus | 120–195 | 6.7–10.1 | 9–14 |
| K | xpMade | 1121–1210 | 43.6–47.7 | 51–64 |

From the repo root, run this block with the project's Node version. It reads this file, simulates in memory and prints a comparison without replacing saved games or writing to DuckDB. Redirect stdout to a separate file per trial to compare runs. The unmodified reference commit passed **132/162** strict checks (QB 28, RB 27, WR 28, TE 33, K 16). This is a reproducibility check, not a target to optimize at the expense of important metrics.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadSeasonData, simulateSeason } from './src/game-simulation.ts'
const read = path => readFileSync(path, 'utf8')
const data = loadSeasonData()
const positions = new Map(JSON.parse(read('data/players.json')).map(p => [p.player_id, p.detailed_position]))
const rows = read('docs/design/CALIBRATION.md').split('\n')
  .filter(line => /^\| (QB|RB|WR|TE|K) \| [a-zA-Z0-9+]+ \| [0-9-]/.test(line))
  .map(line => {
    const [position, metric, ...limits] = line.slice(1,-1).split('|').map(s => s.trim())
    assert.equal(limits.length, 3)
    return { position, metric, fields: metric.split('+'), sums: [0,0,0],
      ranges: limits.map(pair => pair.split('–').map(Number)) }
  })
assert.equal(new Set(rows.map(r => r.position + '/' + r.metric)).size, 54)
const seasons = 20
for (let seed = 1; seed <= seasons; seed++) {
  const games = simulateSeason({data, seed, settings: {leagueId: 'DEFAULT'}})
  assert.equal(games.length, 272)
  const byPosition = Map.groupBy(games.flatMap(g => g.stats.players), p => positions.get(p.playerId))
  for (const row of rows) {
    const totals = new Map()
    for (const p of byPosition.get(row.position)) {
      const value = row.fields.reduce((sum, field) => sum + p[field], 0)
      assert.ok(Number.isFinite(value), row.metric)
      totals.set(p.playerId, (totals.get(p.playerId) ?? 0) + value)
    }
    const ranked = [...totals.values()].sort((a,b) => b-a)
    assert.ok(ranked.length >= 10)
    row.sums[0] += ranked.reduce((a,b) => a+b, 0)
    row.sums[1] += ranked.slice(0,10).reduce((a,b) => a+b, 0)
    row.sums[2] += ranked[0]
  }
}
const passed = {QB:0, RB:0, WR:0, TE:0, K:0}
console.log('Position Metric Level Clash Low High Result')
for (const r of rows) {
  r.ranges.forEach(([low,high], i) => {
    assert.ok(low <= high)
    const value = r.sums[i] / (seasons * (i === 1 ? 10 : 1))
    const ok = value >= low && value <= high
    if (ok) passed[r.position]++
    console.log(r.position, r.metric, ['aggregate','top10','leader'][i], value, low, high, ok ? 'in' : 'out')
  })
}
console.log(passed, Object.values(passed).reduce((a,b) => a+b, 0), 'of 162')
JS
```

## Verify and hand off

- Check the changed behavior directly with controlled draws in `test/action-generator.test.ts`, play decisions in `test/play-sheet.test.ts` or lineup selection in `test/personnel.test.ts`. Keep test scenarios intact when updating seeds. Use `npm run sim:ot-seed` for the overtime fixture.
- For a credit discrepancy, start at `src/game-stats.ts` → `calculateGameStats`, `calculateMetrics`, `returnFamilies` and `calculateAdvancementStats`. Compare `sql/stats/credits/` (offensive, return, kicking and team advancement SQL) and check `src/game-files.ts` through `test/season.test.ts`. Keep TypeScript, SQL and JSON consistent. A coefficient-only change normally leaves `src/game-stat-metrics.ts`, stored fields and scoring formulas alone.
- For a new Event branch, check [Play Types](PLAY-TYPES.md), `src/event-interpretation/action.ts`, `src/play-type-checks.ts`, `test/support/game-fixtures.ts` and `test/play-types-storage.test.ts`. Validate the original Play and any continuation together.
- Update [Random Draws](RANDOM-DRAWS.md) and this guide when controls move. Follow [AGENTS.md](../../AGENTS.md) for test tiers. Run `npm run check:fast`. The pre-push hook runs the full suite. Run `npm run check` manually only when requested.
- Report the commit, settings, seeds, before/after values, NFL ranges, strict pass counts, material trade-offs and tests run. Distinguish trial results from implemented results. Keep experimental outputs separate from saved league data.

## Appendix: Revision History

| Version | Date | Summary of Changes |
| --- | --- | --- |
| 1.0 | 2026/12/15 | Document the 2021–2025 benchmark, position and scenario controls, three comparison levels and verification workflow. |
