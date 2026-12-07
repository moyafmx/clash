# Player gate root-cause check

Run 2026-12-06 against `local-only/nonstop.duckdb` (read-only): DEFAULT holds the 272 legacy Games and SIM1 the 272 simulated with seed 1. Seed 7 comes from a Season simulated outside the database at `3f3139c`. Only the five failing metrics are covered, with the floors from "Calibration" in the spec.

## Totals by position: the work matches

| Position | Metric | Legacy | Clash | Difference |
|---|---|---|---|---|
| RB | rush yards | 54,049 | 53,890 | 0% |
| TE | receptions | 2,994 | 3,014 | +1% |
| TE | targets | 4,825 | 4,778 | −1% |
| WR | receiving yards | 68,148 | 67,799 | −1% |
| WR | receptions | 5,539 | 5,645 | +2% |

| Position | Metric | Teams within 30% | Judged Players within 30% | Judged |
|---|---|---|---|---|
| RB | rush yards | 97% | 68% | 73 |
| TE | receptions | 94% | 69% | 42 |
| TE | targets | 94% | 73% | 60 |
| WR | receiving yards | 91% | 72% | 57 |
| WR | receptions | 94% | 67% | 100 |

Each position's league and Team totals match legacy. The misses come from how a Team's work is split among its Players. A Team uses as many Players at each position as legacy does (for example 5.5 against 5.6 WRs), and its top Player's share is about 3 points higher than legacy's.

## Seed noise

Share of judged Players within 30%:

| Position | Metric | Seed 1 vs legacy | Seed 7 vs legacy | Seed 7 vs seed 1 |
|---|---|---|---|---|
| RB | rush yards | 68% | 66% | 75% |
| TE | receptions | 69% | 74% | 76% |
| TE | targets | 73% | 68% | 85% |
| WR | receiving yards | 72% | 86% | 91% |
| WR | receptions | 67% | 77% | 78% |

Clash against itself reaches only 75% to 91%. That is below the gate's 80% for RB rush yards, TE receptions and WR receptions, so with these floors the gate fails on seed noise alone. The floors were measured at P5 and P8, and seed noise has grown since (P9 fouls are the likely cause; that is inferred, not measured).

## Gate misses by Weeks used (seed 1)

| Pattern | Misses | Share |
|---|---|---|
| Used in the same Weeks, with different volume per Game | 74 | 73% |
| Used in at least 3 fewer Weeks in Clash (backups legacy played) | 21 | 21% |
| Used in at least 3 fewer Weeks in legacy (missed Games) | 6 | 6% |

## Conclusion

The claimed root cause is plausible but only partly right:
- **Who plays is the cause, not how much work a position gets.** Each position's totals match legacy within 2%, so the "second TEs drawing more targets" cause is not supported.
- **Seed noise is a second cause, about as large.** Two Clash seeds alone fall below 80% for three of the five metrics. Legacy is itself one sampled Season.
- **Depth order and injury replacements together explain at least 21% of misses.** These are Players legacy used in more Weeks, such as Joe Flacco replacing Joe Burrow. The remaining 73% mix depth order within the starters with seed noise, and this check cannot separate them.
