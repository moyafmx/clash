# Lay the scaffold (P1)

Status: resolved
Blocked by: 01

Spec: [game simulation plan](../spec.md), section "Lay the scaffold (P1)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

2026-12-06. Done.

- `scripts/check-sources.ts` rejects absolute, `file:`, and repository-escaping relative specifiers in static imports, re-exports, dynamic `import()`, and `import()` types across `src/`, `test/`, and `scripts/`. A probe test importing `/home/fmoya/arco/castelo/build/swe/flagship/gamesim/src/setup.ts` and `../../swe/flagship/gamesim/src/game.ts` failed `check:sources` with `imports must stay inside the Clash repository` (exit 1). The probe was then deleted and the check passed.
- `src/random.ts` adds `createRandom(seed)`: mulberry32 with `next`, `chance`, `int`, `uniform`, `truncGauss`, and weighted `choice`, written in Clash. `shuffle` waits for P9, which needs it.
- `src/game-simulation/recorder.ts` adds `GameRecorder`, moved from the `Recorder` class in `test/rulebook-game.test.ts`. The production recorder looks up the next-Play setup for the chosen Play Type itself. The test keeps a small adapter subclass for its `'rest'` shorthand and asserts that any setup it names is offered. Its test bodies are unchanged apart from `expireOvertime` becoming `expirePeriod`.
- Verification: `test/random.test.ts` (5 tests) and all 12 tests in `test/rulebook-game.test.ts`, including the DuckDB round trips, pass under `node --test`. `npm run check:fast` passed: 419 tests, 296 passed, 123 DuckDB tests skipped, 0 failed.
