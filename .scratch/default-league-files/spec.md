# Rebuild League DEFAULT from its own Game Files

Status: resolved

Source: decision D7 in ../legacy-translation-removal/spec.md. That spec cannot be resolved until this one is.

## Current state

League `DEFAULT` holds the 272 translated legacy Games (local database, 2026-12-07: `DEFAULT` 272 Games, `SIM1` 272 Games). `db:rebuild` (`scripts/rebuild-db.ts`) recreates them by loading the translator's output, `local-only/legacy-translation/translated/` (`TRANSLATED_GAMES` in `scripts/translated-games.ts`). Retiring the translation removes that source, so a rebuild would lose the League's Games.

## Proposed state

- Export League `DEFAULT` from the database as Game Files (`src/game-files.ts`: `toGameFile`, `writeGameFile`), one per Game, in the current format.
- `db:rebuild` imports those files into `DEFAULT` instead of the translated folder, so a rebuild preserves the League. It still loads the seeds first and fails without replacing the database if any Game does not load.
- Nothing in `db:rebuild` or its tests refers to the legacy translation.

## Decisions

1. **Flagless offsetting. Decided 2026-12-07:** fix the data. 28 Plays in 26 of the 272 Games end in `penaltiesOffset` with no flags, which decision D6 makes invalid. Before or during export, give each of these Plays one flag per Team, ahead of its `penaltiesOffset`. The legacy data does not name the fouls, so the agent chooses a plausible Foul Name for each Play, using unnamed Team fouls where no fouler is known. List every changed Play and its chosen fouls under Comments for the user to review. Keep all 272 Games.
2. **Where the files live. Decided 2026-12-07:** untracked, in `local-only/leagues/DEFAULT/` (about 135 MB). `db:rebuild` reads `DEFAULT` from there. Backing the folder up is the user's responsibility.
3. **The export tool. Decided 2026-12-07:** a one-off script run from outside the repo, not committed. It reads `DEFAULT` from `local-only/nonstop.duckdb`, applies the offsetting fixes, and writes the Game Files with `writeGameFile`. If a later model change breaks the files, the export is redone by hand.

## Acceptance

- `db:rebuild` from a clean `local-only/` (no `legacy-translation/` folder) restores `DEFAULT` with all 272 Games and their Game Stats; `npm run db:validate` passes.
- Tests updated: `test/season-and-league.test.ts` and `test/rows.test.ts` keep their `DEFAULT` expectations or change with the design; the Game File load test from `test/translated-games.test.ts` moves to `test/league-games.test.ts`; the translated round-trip test in `test/game-files.test.ts` is deleted (decision D4), not repointed.
- `README.md` and `docs/agents/domain.md` describe the new rebuild source.
- `npm run check` passes.

## Comments

### 2026-12-07: done

Exported League `DEFAULT` with a one-off script (kept, untracked, at `local-only/leagues/export-default.ts`). Before changing anything it confirmed that the database copy of all 272 Games equals the translator's Game Files. It wrote 272 Game Files (125 MB) to `local-only/leagues/DEFAULT/`, each passing `checkGameRecords`.

The legacy data had no offsetting Play with flags at all, so all 28 offsets were flagless. Each now has an offensive flag (Play Main Player) and a defensive flag (Play Related Player) after the snap, the order the simulation records; later Event IDs in the Game shift by two. Foulers are healthy Players of the right Team and position not already named in the Play, picked deterministically. Rule as approved: offense `holding`; defense `holding`, `passInterference` or `unnecessaryRoughness`. Two departures, for realism: the three Plays with no action (`deadBall`) are dead-ball fouls, so both flags are `unsportsmanlikeConduct`, as two personal fouls after the whistle would be; on the Punt, the kicking Team's holder is a TE.

| Game | Play | Action | Offense flag | Defense flag |
|---|---|---|---|---|
| gm0021 | 68 | run | HOU `holding` pl1865 (RT) | CIN `unnecessaryRoughness` pl1585 (LB) |
| gm0025 | 60 | pass | LAC `holding` pl4751 (LG) | LV `passInterference` pl1059 (CB) |
| gm0072 | 10 | run | TB `holding` pl1843 (RT) | DAL `holding` pl4509 (LB) |
| gm0075 | 66 | pass | BAL `holding` pl2253 (LT) | ATL `holding` pl4692 (CB) |
| gm0085 | 63 | deadBall | LAC `unsportsmanlikeConduct` pl2181 (WR) | KC `unsportsmanlikeConduct` pl4473 (CB) |
| gm0085 | 73 | deadBall | LAC `unsportsmanlikeConduct` pl2400 (WR) | KC `unsportsmanlikeConduct` pl1175 (CB) |
| gm0094 | 25 | pass | NYJ `holding` pl1603 (LT) | MIA `holding` pl2317 (CB) |
| gm0095 | 136 | pass | BAL `holding` pl1414 (LG) | CIN `holding` pl4383 (CB) |
| gm0100 | 175 | pass | CHI `holding` pl2132 (LT) | NE `holding` pl2041 (CB) |
| gm0104 | 19 | pass | TB `holding` pl1843 (RT) | CAR `passInterference` pl2405 (CB) |
| gm0112 | 149 | pass | CLE `holding` pl4714 (C) | PIT `holding` pl2410 (CB) |
| gm0118 | 10 | pass | GB `holding` pl4581 (LT) | CAR `passInterference` pl2405 (CB) |
| gm0135 | 88 | deadBall | SEA `unsportsmanlikeConduct` pl2226 (WR) | ARZ `unsportsmanlikeConduct` pl3221 (CB) |
| gm0143 | 59 | pass | LV `holding` pl4497 (LG) | SEA `holding` pl2151 (CB) |
| gm0147 | 157 | pass | MIN `holding` pl1178 (LG) | GB `passInterference` pl2324 (CB) |
| gm0150 | 54 | run | ARZ `holding` pl2157 (RG) | LAR `unnecessaryRoughness` pl4646 (LB) |
| gm0172 | 46 | pass | NE `holding` pl1387 (C) | LAC `holding` pl4482 (CB) |
| gm0172 | 141 | pass | NE `holding` pl1003 (LT) | LAC `holding` pl4483 (CB) |
| gm0175 | 152 | pass | MIN `holding` pl1593 (RG) | ATL `passInterference` pl4691 (CB) |
| gm0192 | 58 | pass | ARZ `holding` pl1723 (C) | PHI `passInterference` pl2416 (CB) |
| gm0202 | 115 | pass | PHI `holding` pl1748 (RT) | IND `passInterference` pl1809 (CB) |
| gm0208 | 26 | run | LAR `holding` pl1859 (LT) | SF `holding` pl1104 (DE) |
| gm0218 | 25 | run | ATL `holding` pl2136 (RT) | WSH `holding` pl1565 (LB) |
| gm0223 | 131 | pass | DAL `holding` pl1974 (RT) | LAR `holding` pl4642 (CB) |
| gm0228 | 135 | pass | PIT `holding` pl1538 (LT) | CAR `passInterference` pl1575 (CB) |
| gm0238 | 90 | pass | ATL `holding` pl1499 (LG) | TB `holding` pl5092 (CB) |
| gm0253 | 75 | pass | SEA `holding` pl1169 (LG) | CAR `holding` pl1970 (CB) |
| gm0269 | 47 | punt | ATL `holding` pl2307 (TE) | CAR `holding` pl2405 (CB) |

Code: `scripts/rebuild-db.ts` loads `local-only/leagues/DEFAULT` instead of the translated folder. New test `a rebuild reloads League DEFAULT from its Game Files` in `test/season-and-league.test.ts`; the seed-only rebuild test is unchanged. The Game File load test moved from `test/translated-games.test.ts` to `test/league-games.test.ts`. `README.md` and `docs/agents/domain.md` updated. `test/rows.test.ts` needed no change.

Verified: `npm run db:rebuild` reloaded 272 `DEFAULT` Games; `sim:season --league SIM1 --seed 1` restored `SIM1` (272 Games); `npm run db:validate` passed; `npm run check:fast` passed (329 tests, 126 DB tests skipped); `npm run check` passed (455 tests).

### 2026-12-07: moved to data/leagues/DEFAULT

At the user's request the Game Files moved from `local-only/leagues/DEFAULT/` to `data/leagues/DEFAULT/`, next to the seed files; `data/leagues/` is in `.gitignore` because the files are too large for GitHub. `db:rebuild`, `README.md`, `docs/agents/domain.md` and ADR-0009 point there. Both rebuild tests in `test/season-and-league.test.ts` now link only `sql/` and the three seed files, so they never read or write the real `data/leagues/`. The export script stays at `local-only/leagues/export-default.ts`, now writing to the new folder. Verified: `db:rebuild` reloaded 272 `DEFAULT` Games from `data/leagues/DEFAULT`; `SIM1` re-simulated with seed 1; `npm run db:validate` and `npm run check` (451 tests) passed.
