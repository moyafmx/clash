# Teams use a natural primary key, overriding star-schema convention

Tables follow star-schema naming (`dim_teams`, `dim_players`, `dim_games`), and star-schema convention would give `dim_teams` an opaque surrogate key. We decided instead that a Team's `teamId` is its legible NFL abbreviation (`CLE`, `NE`), which is the primary key and the value every reference holds. The former surrogate (`tm01`–`tm32`) is kept as a unique `teamCode` that nothing references. Following [ADR-0001](./0001-legibility-over-star-schema-purity.md), data legibility outweighs pure star-schema design here: rows such as a Player's `team_id = 'GB'` read without a join. Because Team IDs never change, a franchise relocation keeps its existing `teamId`.

## Considered Options

- **Surrogate primary key (`teamCode`), natural business key (`teamId`)**: the textbook star schema. Rejected because every foreign key would hold `tm07` rather than `GB`.
- **Natural primary key (`teamId`)**: chosen.
