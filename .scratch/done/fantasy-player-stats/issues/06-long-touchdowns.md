# 06: Track 40+ yard touchdowns

**What to build:** Count each qualifying Touchdown for the passer and receiver or the runner using the final credited distance.

**Blocked by:** 05 Track offensive fumble returns

**Status:** resolved

- [x] Increment passTouchdowns40Plus, receivingTouchdowns40Plus and rushTouchdowns40Plus alongside ordinary Touchdowns. Receiving stays Player-only.
- [x] Test 39, 40 and 41 yards, multiple qualifying scores, long non-scoring gains and nullified scores.
- [x] A 20-yard rush plus a 25-yard self-recovery score qualifies. A 35-yard completion followed by a teammate recovery score after five more yards earns no long passing or receiving credit. Exclude conversions and returns.
- [x] Verify TypeScript and SQL agree on recorded Plays, JSON round trips and schema validation. Update applicable Team Game Stats, Rank Metrics and Allowed twins, generated artifacts and documentation.
- [x] Add regression tests using validated Game fixtures and run `npm run check:fast`.

## Comments

Implemented the approved change to count each qualifying Touchdown for the passer and receiver or the runner using the final credited distance. Verified with targeted Game Stats tests, DuckDB round trips, representation checks and the pre-commit fast tier.
