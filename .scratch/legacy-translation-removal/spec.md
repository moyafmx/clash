# Retire the legacy translation

Status: resolved

Blocked by: ../default-league-files/spec.md

## Goal

The legacy translation produced the 272 translated Games that seeded the first tests and benchmarked the first Clash simulation. That work is done. Remove the translator, its tests, and everything that depends on the translated Games from the tracked repository. Keep a browsable reference copy on the local machine, outside Git.

## Survey (2026-12-07, at a4ebde9)

### Translator (removed outright)

| Path | Lines | Role |
|---|---|---|
| `scripts/legacy-translation/translate-game.ts` | 1805 | Legacy rows to Game Files |
| `scripts/legacy-translation/legacy-corrections.ts` | 143 | Hand corrections to legacy Games |
| `scripts/legacy-translation/run-all.ts` | 210 | Batch run over all weeks |
| `test/translated-games.test.ts` | 240 | 1 DB test of Game File loading, 5 translator tests |

### Code that reads the translated Games (`scripts/translated-games.ts`, `TRANSLATED_GAMES`)

| Path | Use |
|---|---|
| `scripts/rebuild-db.ts` | `db:rebuild` reloads the translated Games into League `DEFAULT` |
| `scripts/calibration-report.ts` | `sim:calibrate` uses the translated Games as its default baseline |
| `test/game-files.test.ts` | Round-trip test on one translated Game File (skipped when absent) |

### Model and simulation choices made for the legacy data

| Path | Choice |
|---|---|
| `src/game-simulation/runoff.ts`, `game-loop.ts` | `clockBetweenPlays: 'legacy'` is the default; it matches the legacy Games' snap volume. `test/play-sheet.test.ts` compares it with `nfl` |
| `src/event-interpretation/penalties.ts` `checkPenaltyOutcomes` | Accepts `penaltiesOffset` with no flags ("unknown legacy offsetting"); tested in `test/rulebook-penalties.test.ts` |
| `scripts/rebuild-db.ts`, `scripts/simulate-season.ts` | League `DEFAULT` exists to hold the legacy Games; `simulate-season` refuses it. Tests `season-and-league`, `rows` use `DEFAULT` |

### Documentation

- `README.md` lines 27, 29: `sim:calibrate` against the legacy Games; `db:rebuild` loads them.
- `docs/agents/domain.md` line 35: rebuild reloads translated Games.
- `docs/design/LOGICAL-DATA-MODEL.md` line 375: "Legacy names represented" column of the Foul Name table.
- `src/action-generator/foul-table.ts` line 26, `src/game-files.ts` line 1: comments naming the translation.
- `docs/adr/0006-standalone-clock-plays.md` paragraph 3: the translator writes this format.
- `.scratch/legacy-translation-fixes`, `-fixes-2`, `-reload`: all resolved history.

### Not affected

`check-sources`, `check-docs`, `check-tests`, Biome and `tsconfig` match `scripts/**` by glob, so no config names the folder. No open ticket depends on the translation. Mentions of "legacy" in `test/model.test.ts` and `test/agent-checks.test.ts` are unrelated.

### Local data (already untracked, in `local-only/legacy-translation/`)

`legacy/` 956 MB raw input, `translated/` 135 MB Game Files, `reports/` 76 KB.

## Plan

Do ../default-league-files/spec.md first: it exports `DEFAULT`, fixes the 28 flagless offsets, and points `db:rebuild` at `local-only/leagues/DEFAULT/`.

1. **Archive (D1).** Copy `scripts/legacy-translation/` and `test/translated-games.test.ts` to `local-only/legacy-translation/code/`. Tag `HEAD` `legacy-translation-final` just before the removal commit.
2. **Remove the translator.** Delete the three scripts and the five translator tests in `test/translated-games.test.ts`. Move its Game File load test into a test file about Game Files, unless ../default-league-files/spec.md already did.
3. **Cut the readers.** `calibration-report.ts` per D3; `game-files.test.ts` per D4; then delete `scripts/translated-games.ts` once nothing imports it (`rebuild-db.ts` stops using it in ../default-league-files/spec.md).
4. **Model and simulation.** Rename the Clock mode per D5. Remove flagless offsetting per D6.
5. **Documentation.** `README.md`, `docs/agents/domain.md`, the comment in `src/game-files.ts`, the comment in `scripts/simulate-season.ts` about `DEFAULT`, D6's design-doc lines, D8b's column, and D8c's ADR.
6. **Verify.** `npm run check:fast`, then `npm run check`. Confirm `grep -riE "translat|legacy"` outside `.scratch/`, `local-only/` and `docs/adr/` returns only intended hits.
7. **Commit** on `main`, one commit per step or a single one, with this spec resolved and ADR-0009 in the last commit. Update the memory notes on the legacy translation and `db:rebuild`.
8. **Local cleanup (D9).** After a successful `db:rebuild` from `local-only/leagues/DEFAULT/`, delete `local-only/legacy-translation/translated/`.

## Decisions

- **D1 Archive. Decided 2026-12-07:** both. Tag the last commit that still has the translator (the parent of the removal commit) `legacy-translation-final`, and copy `scripts/legacy-translation/` and `test/translated-games.test.ts` to `local-only/legacy-translation/code/`.
- **D2 `db:rebuild`.** Superseded by D7.
- **D3 `sim:calibrate` baseline. Decided 2026-12-07:** drop the legacy baseline; the translated Game Files are not kept as a benchmark. `sim:calibrate` compares two simulated Seasons only, so `--baseline-seed` becomes required. Remove the legacy Game set loader and the "272 legacy Games" wording from the script header and README.
- **D4 Translated round-trip test. Decided 2026-12-07:** delete `a translated legacy Game File reads and writes back unchanged` from `test/game-files.test.ts`, with its `TRANSLATED_GAMES` and `existsSync` imports if unused. The simulated round-trip test stays.
- **D5 `legacy` Clock between Plays. Decided 2026-12-07:** keep the behaviour as the default and rename the mode `stopWhenOutbounds` (`ClockBetweenPlays = 'stopWhenOutbounds' | 'nfl'`), including `legacyStop`, comments in `runoff.ts` and `game-loop.ts`, and the `play-sheet` test. Simulated Games do not change. Note: neither mode stops the Clock after a kneel; `stopWhenOutbounds` charges a kneel a fixed 39 to 40 seconds of runoff, `nfl` the normal pace. Making kneels match the NFL in both modes is ../kneel-clock/spec.md; this spec does not wait for it.
- **D6 Flagless offsetting. Decided 2026-12-07:** remove the allowance; `penaltiesOffset` always follows two flags. A model change, approved by the user. Touches `checkPenaltyOutcomes` (the `flagCount === 0` branch accepts only no outcome) and its doc comment in `src/event-interpretation/penalties.ts`, the "unknown legacy offsetting" case in `test/rulebook-penalties.test.ts`, the lone `penaltiesOffset` row and the outcome list in `docs/design/PLAY-TYPES.md` (lines 597, 601), and "with or without flags" in `docs/design/RULEBOOK.md` line 107. Add a test that flagless offsetting is rejected. Confirm with `npm run check` that no simulated Game produces it.
- **D7 League `DEFAULT`. Decided 2026-12-07:** keep its 272 Games. Export the League as Game Files and have `db:rebuild` import them, with tests updated. Specified in ../default-league-files/spec.md, which must be resolved before this spec. This replaces D2: `db:rebuild` loads the seeds and the `DEFAULT` Game Files.
- **D8a History. Decided 2026-12-07:** leave ADR-0006 and the resolved `.scratch/legacy-translation-*` folders unchanged.
- **D8b Foul Name mapping. Decided 2026-12-07:** keep the mapping and rename the column in `docs/design/LOGICAL-DATA-MODEL.md` (line 374) from "Legacy names represented" to "Represented NFL Fouls". Reword rows that describe legacy data rather than an NFL foul ("Delay of game with named Player", "Too many men on the field with named Player", "Illegal formation with named Player", the capital S in "Illegal Substitution"). Change the comment in `src/action-generator/foul-table.ts` line 26 to refer to this mapping, not the legacy translation.
- **D8c ADR. Decided 2026-12-07:** add `docs/adr/0009-legacy-translation-retired.md`. Drafted 2026-12-07, uncommitted; it describes the finished state, so commit it with the last removal commit and correct it if the implementation differs.
- **D9 Local legacy data. Decided 2026-12-07:** delete `local-only/legacy-translation/translated/` (135 MB) only after `db:rebuild` from the exported `DEFAULT` Game Files has succeeded. Keep `legacy/` (raw input, 956 MB), `reports/`, and the archived `code/`.

## Comments

### 2026-12-07: done

- D1: `local-only/legacy-translation/code/` holds the three scripts, `scripts/translated-games.ts`, and `test/translated-games.test.ts` as of `a4ebde9`. Annotated tag `legacy-translation-final` on `72d0dc7`, the last commit with the translator (not pushed).
- Removed `scripts/legacy-translation/`, `scripts/translated-games.ts`, and `test/translated-games.test.ts` (its Game File load test moved to `test/league-games.test.ts` in ../default-league-files/spec.md).
- D3: `sim:calibrate` requires `--baseline-seed` and exits with a message without it.
- D4: the translated round-trip test is deleted.
- D5: `ClockBetweenPlays = 'stopWhenOutbounds' | 'nfl'`; behaviour unchanged.
- D6: `checkPenaltyOutcomes` rejects flagless offsetting; the Rulebook test now expects the rejection. The survey missed two more places that allowed it, both changed: the `unknownOffset` option of `buildPenaltyGameFixture` (and its case in `test/play-types-storage.test.ts`), and sentences in `docs/design/LOGICAL-DATA-MODEL.md` (line 419) and `docs/design/CONCEPTUAL-MODEL.md` (line 94). Design docs bumped: Play Types 0.78, Rulebook 0.25, Logical Data Model 0.60, Conceptual Model 0.36.
- D8b: column renamed "Represented NFL Fouls"; four rows reworded; comment in `foul-table.ts` points to it. Also reworded comments in `src/game-files.ts`, `scripts/simulate-season.ts` and `scripts/calibration-report.ts`, and the `sim:calibrate` sentence in `README.md`.
- D8c: ADR-0009 committed with this change.

Verified: `npm run check:fast` passed; `npm run check` passed (449 tests); `npm run db:validate` passed on the rebuilt database (`DEFAULT` with the fixed offsets, `SIM1` seed 1); `npm run sim:sweep -- --seeds 4` gave 1088 Games, 0 failures, so the simulation does not produce flagless offsetting. Remaining hits for `legacy|translat` outside `.scratch/`, `local-only/` and `docs/adr/` are revision-history rows and unrelated test strings.
