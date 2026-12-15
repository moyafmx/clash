# 05: Regenerate existing Game Files

**What to build:** Replace the original League schedule only after successful calibration.

**Blocked by:** 04

**Status:** resolved

- [x] Back up files and database and preserve unrelated Leagues
- [x] Verify Game counts, records, defensive credit and stored statistics

## Comments

Regenerated all 272 DEFAULT Games with their original schedule and seed 1 after calibration. Preserved the original Game Files and database under local-only/pre-blocked-kicks.p6nOyI. DEFAULT was the only stored League. Verified the staged and live databases, compared all 45 Recorded blocks to both Player and Team credits, and passed npm run db:validate.
