# Generate passing actions (P5)

Status: resolved
Blocked by: 05

Spec: [game simulation plan](../spec.md), section "Generate passing actions (P5)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

2026-12-06. Done. The Team passing gates pass and the Player gates do not; the Player causes are tracked elsewhere.

- `src/action-generator/pass.ts` ports GameSim's pass. The order matches GameSim: a dropback fumble (3/4 of the fumble odds), then a sack, then a scramble through `generateRush`, then a throw. The throw keeps GameSim's single yardage draw (blocking against pass rush, RB short-pass factor, deep and speed big plays) and its separate completion and interception rolls, and an interception wins over a completion. Completions keep the Clock running 75% of the time.
- Clash differences:
  - A dropback fumble loses 2 to 10 yards, not GameSim's 1 to 10, as Clash requires.
  - Interception return fumbles are left out (well under 1% of returns), because a lost one needs a separate continuation Play.
  - Returns stop one yard short of a safety.
  - An interception in the end zone that is not run out is a touchback.
- The placeholder now passes 56% of the time, the legacy Season's dropback share, until P7's Play Sheet decides.
- `fumble()` takes the dropback loss as Event Yards.
- Calibration floors measured from seed spread (spec "Calibration"). Interceptions, touchdowns, and RB receiving yards are reported but not gated.

Evidence:
- `test/action-generator.test.ts` passes, extended to passes: 5,000 seeded actions in random situations, each in a documented Rush, Pass, Interception, or Fumble branch, each accepted by `adjudicatePlay`. Every main branch must appear, including sacks, interceptions, and dropback and completion fumbles. Scrambles started as passes are recorded as Rush.
- `npm run check:fast` passed: 430 tests, 307 passed, 123 DuckDB tests skipped, 0 failed.
- `npm run sim:sweep -- --seeds 10` prints `2720 Games, 0 failures`, median 12.6 ms per Game across workers.
- `calibration/p5.md`. Team pass attempts −21%, completions −22%, yards −23%, sacks −29%, interceptions −12%, rush attempts −13%, rush yards −11%, points −12%, all within 30%. The Player gates fail: QB pass yards 74% within the gate, WR receiving yards 61%, TE 15%. Target shares by receiver rank match legacy (22.4%, 17.8%, 14.5% for the top three against 22.6%, 18.5%, 14.7%). Who fills each rank differs (ticket 12, for example the legacy league lists CeeDee Lamb and George Pickens at TE), and there are about 20% fewer scrimmage Plays (P6 to P8).
- `calibration/p5-seed-spread.md`: seed 1 against seed 2 fails one gate, overtime Games.
- Single-threaded speed: 5.9 ms per Game at P4 and 7.2 ms at P5 (1.22x).
