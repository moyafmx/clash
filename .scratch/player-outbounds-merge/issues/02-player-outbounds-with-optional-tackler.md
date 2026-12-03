# 02: Player Outbounds with an optional tackler

**What to build:** Merge `tackleOutbounds` into `playerOutbounds`. `playerOutbounds` ends an action with the carrier out of bounds; its Related Player is the opponent who forced the exit, or none when the carrier stepped out unforced. A named push-out tackler receives the same tackle, assist, and tackle-for-loss credit as an inbounds tackle, as NFL scorers credit a push out of bounds. Safeties and sacks still require `tackleInbounds`.

Rationale: replaces ticket 01 (wontfix), which dropped push-out tackle credit. The legacy data records no out-of-bounds indicator and its 2,945 `playerOutbounds` have no tackler, so stored data and statistics do not change; the future generator can record credited push-outs.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Play Types lists `playerOutbounds` with an optional opposing tackler and no `tackleOutbounds` rows; the validator accepts a named opponent or none, allows a preceding `tackleAssist` only with a named tackler, and rejects an own-Team tackler.
- [x] TypeScript and SQL credit tackles, assists, and tackles for loss from named `playerOutbounds`, and agree; safeties follow only `tackleInbounds`.
- [x] The glossary lists `tackleOutbounds` under _Avoid_, so `npm run check:docs` rejects it.
- [x] `npm run check` and `npm run db:validate` pass with the 272 loaded games unchanged.

## Comments

- 2026-12-03: Implemented. Play Types 0.67 drops 17 `tackleOutbounds` table rows (documented branches 91 → 79); Metric Reference 0.15 credits named `playerOutbounds`. New tests cover the named, assisted, unforced, and own-Team cases and their TypeScript/SQL tackle credit. `npm run check` passes (221 tests); `npm run db:validate` passes on the unchanged 272 games, which contain no `tackleOutbounds` and no named `playerOutbounds`.
