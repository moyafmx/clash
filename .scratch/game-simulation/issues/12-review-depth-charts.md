# Review derived Depth Charts against the legacy league

Status: ready-for-human
Blocked by: none

Not a blocker. The operator asked on 2026-12-06 for this review as a follow-up.

## Current state

P3 builds each Team's Depth Chart before the Game, in `src/personnel/depth-chart.ts`. Every healthy Player is listed at every Depth Position. Players whose own position is that Depth Position come first, then everyone else as fallbacks. Each group is ordered by position rating. GameSim never builds its own Depth Charts: they come stored in its legacy league file, and the code that would generate them is missing.

## What differs

The derived order matches the legacy league's stored starters for 366 of 416 Team and Depth Position pairs (88%). The other 50 are mostly the legacy league starting a Player from another position, for example:

- NE S. Legacy starts a CB rated 84 at S. Clash starts S Players rated 65 and 60.
- CIN TE. Legacy starts a WR rated 76 at TE.
- CIN LB. Legacy starts three DL Players at LB.
- PIT and BAL LB. Legacy starts a DL or S Player at LB.

Those Players get snaps and stats in the legacy Games but not in Clash. That can move Player-level calibration, mainly defensive and TE numbers.

## To decide

- Is the derived rule good enough, or should cross-position starters be allowed when their rating at the other position is clearly higher?
- Or should Clash store Depth Charts as seed data, which would need a new table, JSON file, and loader?

The measurement can be rerun by comparing each Team's top spots per Depth Position with `depth` in GameSim's league JSON, read as data only.

## Comments
