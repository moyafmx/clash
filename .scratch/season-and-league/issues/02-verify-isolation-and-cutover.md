# 02. Verify independent simulation and the seed-only cutover

Status: ready-for-agent
Blocked by: 01

Verify the parent spec’s end-to-end acceptance conditions in temporary DuckDB storage. Review the integrated implementation and execute the seed-only local cutover once the checks pass.

- [ ] Two Leagues can simulate the same Scheduled Game with distinct records.
- [ ] Retrying a Game retains its identity and does not affect the other League.
- [ ] Full project checks pass and the persistent rebuild starts from seed data.
