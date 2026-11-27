# Clash logical data model

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.12        | Draft  | 2026/11/26   |

This model defines Teams, Games, and Players, following the [conceptual model](./CONCEPTUAL-MODEL.md) and the [Clash glossary](../../GLOSSARY.md). Drives, Plays, Events, Game States, and the remaining details of Teams and Players are deferred.

## Database portability

The database engine can be switched between database management systems. The initial implementation uses DuckDB 2.0. Use ANSI SQL as the default. If an implementation requires a specific SQL dialect, prefer PostgreSQL over other dialects.

Each property defined by an entity has a distinct name across entities. References may reuse the name of the identity they reference, such as `teamId`. SQL and JSON use snake-case equivalents of the TypeScript property names.

## Naming and mapping

Tables use star-schema naming: each table name is `dim_` or `fact_` plus the snake_case plural of its TypeScript type. Where star-schema convention would make stored data harder to read, legibility wins ([ADR-0001](../adr/0001-legibility-over-star-schema-purity.md)).

| Entity | TypeScript type | Table | JSON rows |
| --- | --- | --- | --- |
| Team | `Team` | `dim_teams` | `data/teams.json` |
| Player | `Player` | `dim_players` | `data/players.json` |
| Game | `Game` | `dim_games` | `data/games.json` |

`dim_teams`, `dim_players`, and `dim_games` are fixed dimension tables: they are loaded only from their JSON rows by a database rebuild, and the engine reads them but never writes to them. Change their data by editing the JSON rows and rebuilding.

The SQL examples below use PostgreSQL-specific syntax where noted. They describe the data constraints and are not a guarantee that every engine enforces them identically. Verify the constraints on the selected database engine.

## TypeScript

```ts
type TeamId = string & { readonly __brand: "TeamId" };
type TeamCode = string & { readonly __brand: "TeamCode" };
type GameId = string & { readonly __brand: "GameId" };
type SeasonId = string & { readonly __brand: "SeasonId" };
type Week = number & { readonly __brand: "Week" };

interface Team {
  teamId: TeamId;
  teamCode: TeamCode;
  teamName: string;
  region: string;
}

interface Game {
  gameId: GameId;
  seasonId: SeasonId;
  week: Week;
  homeTeamId: TeamId;
  awayTeamId: TeamId;
}
```

The branded types are strings at runtime but cannot be interchanged in TypeScript. Application code assigns IDs and validates values before treating them as branded types. External JSON and database rows must be validated at the boundary. The interfaces alone do not enforce that a game's team IDs differ or refer to existing teams, or that a Team plays at most one Game per Week.

- `TeamId`: two or three uppercase letters, such as `CLE` or `NE`, abbreviating the NFL Team the Team is modeled after. It is the primary key, and every reference to a Team uses it ([ADR-0002](../adr/0002-natural-key-for-teams.md)). Team IDs do not change, including when a franchise relocates. This slice has no separate NFL Team ID.
- `TeamCode`: `tm01` through `tm32`. It is required and unique, but nothing references it. Team codes do not change.
- `GameId`: `gm0001` through `gm9999`. The format must change if more IDs are needed.
- `SeasonId`: 1 to 20 characters of uppercase letters, digits, and hyphens, starting with a letter or digit, such as `2026`, `TEST`, or `2026-TEST`. A Season modeled after an NFL Season uses its four-digit starting year; nothing checks that a numeric value is a real year. Season is not yet an entity: `seasonId` is a required Game attribute with no Season table behind it. It is named as an identity so that it can become a reference without a rename when a Season table is added.
- `Week`: a required integer from 1 to 18, the same range for every Season. Only regular-season Weeks are modeled.

Within a Season, a Team plays at most one Game per Week, whether home or away. The application checks this across a set of Games with `checkOneGamePerTeamPerWeek` before loading them.

`teamName` is the Team name without the geographic region, such as `Chiefs`. `region` is its geographic name, such as `Kansas City`. Both are required strings with at least one non-whitespace character. Remove leading and trailing whitespace before storing either value. Team names are unique when their lowercase forms are compared; regions need not be unique. Neither field has a specified maximum length.

The dataset is expected to contain 32 teams, but the model does not require every team row to exist at all times. The valid Team Code range limits the dataset to at most 32 Teams.

### Player

```ts
type PlayerId = string & { readonly __brand: "PlayerId" };
type BaseRating = number & { readonly __brand: "BaseRating" };
type PlayerAge = number & { readonly __brand: "PlayerAge" };

type PlayerPosition =
  | { position: "QB"; detailedPosition: "QB"; playerUnit: "offense" }
  | { position: "RB"; detailedPosition: "RB"; playerUnit: "offense" }
  | { position: "WR"; detailedPosition: "WR"; playerUnit: "offense" }
  | { position: "TE"; detailedPosition: "TE"; playerUnit: "offense" }
  | { position: "OL"; detailedPosition: "LT" | "LG" | "C" | "RG" | "RT"; playerUnit: "offense" }
  | { position: "OL"; detailedPosition: "LS"; playerUnit: "kicking" }
  | { position: "DL"; detailedPosition: "DE" | "DT" | "NT"; playerUnit: "defense" }
  | { position: "DP"; detailedPosition: "LB" | "CB" | "FS" | "SS"; playerUnit: "defense" }
  | { position: "K"; detailedPosition: "K" | "P"; playerUnit: "kicking" };

interface BaseRatings {
  hgt: BaseRating;
  stre: BaseRating;
  spd: BaseRating;
  endu: BaseRating;
  thv: BaseRating;
  thp: BaseRating;
  tha: BaseRating;
  bsc: BaseRating;
  elu: BaseRating;
  rtr: BaseRating;
  hnd: BaseRating;
  rbk: BaseRating;
  pbk: BaseRating;
  pcv: BaseRating;
  tck: BaseRating;
  prs: BaseRating;
  rns: BaseRating;
  kpw: BaseRating;
  kac: BaseRating;
  ppw: BaseRating;
  pac: BaseRating;
}

interface PlayerFields {
  playerId: PlayerId;
  playerName: string;
  teamId: TeamId;
  age: PlayerAge;
  injuryStatus: "healthy" | "injured";
  baseRatings: BaseRatings;
}

type Player = PlayerFields & PlayerPosition;
```

`Player` combines common fields with a union of valid position combinations, so TypeScript can reject conflicting combinations. `position` is the default simplified position; `detailedPosition` determines both it and `playerUnit`. A long snapper is `OL` / `LS` / `kicking`. Returner roles are not modeled.

`PlayerId` is `pl1000` through `pl9999` and stays with the Player when their team changes. `teamId` refers to the current team; transfer history is outside this slice. `playerName` is required and must contain a non-whitespace character. Player names need not be unique; a Player name is not a guaranteed unique identifier for an NFL Player. The initial model has no separate NFL Player ID.

Each of the 21 Base Ratings, including `hgt`, is a required integer from 0 to 100. `hgt` is a rating, not a height measurement. Age is a nonnegative whole number. Validate IDs, ages, ratings, names, and position combinations at data boundaries. The selected database engine may limit the range of its integer type. Values written to it must fit that range; no domain-specific upper age limit is defined.

## SQL schema examples

These examples use PostgreSQL syntax for regular-expression checks. Their constraints express the logical model; use ANSI SQL where possible and verify the implementation on DuckDB. DuckDB does not enforce the length specified in `VARCHAR(n)`, so the implementation must enforce length limits separately. DuckDB 2.0 treats `~` as a partial match, as PostgreSQL does, so these checks behave as written; DuckDB 1.5 treated it as a full-string match. The implementation uses the ANSI `SIMILAR TO` operator with full-string patterns instead of `~`.

```sql
CREATE TABLE dim_teams (
    team_id varchar(3) PRIMARY KEY,
    team_code varchar(4) NOT NULL UNIQUE,
    team_name varchar NOT NULL,
    region varchar NOT NULL,
    CONSTRAINT dim_teams_team_id_format
        CHECK (team_id ~ '^[A-Z]{2,3}$'),
    CONSTRAINT dim_teams_team_code_format
        CHECK (team_code ~ '^tm(0[1-9]|[12][0-9]|3[0-2])$')
);

CREATE TABLE dim_games (
    game_id varchar(6) PRIMARY KEY,
    season_id varchar(20) NOT NULL,
    week integer NOT NULL,
    home_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    away_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    CONSTRAINT dim_games_game_id_format
        CHECK (game_id ~ '^gm[0-9]{4}$' AND game_id <> 'gm0000'),
    CONSTRAINT dim_games_season_id_format
        CHECK (season_id ~ '^[A-Z0-9][A-Z0-9-]{0,19}$'),
    CONSTRAINT dim_games_week_range
        CHECK (week BETWEEN 1 AND 18),
    CONSTRAINT dim_games_distinct_teams
        CHECK (home_team_id <> away_team_id),
    CONSTRAINT dim_games_one_home_game_per_week
        UNIQUE (season_id, week, home_team_id),
    CONSTRAINT dim_games_one_away_game_per_week
        UNIQUE (season_id, week, away_team_id)
);
```

The two unique constraints enforce the one-Game-per-Week rule only in part: they reject a Team playing two home Games, or two away Games, in the same Week of a Season, but not a Team that is home in one Game and away in another. Catching that in SQL alone needs a trigger or a table with one row per Team per Game, so the application check covers it instead. The `season_id` pattern limits its length, because DuckDB does not enforce `varchar(20)`.

The Team SQL example defines the new columns but does not enforce their nonblank, whitespace normalization, or lowercase name uniqueness rules. The implementation enforces these rules in DuckDB, using a PostgreSQL-compatible unique index on `LOWER(team_name)` as an exception to the ANSI SQL preference.

Primary keys reject duplicate IDs. Foreign keys reject references to missing teams and prevent deleting or changing a team ID while it is referenced. If an ID allocation collides, the insert fails; the application is responsible for choosing another available ID. The database does not generate IDs or require exactly 32 team rows.

### Players

```sql
CREATE TABLE dim_players (
    player_id varchar(6) PRIMARY KEY,
    player_name varchar(60) NOT NULL,
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    age integer NOT NULL CHECK (age >= 0),
    position varchar(2) NOT NULL,
    detailed_position varchar(2) NOT NULL,
    player_unit varchar(7) NOT NULL,
    injury_status varchar(7) NOT NULL CHECK (injury_status IN ('healthy', 'injured')),
    hgt integer NOT NULL CHECK (hgt BETWEEN 0 AND 100),
    stre integer NOT NULL CHECK (stre BETWEEN 0 AND 100),
    spd integer NOT NULL CHECK (spd BETWEEN 0 AND 100),
    endu integer NOT NULL CHECK (endu BETWEEN 0 AND 100),
    thv integer NOT NULL CHECK (thv BETWEEN 0 AND 100),
    thp integer NOT NULL CHECK (thp BETWEEN 0 AND 100),
    tha integer NOT NULL CHECK (tha BETWEEN 0 AND 100),
    bsc integer NOT NULL CHECK (bsc BETWEEN 0 AND 100),
    elu integer NOT NULL CHECK (elu BETWEEN 0 AND 100),
    rtr integer NOT NULL CHECK (rtr BETWEEN 0 AND 100),
    hnd integer NOT NULL CHECK (hnd BETWEEN 0 AND 100),
    rbk integer NOT NULL CHECK (rbk BETWEEN 0 AND 100),
    pbk integer NOT NULL CHECK (pbk BETWEEN 0 AND 100),
    pcv integer NOT NULL CHECK (pcv BETWEEN 0 AND 100),
    tck integer NOT NULL CHECK (tck BETWEEN 0 AND 100),
    prs integer NOT NULL CHECK (prs BETWEEN 0 AND 100),
    rns integer NOT NULL CHECK (rns BETWEEN 0 AND 100),
    kpw integer NOT NULL CHECK (kpw BETWEEN 0 AND 100),
    kac integer NOT NULL CHECK (kac BETWEEN 0 AND 100),
    ppw integer NOT NULL CHECK (ppw BETWEEN 0 AND 100),
    pac integer NOT NULL CHECK (pac BETWEEN 0 AND 100),
    CONSTRAINT dim_players_player_id_format CHECK (player_id ~ '^pl[1-9][0-9]{3}$'),
    CONSTRAINT dim_players_name_not_blank CHECK (player_name ~ '[^[:space:]]'),
    CONSTRAINT dim_players_position_combination CHECK (
        (player_unit = 'offense' AND position = detailed_position AND position IN ('QB', 'RB', 'WR', 'TE')) OR
        (player_unit = 'offense' AND position = 'OL' AND detailed_position IN ('LT', 'LG', 'C', 'RG', 'RT')) OR
        (player_unit = 'kicking' AND position = 'OL' AND detailed_position = 'LS') OR
        (player_unit = 'defense' AND position = 'DL' AND detailed_position IN ('DE', 'DT', 'NT')) OR
        (player_unit = 'defense' AND position = 'DP' AND detailed_position IN ('LB', 'CB', 'FS', 'SS')) OR
        (player_unit = 'kicking' AND position = 'K' AND detailed_position IN ('K', 'P'))
    )
);
```

The foreign key points to the Player's current team and prevents deleting or changing a referenced team ID. The application assigns Player IDs; the primary key rejects collisions. `player_name` allows at most 60 characters, and is not unique. Each rating is required and constrained independently.

## JSON

Each object represents one SQL row. JSON field names match SQL column names; mapping to and from TypeScript uses the corresponding camel-case names. Team records are referenced by `team_id`, not embedded in a Game.

Example Team rows:

```json
{"team_id": "CLE", "team_code": "tm01", "team_name": "Browns", "region": "Cleveland"}
```

```json
{"team_id": "NE", "team_code": "tm02", "team_name": "Patriots", "region": "New England"}
```

Example Game row referring to those Teams:

```json
{"game_id": "gm0001", "season_id": "2026", "week": 1, "home_team_id": "CLE", "away_team_id": "NE"}
```

Team and Game JSON values are strings, except `week`, which is an integer; `season_id` is a string even when it looks like a year. Validating an individual JSON object can check its fields and formats; uniqueness and the existence of referenced team rows depend on the database context.

### Player row

The 21 ratings are top-level SQL columns and JSON fields. The application groups them into `baseRatings` when mapping the row to TypeScript.

```json
{
  "player_id": "pl1000",
  "player_name": "Example Player",
  "team_id": "CLE",
  "age": 25,
  "position": "OL",
  "detailed_position": "LS",
  "player_unit": "kicking",
  "injury_status": "healthy",
  "hgt": 50,
  "stre": 50,
  "spd": 50,
  "endu": 50,
  "thv": 50,
  "thp": 50,
  "tha": 50,
  "bsc": 50,
  "elu": 50,
  "rtr": 50,
  "hnd": 50,
  "rbk": 50,
  "pbk": 50,
  "pcv": 50,
  "tck": 50,
  "prs": 50,
  "rns": 50,
  "kpw": 50,
  "kac": 50,
  "ppw": 50,
  "pac": 50
}
```

## Appendix: Revision History

| Version | Date       | Summary of Changes                                           |
| ------- | ---------- | ------------------------------------------------------------ |
| 0.12    | 2026/11/26 | `dim_games` is a fixed dimension table loaded from `data/games.json`, which holds the 2026 Season schedule. |
| 0.11    | 2026/11/26 | Game gets `seasonId` and `week`; a Team plays at most one Game per Week of a Season. |
| 0.10    | 2026/11/26 | `dim_teams` and `dim_players` are fixed dimension tables, loaded only from their JSON rows. |
| 0.9     | 2026/11/26 | Implementation moves to DuckDB 2.0; update DuckDB behavior notes (`~` is now a partial match; `VARCHAR(n)` length is still not enforced). |
| 0.8     | 2026/11/25 | Rename Simulated Team to Team and SimGame to Game; `teamId` becomes the legible primary key and the former ID becomes `teamCode`; Game IDs use `gm`; tables use star-schema names. |
| 0.7     | 2026/11/25 | Use a repo-relative link to the glossary. |
| 0.6     | 2026/11/25 | Clarify Team name uniqueness by lowercase comparison. |
| 0.5     | 2026/11/25 | Give entity properties distinct names. |
| 0.4     | 2026/11/25 | Add Simulated Team name and geographic region. |
| 0.3     | 2026/11/25 | Clarify that Team short names do not change. |
| 0.2     | 2026/11/25 | Clarify database portability, SQL dialect preference, and initial DuckDB engine. |
| 0.1     | 2026/11/24 | Definition of initial entities: Teams, SimGames, and Players. |
|         |            |                                                              |
|         |            |                                                              |

