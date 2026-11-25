# Clash logical data model

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.1         | Draft  | 2026/11/24   |

This model defines Simulated Teams, SimGames, and Players, following the [conceptual model](./CONCEPTUAL-MODEL.md) and the [Clash glossary](/home/fmoya/arco/castelo/build/swe/clash/GLOSSARY.md). Drives, Plays, Events, Game States, and the remaining details of Simulated Teams and Players are deferred.

## TypeScript

```ts
type TeamId = string & { readonly __brand: "TeamId" };
type SimGameId = string & { readonly __brand: "SimGameId" };
type TeamShortName = string & { readonly __brand: "TeamShortName" };

interface SimTeam {
  teamId: TeamId;
  shortName: TeamShortName;
}

interface SimGame {
  simGameId: SimGameId;
  homeTeamId: TeamId;
  awayTeamId: TeamId;
}
```

The branded types are strings at runtime but cannot be interchanged in TypeScript. Application code assigns IDs and validates values before treating them as branded types. External JSON and database rows must be validated at the boundary. The interfaces alone do not enforce that a game's team IDs differ or refer to existing teams.

- `TeamId`: `tm01` through `tm32`. An ID stays with the team if its short name changes.
- `SimGameId`: `sg0001` through `sg9999`. The format must change if more IDs are needed.
- `TeamShortName`: two or three uppercase letters, such as `CLE` or `NE`. It identifies the NFL team the Simulated Team is modeled after; this slice has no separate NFL Team ID.

The dataset is expected to contain 32 teams, but the model does not require every team row to exist at all times. The valid Team ID range limits the available distinct IDs to 32.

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
  name: string;
  teamId: TeamId;
  age: PlayerAge;
  injuryStatus: "healthy" | "injured";
  baseRatings: BaseRatings;
}

type Player = PlayerFields & PlayerPosition;
```

`Player` combines common fields with a union of valid position combinations, so TypeScript can reject conflicting combinations. `position` is the default simplified position; `detailedPosition` determines both it and `playerUnit`. A long snapper is `OL` / `LS` / `kicking`. Returner roles are not modeled.

`PlayerId` is `pl1000` through `pl9999` and stays with the Player when their team changes. `teamId` refers to the current team; transfer history is outside this slice. A name is required and must contain a non-whitespace character. Names need not be unique; a name is not a guaranteed unique identifier for an NFL Player. The initial model has no separate NFL Player ID.

Each of the 21 Base Ratings, including `hgt`, is a required integer from 0 to 100. `hgt` is a rating, not a height measurement. Age is a nonnegative whole number. Validate IDs, ages, ratings, names, and position combinations at data boundaries. PostgreSQL's integer type has a finite range, so values written there must fit its range; no domain-specific upper age limit is defined.

## PostgreSQL

```sql
CREATE TABLE sim_teams (
    team_id varchar(4) PRIMARY KEY,
    short_name varchar(3) NOT NULL UNIQUE,
    CONSTRAINT sim_teams_team_id_format
        CHECK (team_id ~ '^tm(0[1-9]|[12][0-9]|3[0-2])$'),
    CONSTRAINT sim_teams_short_name_format
        CHECK (short_name ~ '^[A-Z]{2,3}$')
);

CREATE TABLE sim_games (
    sim_game_id varchar(6) PRIMARY KEY,
    home_team_id varchar(4) NOT NULL REFERENCES sim_teams (team_id),
    away_team_id varchar(4) NOT NULL REFERENCES sim_teams (team_id),
    CONSTRAINT sim_games_sim_game_id_format
        CHECK (sim_game_id ~ '^sg[0-9]{4}$' AND sim_game_id <> 'sg0000'),
    CONSTRAINT sim_games_distinct_teams
        CHECK (home_team_id <> away_team_id)
);
```

Primary keys reject duplicate IDs. Foreign keys reject references to missing teams and prevent deleting or changing a team ID while it is referenced. If an ID allocation collides, the insert fails; the application is responsible for choosing another available ID. The database does not generate IDs or require exactly 32 team rows.

### Players

```sql
CREATE TABLE players (
    player_id varchar(6) PRIMARY KEY,
    name varchar(60) NOT NULL,
    team_id varchar(4) NOT NULL REFERENCES sim_teams (team_id),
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
    CONSTRAINT players_player_id_format CHECK (player_id ~ '^pl[1-9][0-9]{3}$'),
    CONSTRAINT players_name_not_blank CHECK (name ~ '[^[:space:]]'),
    CONSTRAINT players_position_combination CHECK (
        (player_unit = 'offense' AND position = detailed_position AND position IN ('QB', 'RB', 'WR', 'TE')) OR
        (player_unit = 'offense' AND position = 'OL' AND detailed_position IN ('LT', 'LG', 'C', 'RG', 'RT')) OR
        (player_unit = 'kicking' AND position = 'OL' AND detailed_position = 'LS') OR
        (player_unit = 'defense' AND position = 'DL' AND detailed_position IN ('DE', 'DT', 'NT')) OR
        (player_unit = 'defense' AND position = 'DP' AND detailed_position IN ('LB', 'CB', 'FS', 'SS')) OR
        (player_unit = 'kicking' AND position = 'K' AND detailed_position IN ('K', 'P'))
    )
);
```

The foreign key points to the Player's current team and prevents deleting or changing a referenced team ID. The application assigns Player IDs; the primary key rejects collisions. `name` allows at most 60 characters, and is not unique. Each rating is required and constrained independently.

## JSON

Each object represents one SQL row. JSON field names match SQL column names; mapping to and from TypeScript uses the corresponding camel-case names. Team records are referenced by ID, not embedded in a SimGame.

Example Simulated Team rows:

```json
{"team_id": "tm01", "short_name": "CLE"}
```

```json
{"team_id": "tm02", "short_name": "NE"}
```

Example SimGame row referring to those teams:

```json
{"sim_game_id": "sg0001", "home_team_id": "tm01", "away_team_id": "tm02"}
```

JSON values are strings. Validating an individual JSON object can check its fields and formats; uniqueness and the existence of referenced team rows depend on the database context.

### Player row

The 21 ratings are top-level SQL columns and JSON fields. The application groups them into `baseRatings` when mapping the row to TypeScript.

```json
{
  "player_id": "pl1000",
  "name": "Example Player",
  "team_id": "tm01",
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
| 0.1     | 2026/11/24 | Definition of initial entities: Teams, SimGames, and Players. |
|         |            |                                                              |
|         |            |                                                              |

