# Fantasy Player Game Stats

On main at 192f6ca. Glossary updated. Preserve pre-existing changes in docs/agents/issue-tracker.md and scripts/check-docs.ts.

Approved scope adds 14 Player fields and removes both 50+ FG fields. Split makes and attempts at 60. Count successful conversions by role, pick sixes thrown and 40+ yard passing, rushing and receiving TDs. Receiving remains Player-only. Keep Team conversion totals unduplicated. Sync TypeScript, SQL, JSON, applicable ranks, docs and tests. Exclude fantasy points and defensive changes.

Count offensive teammate returns, signed yards and exclusive TDs, no longest. Stop at opponent possession. Gains to scrimmage reduce original losses including sack losses. Self-recovery continues original credit except a passer recovering and crossing scrimmage becomes a runner. Keep total yards as rushing plus net passing.

All six tickets approved, implemented and resolved together. Eight new Rank Metrics and Allowed twins. Non-QB passers accepted for interceptions. No simulation selection changes.

Static checks, JSON contract and targeted DuckDB tests passed on the implementation working tree. The baseline subprocess failures were sandbox EPERM errors. All seven agent checks passed with subprocess access. The commit hook runs npm run check:fast. No push requested.
