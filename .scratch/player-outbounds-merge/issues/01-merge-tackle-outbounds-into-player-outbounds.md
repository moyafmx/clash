# 01: Merge tackleOutbounds into playerOutbounds

**What to build:** Remove `tackleOutbounds`. Every action that ends with the ball carrier going out of bounds uses `playerOutbounds`, defined as the carrier going out of bounds with no recorded tackler: the carrier is Main Player, there is no Related Player, and Event Yards is null. A real-life push out of bounds is still recorded as `playerOutbounds`; no defender is credited. Named tackles, tackle assists, tackles for loss, and safety credit come only from `tackleInbounds`.

Rationale: the two Events were never meant to be separate. The 272 translated games contain no `tackleOutbounds`, so no stored data or statistics change.

**Blocked by:** None (can start immediately)

**Status:** wontfix

- [ ] The Play Types design document no longer lists `tackleOutbounds`; every Play Type's endings are `tackleInbounds`, `playerOutbounds`, and `touchdown` where applicable, and `playerOutbounds` is defined as above. Branch tables drop the `tackleOutbounds` rows.
- [ ] The validator rejects `tackleOutbounds` and accepts `playerOutbounds` with no Related Player and no preceding `tackleAssist`.
- [ ] TypeScript and SQL statistics credit tackles, assists, tackles for loss, and safeties only from `tackleInbounds`, and agree.
- [ ] Tests that used `tackleOutbounds` use `playerOutbounds` or `tackleInbounds` as fits their purpose, and a test shows `tackleOutbounds` is rejected.
- [ ] `npm run check` and `npm run db:validate` pass, and the 272 loaded games are unchanged.

## Comments

- 2026-12-03: Removed `tackleOutbounds`; `playerOutbounds` is the only out-of-bounds ending and records no tackler. The validator, TypeScript statistics, and SQL credit tackles, assists, tackles for loss, and safeties only from `tackleInbounds`. Play Types 0.67 adds an Out-of-bounds endings rule and drops 17 table rows (documented branches 91 → 79); Metric Reference 0.14 updated. The glossary now lists `tackleOutbounds` under _Avoid_, so `npm run check:docs` rejects the name anywhere in code or current docs.
- Verification: `npm run check` passed (224 tests, including a new test that `playerOutbounds` rejects a tackler and the old name is rejected). `npm run db:validate` passed on the 272 loaded games; they contain no `tackleOutbounds`, so no data or statistics changed and no rebuild was needed.
- 2026-12-03: Reverted before commit; status set to wontfix. Recording every out-of-bounds ending without a tackler would undercount tackles: in the 272 translated games, 2,945 of about 30,500 carrier endings (~10%) are `playerOutbounds`, and NFL scorers usually credit a tackle on a forced exit. The owner will revisit the three defensive-credit gaps (push-out tackles, half sacks, passes defended and QB hits) before deciding how out-of-bounds endings should work.
