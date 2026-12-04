# 01: Half sacks

**What to build:** Split a sack 0.5 / 0.5 when two defenders are equally responsible, as the NFL Guide for Statisticians does.

**Blocked by:** None

**Status:** wontfix

## Comments

- 2026-12-03: Won't fix: it adds complexity instead of removing it. The Events can already name two defenders on a sack (`sack → tackleAssist → tackleInbounds`), but splitting credit needs a new rule (or a new Event to tell a shared sack from an assisted one) and a decimal `sacks` column with a schema change. Each sack keeps crediting its single sacker with one full sack. Nothing is lost on the legacy data: the 272 games have 1,342 sacks, none with a `tackleAssist`, and every legacy sack stat is a whole 1.
