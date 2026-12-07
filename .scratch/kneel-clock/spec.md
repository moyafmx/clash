# Kneel Clock behaviour that matches the NFL

Status: resolved

Source: found while planning ../legacy-translation-removal/spec.md (decision D5). Independent of that spec: neither waits for the other.

## Current state

The Rulebook keeps the Clock running after a kneel (`test/rulebook-scrimmage.test.ts`, the `snap → kneel` case). The time that then runs before the next snap depends on the Clock between Plays mode (`src/game-simulation/runoff.ts`):

| After a kneel | `stopWhenOutbounds` (was `legacy`) | `nfl` |
|---|---|---|
| Runoff before the next snap | fixed 39 to 40 s | normal pace 37 to 62 s, or 5 to 13 s when `hurryUp` applies |

The Play Sheet plans kneel-outs with its own figure: `SECONDS_PER_KNEEL = 42` and `SECONDS_PER_KNEEL_TIMEOUT = 2` in `src/play-sheet/play-type.ts`.

## Problem

- The two modes treat a kneel differently, although the mode choice is about out-of-bounds endings only.
- In `nfl` mode a kneel can draw hurry-up runoff (late in a half, in the opponent's half of the field). A team kneeling to run out the Clock does not hurry.
- The runoff the simulation charges and the 42 seconds the Play Sheet plans with are separate numbers that can disagree, so a planned kneel-out may not run out the Clock.

## Proposed state

A kneel is handled the same way in both modes, as it is in an NFL Game: the Clock keeps running and the kneeling Team uses as much time as it can before the next snap. Clash has one Clock and no play clock (between-Play time is the simulation's choice), so express "as much as it can" as a runoff in the simulation, not as a new Clock.

- Kneel runoff is mode-independent and never uses hurry-up timing.
- It stops at the Two-Minute Warning and at the end of the Period as any other runoff does. A timeout by the opponent still stops the Clock.
- The Play Sheet's kneel-out arithmetic and the simulation's kneel runoff come from one shared value, so a kneel-out it plans runs out the Clock in the simulated Game.
- Pick the runoff from NFL practice and the NFL Rulebook (Rule 4 timing, the 40-second play clock it implies). Record the source in a comment or ADR.

## Acceptance

- Tests: the same kneel gives the same runoff in both modes; a kneel late in a half inside the opponent's half gets no hurry-up runoff; a planned kneel-out ends the Period in a simulated Game.
- After the change, `stopWhenOutbounds` differs from `nfl` only after an out-of-bounds ending; update its doc comments to say so.
- `npm run check:fast` passes.

## Comments

### 2026-12-07: done

Source: NFL Rulebook Rule 4, Section 6: the 40-second play clock starts when a Play ends (NFL Video Rulebook, "Play Clock", operations.nfl.com/the-rules/nfl-video-rulebook/play-clock). A Team kneeling out the Clock lets it run down and snaps with 0 to 1 second left.

- `KNEEL_SECONDS` in `src/action-generator/rush.ts` (exported by `src/action-generator.ts`) is the one value: the action takes 1 to 2 seconds, then 39 to 40 run before the next snap. Before the change the action took 1 to 2 seconds too, so only the runoff and the planning changed.
- `src/game-simulation/runoff.ts`: after a kneel the Clock runs in both modes and loses `KNEEL_SECONDS.untilSnap`, never the hurry-up runoff. `runsBetweenPlays` is true after a kneel in both modes, so the opponent can stop the Clock with a timeout; before, `stopWhenOutbounds` reported a stopped Clock after a kneel and the opponent never called one. `stopWhenOutbounds` now differs from `nfl` only after an out-of-bounds ending.
- `src/play-sheet/play-type.ts`: the kneel-out plan uses the fewest seconds from `KNEEL_SECONDS` (40 a kneel with the Clock running, 1 when a timeout stops it), down from 42 and 2, so a planned kneel-out always runs out the Clock.
- Tests in `test/game-simulation.test.ts`: the same kneel gives the same runoff in both modes and no hurry-up late in a half inside the opponent's half (the same spot after a run does get the hurry-up); across 48 Games in each mode, a leader that starts kneeling in Q4 keeps the ball to End of Game. The Play Sheet timeout test now describes only the out-of-bounds case. No test of exact simulated results needed changing.

Verified: `npm run check:fast` and `npm run check` passed (451 tests); `npm run sim:sweep -- --seeds 4` gave 1088 Games, 0 failures. `SIM1` was re-simulated with seed 1 under the new timing and `npm run db:validate` passed.
