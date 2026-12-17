# Clash logical data model

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.75        | Draft  | 2026/12/16   |

This model defines Teams, Games, Players, Plays, Game States, Events, Player Game Stats, and Team Game Stats, following the [conceptual model](./CONCEPTUAL-MODEL.md) and the [Clash glossary](../../GLOSSARY.md). The [Play Type design](./PLAY-TYPES.md) defines the confirmed sequence, participant, and Yard Gain rules; completed-batch validation and stored-database auditing enforce those rules. Remaining details of Teams and Players are deferred. Drive is an optional grouping property of Play, not an entity.

## Season and League logical design

Prefer modest denormalization when it makes a row easier to read and avoids routine joins, consistent with [ADR-0001](../adr/0001-legibility-over-star-schema-purity.md). For example, a Game row must store `game_id`, `league_id`, and `season_id` directly. Repeated values must agree with their referenced rows. Review and authorize the proposed columns, keys, and consistency rules for each entity before implementation.

| Entity | Identity and references |
|---|---|
| Season | `seasonId`, using the existing Season identifier format. |
| Team | Existing `teamId`, shared across all Seasons and Leagues. |
| Player | `(seasonId, playerId)`, with a Team reference and the Season’s Player attributes and Base Ratings. The same `playerId` in two Seasons implies no identity relationship. |
| Scheduled Game | `(seasonId, scheduledGameId)`, with Week and home and away Team references. Both Teams must be distinct, and a Team may appear only once per Week in a Season across both home and away slots. |
| League | `leagueId`, associated with exactly one `seasonId`. The association and the starting data for that League are stable once the League starts. |
| Game | `gameId`, with references to its League and Scheduled Game. The two references must resolve to the same Season. The pair `(leagueId, scheduledGameId)` is unique. The Game takes its Week and Teams from its Scheduled Game. |

### Approved core table changes

| Entity | Table | Approved columns and constraints |
|---|---|---|
| Team | `dim_teams` | Keep the existing columns and keys, including primary key `team_id`. `conference` is `AFC` or `NFC` and `division` is `NORTH`, `SOUTH`, `EAST`, or `WEST`, from the NFL's 2026 alignment; the seed data has four Teams in each Conference and Division, and the alignment is the same for every Season. |
| Season | `dim_seasons` | Primary key `season_id`, using the existing Season identifier format. |
| Player | `dim_players` | Add required `season_id` referencing Season. Use primary key `(season_id, player_id)`. Keep `team_id`, Base Ratings, and the other Player attributes on the row. |
| Scheduled Game | `dim_scheduled_games` | Store `season_id`, `scheduled_game_id`, `week`, `home_team_id`, and `away_team_id`. Primary key `(season_id, scheduled_game_id)`. Both Team references must be distinct. Enforce at most one appearance per Team and Week in the Season, counting home and away together. |
| League | `dim_leagues` | Primary key `league_id` and required `season_id` referencing the League’s fixed Season. |
| Game | `dim_games` | Primary key `(league_id, game_id)`: a Game ID is unique within its League, and each League may reuse the same Game IDs. Store `league_id`, `season_id`, `scheduled_game_id`, `week`, `home_team_id`, `away_team_id`, and `period_seconds`, the length of each regulation Period. The Season must agree with the League. The Season, Week, and Teams must agree with the Scheduled Game. Require unique `(league_id, scheduled_game_id)`. |

### Approved Game record table changes

Each table below stores required `league_id` and `season_id` alongside `game_id`. The three IDs must identify the same Game.

| Entity | Table | Retained primary key | Additional consistency rules |
|---|---|---|---|
| Play | `fact_plays` | `(league_id, game_id, play_id)` | Resolve Main and Related Players within the stored Season and preserve existing Team checks. |
| Event | `fact_events` | `(league_id, game_id, play_id, event_id)` | Match the League and Season of the parent Play and apply the same Player and Team checks as Play. |
| Game State | `fact_game_states` | `(league_id, game_id, play_id)` | Preserve the existing home and away Team checks against the Game. |
| Player Game Stats | `fact_player_game_stats` | `(league_id, game_id, player_id)` | Match the Player and Team to the Season roster and require the existing Week to match the Game. |
| Team Game Stats | `fact_team_game_stats` | `(league_id, game_id, team_id)` | Require the Team, opponent, and existing Week to match the Game. |
| Player injury | `fact_injury_players` | `(league_id, game_id, play_id)` | One row per `injury` Event of a simulated Game. Match the Player and Team to the Season roster and `injury_week_start` to the Game's Week. |
| Sideline Stats | `fact_player_sideline_stats` | `(game_id, league_id, season_id, player_id)` | One row per Player with at least one snap in a simulated Game. Match the Player and Team to the Season roster. |

The Player table has no injury status: every Player starts the Season healthy. A League's Player state across Weeks is its Player injuries. A Player is out in Week *w* when any of his rows in the League has `injury_week_start < w <= injury_week_end`; overlapping rows are not merged.

A Game is created when simulation starts. A retry resolves the same League and Scheduled Game pair to the existing Game identity. A League can display unplayed matchups directly from the Season schedule. A custom Season may supply a single Scheduled Game for a retained test Game.

Plays, Events, Game States, Player Game Stats, and Team Game Stats retain their Game-based identities. A Player reference in any of those records resolves within the Game’s Season. Game statistics use the Season’s Team assignments, which stay fixed throughout the League. League-specific Player state belongs to the League and must preserve other Leagues’ state and the Season’s starting Player data.

The first implementation covers the approved table changes above. Protected column groups require explicit scope in the implementation spec. The acceptance case uses one Scheduled Game and two Leagues of its Season, then verifies that each simulated Game has its own records and results.

### Seed-only cutover

Initialize the new model from seed data. Load the shared Teams and the 2026 Season, assign the existing Player seed to that Season, and create one 2026 Scheduled Game for each of the 272 current Game seed rows in [data/games.json](../../data/games.json), which represents the official 2026 NFL regular-season schedule. Preserve each row’s Week, home Team, and away Team exactly. Verify a one-to-one match on those fields between the old Game seed and the new Scheduled Game seed. Seed one default League for the 2026 Season with zero Games so the existing simulation workflow can run on a fresh database. Start with empty simulation history. The cutover does not import existing Games, Plays, Events, Game States, or Game statistics.

## Database portability

The database engine can be switched between database management systems. The initial implementation uses DuckDB 2.0. Use ANSI SQL as the default. If an implementation requires a specific SQL dialect, prefer PostgreSQL over other dialects.

Properties that express the same domain concept use the same name across entities, including references and repeated attributes such as `possessionTeamId`. Different concepts use distinct names. SQL and JSON use snake-case equivalents of the TypeScript property names.

## Naming and mapping

Tables use star-schema naming: each table name is `dim_` or `fact_` plus the snake_case plural of its TypeScript type. Where star-schema convention would make stored data harder to read, legibility wins ([ADR-0001](../adr/0001-legibility-over-star-schema-purity.md)).

| Entity | TypeScript type | Table | JSON rows |
| --- | --- | --- | --- |
| Team | `Team` | `dim_teams` | `data/teams.json` |
| Player | `Player` | `dim_players` | `data/players.json` |
| Season | `SeasonId` | `dim_seasons` | Seeded by the rebuild |
| League | `LeagueId` | `dim_leagues` | Default League seeded by the rebuild |
| Scheduled Game | `ScheduledGame` | `dim_scheduled_games` | Derived from `data/games.json` |
| Game | `Game` | `dim_games` | Created for a League at simulation start |
| Game State | `GameState` | `fact_game_states` | Generated rows; flat JSON representation |
| Play | `Play` | `fact_plays` | Generated rows; flat JSON representation |
| Event | `Event` | `fact_events` | Generated rows; flat JSON representation |
| Player Game Stats | `PlayerGameStats` | `fact_player_game_stats` | Calculated rows; flat JSON representation |
| Team Game Stats | `TeamGameStats` | `fact_team_game_stats` | Calculated rows; flat JSON representation |
| Rank Metric | — | `fact_team_rank_metrics`, `fact_team_rank_metrics_allowed` | Derived rows; rebuilt per League whenever its Games are stored |

The rebuild loads Teams, the 2026 Season, the default League, Players, and Scheduled Games. A new Game is created through the League’s schedule. The current schedule file retains its original identifiers and the rebuild uses them as Scheduled Game identifiers.

The SQL examples below use PostgreSQL-specific syntax where noted. They describe the data constraints and are not a guarantee that every engine enforces them identically. Verify the constraints on the selected database engine.

## TypeScript

```ts
type TeamId = string & { readonly __brand: "TeamId" };
type TeamCode = string & { readonly __brand: "TeamCode" };
type GameId = string & { readonly __brand: "GameId" };
type LeagueId = string & { readonly __brand: "LeagueId" };
type ScheduledGameId = string & { readonly __brand: "ScheduledGameId" };
type SeasonId = string & { readonly __brand: "SeasonId" };
type Week = number & { readonly __brand: "Week" };

interface Team {
  teamId: TeamId;
  teamCode: TeamCode;
  teamName: string;
  region: string;
  conference: 'AFC' | 'NFC';
  division: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';
}

interface ScheduledGame {
  scheduledGameId: ScheduledGameId;
  seasonId: SeasonId;
  week: Week;
  homeTeamId: TeamId;
  awayTeamId: TeamId;
}
interface Game extends ScheduledGame {
  gameId: GameId;
  leagueId: LeagueId;
  periodSeconds: number; // each regulation Period's length; overtime is always 10 minutes
}
type GameIdentity = Pick<Game, "gameId" | "leagueId" | "seasonId">;
```

The branded types are strings at runtime but cannot be interchanged in TypeScript. Application code assigns IDs and validates values before treating them as branded types. External JSON and database rows must be validated at the boundary. The interfaces alone do not enforce that a game's team IDs differ or refer to existing teams, or that a Team appears in at most one Scheduled Game per Week.

- `TeamId`: two or three uppercase letters, such as `CLE` or `NE`, abbreviating the NFL Team the Team is modeled after. It is the primary key, and every reference to a Team uses it ([ADR-0002](../adr/0002-natural-key-for-teams.md)). Team IDs do not change, including when a franchise relocates. This slice has no separate NFL Team ID.
- `TeamCode`: `tm01` through `tm32`. It is required and unique, but nothing references it. Team codes do not change.
- `GameId`: `gm0001` through `gm9999`. The format must change if more IDs are needed.
- `SeasonId`: 1 to 20 characters of uppercase letters, digits, and hyphens, starting with a letter or digit, such as `2026`, `TEST`, or `2026-TEST`. A Season modeled after an NFL Season uses its four-digit starting year; nothing checks that a numeric value is a real year.
- `LeagueId`: the same format as `SeasonId`, with an independent identity. The seeded League uses `DEFAULT`.
- `ScheduledGameId`: the same format as `GameId`, with an independent identity scoped to its Season.
- `Week`: a required integer from 1 to 18, the same range for every Season. Only regular-season Weeks are modeled.

Within a Season, a Team appears in at most one Scheduled Game per Week across both home and away slots. The schedule loader checks incoming and existing matchups together. The stored-database audit also checks the schedule.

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
  seasonId: SeasonId;
  playerName: string;
  teamId: TeamId;
  age: PlayerAge;
  baseRatings: BaseRatings;
}

type Player = PlayerFields & PlayerPosition;
```

`Player` combines common fields with a union of valid position combinations, so TypeScript can reject conflicting combinations. `position` is the default simplified position; `detailedPosition` determines both it and `playerUnit`. A long snapper is `OL` / `LS` / `kicking`. Rush, Pass, and Two Point Conversion snaps accept any same-Team Player with `position: "OL"`, not only a `C` ([ADR-0010](../adr/0010-any-lineman-may-snap.md)). Punt, Extra Point, and Field Goal snaps accept any same-Team Player with `position: "OL"`, including offense-unit linemen and kicking-unit long snappers. Snap eligibility does not change the Player’s classification. For Punt, Field Goal, Extra Point, Kickoff, and Onside Kick, the kicking Player may have Detailed Position K or P, without injury or roster-shortage conditions. Both retain Player Position K and Player Unit kicking. Kicker and punter in participant tables describe the action performed. Punt still requires the kicking Player to receive the snap; Field Goal and Extra Point retain their holder and same-Team OL snapper rules. Returner roles are not modeled.

`PlayerId` is `pl1000` through `pl9999` within a Season. `teamId` refers to the Player’s Team for that Season. `playerName` is required and must contain a non-whitespace character. Player names need not be unique; a Player name is not a guaranteed unique identifier for an NFL Player. The initial model has no separate NFL Player ID.

Each of the 21 Base Ratings, including `hgt`, is a required integer from 0 to 100. `hgt` is a rating, not a height measurement. Age is a nonnegative whole number. Validate IDs, ages, ratings, names, and position combinations at data boundaries. The selected database engine may limit the range of its integer type. Values written to it must fit that range; no domain-specific upper age limit is defined.

### Game State

```ts
type PlayId = number & { readonly __brand: "PlayId" };

interface GameState extends GameIdentity {
  playId: PlayId | 999;
  gameStateSequence: number;
  homeTeamId: TeamId;
  awayTeamId: TeamId;
  possessionTeamId: TeamId;
  homeScore: number;
  awayScore: number;
  homeTimeouts: number;
  awayTimeouts: number;
  down: 1 | 2 | 3 | 4 | null;
  yardsToDown: number | null;
  yardsToGoal: number;
  period: "Q1" | "Q2" | "Q3" | "Q4" | "OT";
  clockSecondsRemaining: number;
  clockRunStopStatus: "running" | "stopped" | "expired";
}
```

The identity is the composite `(gameId, playId)`; there is no standalone Game State ID. `PlayId` is a validated integer from 1 to 998 identifying a Play within its Game. The literal 999 is reserved for the final state and does not reference a Play. `gameStateSequence` is stored separately for a self-contained state and must equal `playId`, including 999 for the final state.

All fields are required; `down` and `yardsToDown` alone allow null. Numeric values are integers. Validate the following at boundaries; the interface alone does not enforce the cross-field and numeric rules:

- Home and away Teams are distinct and match the Game. Possession identifies one of those Teams. Team IDs are repeated so a state can be read without looking up its Game.
- Scores are nonnegative; remaining timeouts are 0–3.
- `yardsToGoal` is 0–100, measured from the ball to the defending Team's goal line. When present, `yardsToDown` is positive and no greater than `yardsToGoal`.
- Down and yards to down are either both null or both present. They are null for Kickoff, Onside Kick, Extra Point, and Two Point Conversion Plays, and the final state.
- Clock is nonnegative seconds remaining in the Period. `expired` means zero; `running` and `stopped` require positive seconds. The Rulebook supplies the upper bound for each Period's length.
- Every Play-associated state is initial. Only Conversions and Period-closing Clock Plays may start at zero. A Conversion starts with a stopped or expired Clock. The final state has zero seconds and expired status, or positive seconds and stopped status when its Period is OT. It retains the final possession and field position and has no down or yards to down. Its Period, Clock seconds, and Clock status equal the last Play’s ending values; ending seconds are the effective Initial Game State Clock minus Play duration, including elapsed time in copied continuation Plays. Completion is indicated by 999; there is no completion Boolean.

An incomplete Game has no final state; a completed Game has exactly one. Intermediate end-of-Play states are calculated by the Rulebook and are not stored here. The state before a Kickoff assigns possession to the receiving Team; Onside Kick assigns it to the kicking Team.

### Play

The model makes `driveNumber` and `playOrder` null together for Transition Plays: Kickoff, Onside Kick, continuation Fumble, enforcement after a turnover, after a free kick, or before the free kick that follows a score, and conversions after transition-play or defending-Team return touchdowns. Drive Plays retain positive values. Global Play numbering includes transitions; Drive numbering skips them. A conversion after a touchdown by the Drive's Team remains in that Drive. Grouping validation must check the preceding scoring context for conversions.

The Play Type values are `kickoff`, `rush`, `pass`, `punt`, `extraPoint`, `fieldGoal`, `twoPointConversion`, `onsideKick`, `interception`, `fumble`, `penalty`, and `clock`. Kneel is a Rush branch. The declarations, SQL, row mapping, and bound JSON examples use this catalogue and paired nullable Drive grouping.

```ts
type PlayType =
  | "kickoff" | "rush" | "pass" | "punt"
  | "fieldGoal" | "extraPoint" | "twoPointConversion" | "onsideKick"
  | "interception" | "fumble" | "penalty" | "clock";

type PlayerInvolvement = { mainPlayerId: PlayerId | null } & (
  | { relatedPlayerId: null; relatedPlayerTeamId: null }
  | { relatedPlayerId: PlayerId; relatedPlayerTeamId: TeamId }
);

type ActionDetails = PlayerInvolvement & {
  possessionTeamId: TeamId;
};

type DriveGrouping =
  | { driveNumber: number; playOrder: number }
  | { driveNumber: null; playOrder: null };

type Play = ActionDetails & DriveGrouping & GameIdentity & {
  yardGain: number | null;
  playId: PlayId;
  playType: PlayType;
  playDurationSeconds: number;
  clockRunStopAfterPlay: "running" | "stopped" | "expired";
};
```

Every key is required; Player references, `yardGain`, and paired Drive grouping allow null as described below. Identity is `(gameId, playId)`, using the existing validated `PlayId` range 1–998; 999 never identifies a Play. A Play and its Initial Game State are separate records with the same composite identity.

Drive numbers and Play numbers start at 1 and advance consecutively within a Game. `playOrder` starts at 1 and advances consecutively within each drive group. `driveNumber` is a positive integer grouping property for Drive Plays and null for Transition Plays, not a reference to a Drive entity. All Plays in a group have the same starting Possession Team. Transition Plays have no within-Drive order; the next offensive series starts a new Drive. A separate tack-on Penalty without turnover takes the next order in the existing Drive. Order counts stored Play rows, not snaps. Conversions use the scoring context described above.

Duration is a nonnegative integer of game-clock seconds consumed during the Play, excluding time between Plays unless a Clock Play accounts for that running Clock interval. It cannot exceed the initial Clock's remaining seconds. If it equals those seconds, after-Play Clock status is expired; otherwise status is running or stopped. Validate these cross-record rules at the application boundary. Every Conversion is untimed and records zero game-clock seconds. With positive time remaining, its Initial Game State and after-Play Clock status are stopped, preserving the same time. At zero, both are expired. An expired Clock has no time remaining but may still permit a required Conversion.

For copied continuation states, the effective starting Clock is the preceding Play's effective ending Clock, rather than the copied snapshot value. Durations across the split consume one continuous Clock timeline; copying a state does not restore elapsed time.

A zero-clock Conversion immediately follows its Team's touchdown that consumed the Period's remaining time. It remains in the touchdown's Period, including OT, before the Rulebook advances the Period or completes the Game. A Conversion cannot be deferred into the next Period. After an expiring touchdown, a required Conversion occurs before Period closure. If a final Conversion is omitted, the Clock Play can close the Game immediately. A Period-closing Clock Play may start at zero with zero Duration. Other Plays require positive initial Clock time.

The Rulebook decides whether the Game ends after the touchdown or a Conversion is required. It omits a final Conversion whenever the Conversion cannot affect the outcome, including an already-determined win or a deficit of at least three. Record validation does not infer complete overtime outcomes from scores alone. A Game has at most one OT Period: once OT starts, subsequent Game States remain in OT and its Clock cannot reset. A final OT Game State may retain positive Clock time with stopped status, matching the last Play’s ending Clock. Other Periods retain zero/expired final Clocks.

A Clock Play begins at the preceding Play's ending Clock. Its Event sequence comes from the [Clock branches](./PLAY-TYPES.md#clock). The ending Clock remains in the closing Period and the next Initial Game State holds any Period reset. Its Player fields and Yard Gain are null. Drive grouping follows the continuing offensive series and uses paired nulls at a transition out of that series.

### Shared Play and Event attributes

Both entities use `mainPlayerId` for the former initial-player reference. Both entities require `possessionTeamId`. On Play it normally matches the Initial Game State; on Event it identifies possession immediately before the Event. A continuation Fumble following an Interception has its own state identity but copies the Interception's state values; its Play possession still identifies the returning Team. Both possession and any related-player Team must be participants in the Game. Game State also uses `possessionTeamId`, replacing its former possession property name.

All keys are present. The permitted Player combinations are:

| Main Player | Related Player | Related Player Team |
| --- | --- | --- |
| null | null | null |
| Player ID | null | null |
| null | Player ID | Team ID |
| Player ID | Different Player ID | Team ID |

Player IDs reference existing Players. The Main Player belongs to the Possession Team; the Related Player belongs to `relatedPlayerTeamId`. The Related Player may belong to either Game Team and does not require a Main Player. When both Players are present, their IDs differ. Membership is checked against the roster for the Game’s Season. Play participant-selection rules remain deferred.

`yardGain` on Play and `eventYards` on Event are distinct required properties whose values may be null. Both accept signed whole numbers in the SQL integer range, −2147483648 through 2147483647. Event Yards is measured in its Possession Team's direction. Rush, Pass, Interception, and Fumble Play Yard Gain records net movement in the starting Team's direction, including direct dropback fumble loss and signed own-recovery movement. Kneel Event Yards and Play Yard Gain match and are exactly −1 or −2; kneels reaching the offense's own goal line are excluded. A good Field Goal records NFL kick distance on the Play. Penalty Play Yard Gain equals actual enforced yards, or zero for offsetting. Other Field Goal outcomes and other kick or conversion Play Types record null Play Yard Gain.

An incomplete pass records intended depth in Event Yards, including negative, zero, or null for unknown. No field-position cap applies. Depth never contributes to net movement. A direct dropback fumble records a loss from −10 through −2 inclusive on the fumble Event in Pass and Two Point Conversion. Sack-fumbles retain the sack's loss without counting it twice.

Every `fumbleRecovered` records required signed whole-number Event Yards for movement after securing the ball, measured from the recovery spot. Positive means forward, negative means backward, and zero means no movement. Null is invalid; separate loose-ball movement before recovery remains omitted. The recoverer remains Related Player, with no Main Player. This applies in Rush, Pass, Punt, and Field Goal, including second-fumble recoveries and defending-Team own recoveries. Nonzero movement uses ordinary named endings, and tackles may have an assist. Backward recovery movement cannot score directly. Playerless inbounds tackles are permitted only for zero movement; named zero-movement endings remain valid. A recoverer may fumble again after backward movement within the two-fumble limit. A second own recovery may move but cannot lead to a third fumble. With field-position context, movement cannot reach or cross the recovering Team's own goal line because recovery safeties remain excluded. The opposing goal-line bound and scoring rules remain unchanged. Effective lost-fumble actions use Fumble classification; lost fumbles during returns start separate continuation Plays. Two Point Conversion excludes fumbles. Statistical allocation follows the continuing action family in the [Metric Reference](METRIC-REFERENCE.md), preserving earlier offensive credit and treating opponent recovery movement as returns. Offensive teammate recoveries have separate return yardage after any loss adjustment.

An optional `tackleAssist` immediately precedes a named inbounds or outbounds tackle, repeating its carrier and possession and naming a distinct opposing tackler. It has null Event Yards and neither boundary marker. At most one assist is allowed per tackle; playerless tackles never allow it. The [Play Type tables](./PLAY-TYPES.md) own the complete branch rules.

Play Yard Gain is not a universal sum of Event values. Touchback net distance uses supplied initial and awarded field position; stored auditing obtains the award from the next Game State. A supplied actual Field Goal distance can validate successful kick length without assuming a fixed holder offset. Do not require ordinary Play movement to equal next-Game-State field position: the Rulebook adjudicates the award, including penalties.

Boundary parsers validate formats, integer values, null combinations, and distinct Player IDs. `checkActionDetails` validates Game participation and Player membership in the Game’s Season. `checkEvents` applies those checks to the complete Play and Event batch using supplied Games and Players. `checkPlays` and `checkGameStates` enforce Play/Initial Game State agreement except the explicitly copied continuation state. Its distinct identity and copied values remain validated without assuming a mid-action snapshot. `checkEvents` validates historical Event order and returns effective possession and the recorded touchdown-scoring Team. Cancelled turnover and scoring Events remain historical records but do not award possession or points. Post-Play contexts separately carry Rulebook-adjudicated possession: the database audit uses the next Game State for implicit fourth-down or unblocked missed-Field-Goal outcomes, without inventing possession-change Events. It also checks final possession and Clock against the last Play and same-Period Clock continuity. Formations and Play participant selection remain deferred.

### Event

```ts
// Category keys are defined in src/penalties.ts.
type FoulName = keyof typeof foulNames;
type EnforcementSpot = "scrimmage" | "spotFoul" | "tackOn" | "kickEndOrFoulSpot";
type EventDetails = FoulName | EnforcementSpot | 'landingZone';

type EventId = number & { readonly __brand: 'EventId' };
type ActionEventName = string & { readonly __brand: 'ActionEventName' };
type EventName = ActionEventName | 'kickFirstTouch' | 'flag' | 'penaltyAccepted' | 'penaltyDeclined' | 'penaltiesOffset';
type EventIdentity = GameIdentity & {
  playId: PlayId;
  eventId: EventId;
  eventOrder: number;
  isPlayStart: boolean;
  isPlayEnd: boolean;
};
type NoEventPlayers = { mainPlayerId: null; relatedPlayerId: null; relatedPlayerTeamId: null };
type Event = ActionDetails &
  EventIdentity &
  (
    | { eventName: ActionEventName; eventDetails: null; isRecorded: boolean; eventYards: number | null }
    | (NoEventPlayers & {
        eventName: 'kickFirstTouch';
        eventDetails: 'landingZone' | null;
        eventYards: null;
        isRecorded: true;
        isPlayStart: false;
        isPlayEnd: false;
      })
    | (NoEventPlayers & {
        eventName: 'timeout';
        eventDetails: 'possessionTeam' | 'opponent';
        isRecorded: true;
        eventYards: null;
      })
    | { eventName: 'flag'; eventDetails: FoulName; isRecorded: true; eventYards: number | null }
    | (NoEventPlayers & {
        eventName: 'penaltyAccepted';
        eventDetails: EnforcementSpot;
        isRecorded: true;
        eventYards: number;
      })
    | (NoEventPlayers & {
        eventName: 'penaltyDeclined' | 'penaltiesOffset';
        eventDetails: null;
        isRecorded: true;
        eventYards: null;
      })
  );
```

All fourteen keys are required; the three Player-related fields, `eventYards`, and `eventDetails` allow null under their Event-specific constraints. `isRecorded` is a required Boolean without a missing-value default. An Event has composite identity `(gameId, playId, eventId)` and belongs to exactly one existing Play. Events remain separate records; the Play object does not embed them. The final Game State marker 999 does not identify a Play and cannot own Events.

`EventId` is a positive integer without a fixed-width format. It remains stable when ordering changes and may have gaps. `eventOrder` is a positive integer, unique and consecutive from 1 within each Play. Numeric values must fit the chosen SQL integer type.

Trim surrounding whitespace from `eventName`, then validate the result: 1–60 ASCII characters, a lowercase first letter followed by letters or digits (`[a-z][A-Za-z0-9]*`). Preserve internal capitalization, such as `possessionChange`; reject spaces, underscores, and an uppercase first letter. Names are not silently converted to lowercase. The [Play Type tables](./PLAY-TYPES.md) define the confirmed Event Name catalogue; completed-batch sequence validation rejects unrecognized or misplaced Events.

Complete-batch validation requires at least one Event for every Play, a matching Play for every Event, unique composite identities, and consecutive unique ordering within each Play. Play and Event records are normally recorded together. Both `isPlayStart` and `isPlayEnd` are required Booleans. Exactly the first ordered Event has `isPlayStart = true`, and exactly the last has `isPlayEnd = true`. A one-Event Play has both flags true. The starting Event's possession matches the Play. Every Event belongs to a Play, including bookkeeping Events.

An interception Event records the passing Team as possessing, with the QB as Main Player and interceptor as Related Player. In Interception, a possession-change Event precedes the return, which uses the intercepting Team as possessing and interceptor as Main Player. Two Point Conversion omits that possession change and return, ending with its failed-result Event. The Rulebook remains responsible for interpreting the confirmed [Play Type sequences](./PLAY-TYPES.md).

Clock Events are recorded and retain actual possession. Player fields and Event Yards are null. Timeout uses Event Details to charge either the Event's Possession Team or its opponent. The remaining Clock Events have null Event Details.

### Injury Event Details

An `injury` Event's Event Details holds one injury type from [`src/injuries.ts`](../../src/injuries.ts), such as `Knee` or `Hip & groin`. It names exactly one Player: the Main Player on the Event Possession Team, or the Related Player on the opponent with its Team. Event Yards is null, it is recorded, and it is always its Play's Play End, never its Play Start. See [Injury](./PLAY-TYPES.md#injury).

A simulated Game also stores each injury's length as a [Player injury](#player-injuries) row.

### Penalty Event Details

The canonical catalogue in [`src/penalties.ts`](../../src/penalties.ts) defines `FoulName`. Named-Player flags require exactly one fouler: Main Player on the Event Possession Team, or Related Player on the opponent with its Team. Unnamed Team variants require both Players and Related Player Team to be null; their prefix identifies the fouling side relative to Event possession. No fouling-Team column or flag reference is stored. Its Event Yards record the foul spot only for the flag of an accepted `spotFoul`: the signed distance from the action's starting spot, toward the goal of the flag's Possession Team (spec Q9). Every other flag has null Event Yards. `kickEndOrFoulSpot` records a receiving-team foul during a Punt, enforced from whichever of the end of the kick and the foul spot is worse for the receivers (NFLRB 9-5-1-Item 4); its flag records the foul spot, like `spotFoul`. The SQL row check allows either value; completed-batch validation requires it exactly where the accepted outcome is a spot foul.

| Named-Player `eventDetails` | Represented NFL Fouls |
|---|---|
| `holding` | Holding |
| `passInterference` | Pass interference |
| `unnecessaryRoughness` | Unnecessary roughness; Lowering the head to initiate contact; Horse collar tackle; Tripping |
| `illegalBlockInTheBack` | Illegal block in the back |
| `roughingThePasser` | Roughing the passer |
| `illegalUseOfHands` | Illegal use of hands |
| `faceMask` | Face mask |
| `illegalContact` | Illegal contact |
| `falseStart` | False start |
| `neutralZoneInfraction` | Neutral zone infraction; Encroachment |
| `offsides` | Offsides |
| `illegalMotion` | Illegal motion; Illegal shift |
| `delayOfGame` | Delay of game by a Player |
| `tooManyMenOnField` | Too many men on the field, charged to a Player |
| `illegalFormation` | Illegal formation, charged to a Player |
| `unsportsmanlikeConduct` | Unsportsmanlike conduct; Taunting |
| `ineligibleReceiverDownfield` | Ineligible receiver downfield on a pass |
| `ineligibleKickingPlayerDownfield` | Ineligible man downfield on a punt |
| `illegalBlock` | Chop block; Illegal blindside block; Illegal low block; Clipping; Illegal crackback block |
| `illegalSubstitution` | Illegal substitution |
| `illegalTouching` | Illegal touching of a forward pass by an originally ineligible Player |

| Unnamed Team `eventDetails` | Fouling Team |
|---|---|
| `offensiveDelayOfGame` | Event Possession Team |
| `defensiveDelayOfGame` | Opponent |
| `offensiveTooManyMenOnField` | Event Possession Team |
| `defensiveTooManyMenOnField` | Opponent |
| `offensiveIllegalFormation` | Event Possession Team |

| Event Name | `eventDetails` | `eventYards` | Players | `isRecorded` |
|---|---|---|---|---|
| `flag` | One supported Foul Name | Foul spot of an accepted `spotFoul`, otherwise null | As above | TRUE |
| `penaltyAccepted` | `scrimmage`, `spotFoul`, `tackOn`, or `kickEndOrFoulSpot` | Actual signed enforcement | None | TRUE |
| `penaltyDeclined` | null | null | None | TRUE |
| `penaltiesOffset` | null | null | None | TRUE |
| Other Names | null | Existing action-specific value | Existing action-specific Players | TRUE or permitted cancellation |

Actual acceptance yards reflect half-distance and ball-on-the-one adjustments. Negative means against the acceptance Event's Possession Team; positive favors that Team. The categories intentionally merge some NFL subtypes while retaining the recorded enforcement. Coach/staff misconduct and kick-touching variants are excluded.

### Penalty and turnover batch constraints

A flag stays at its actual sequence position, including relative to historical possession changes. Flags and outcomes need not be adjacent and individual outcomes do not link to flags. Acceptance and decline describe their effect on the action. At most two flags and one acceptance apply across the original action and immediately following enforcement Play together. Allowed outcome combinations are one decline, one acceptance, two declines, decline then acceptance, or offsetting.

FALSE action Events remain in the historical grammar but their result contributes no statistics, score, or effective possession. Require acceptance or offsetting in the same Play, or acceptance in the immediately following Penalty Play. Only-declined and penalty-free action remains recorded. Acceptance need not cancel all action, and cancellation alone does not undo elapsed time. The final penalty outcome is the final Event and Play End in its containing Play.

A penalty cancelling the original action, including its interception or lost fumble, is one Penalty Play. When an effective turnover stands, enforcement is a separate Penalty Play. A preserved run with tack-on enforcement also uses a following Penalty Play. Its flag stays in the original action if it occurred there; a later flag belongs to the following Penalty Play. Penalty Play Players identify the fouler in the appropriate slot; offsetting uses both Teams' foulers when known. Accepted Penalty Yard Gain is enforcement yards, offsetting is zero, and declined fouls preserve the original Play Type and participants.

An effective interception or first lost fumble reclassifies the original action as Interception or Fumble. Interception Play Players are passer and interceptor; Fumble Play Players are fumbler and opposing recoverer, or null Related Player/Team for an unrecovered end-zone touchback. A second lost fumble during a return starts a new Fumble Play at `fumble`; the preceding return ends the original Play. Own-Team recovery stays in the current type. Apply the split after Interception, Fumble, Punt, Kickoff, and Field Goal returns. Two Point Conversion excludes fumbles and records an interception as a failed attempt without a defensive return or possession change.

Continuation Fumble Plays, and Penalty Plays enforcing after a turnover, after a free kick, or before the free kick that follows a score, have paired null Drive fields. A Fumble following an Interception has a separately identified Initial Game State copying the Interception's nonidentity values. Preserve its Play's actual starting Possession Team even when the copied state differs. State generation and Rulebook determination of Down, awards, and timing remain outside scope.

## Completed-Game statistics

Statistical definitions and formulas are owned by the [Metric Reference](METRIC-REFERENCE.md). The completed feature implements all specified metrics across TypeScript properties and parsers, SQL columns and queries, and JSON row representations, including snaps, games played, Player First Downs, and Fourth Down Conversions from [Sideline Stats](#sideline-stats). There is no fictional Player for Team-only credit.

| Entity | Key | Properties in addition to its key |
| --- | --- | --- |
| PlayerGameStats | Game and Player | Week, Team, opponent Team, games played, snaps, Player First Downs, Fourth Down Conversions, offensive production, ball-security, return, kicking, punting, fair-catch, and defensive metrics |
| TeamGameStats | Game and Team | Week, opponent Team, final points, Q1–Q4 and OT points, shared production metrics, Team-only penalties and penalty yards, net passing yards, total yards, turnovers |

```ts
interface GameStatsIdentity extends GameIdentity {
  week: Week;
  teamId: TeamId;
  opponentTeamId: TeamId;
}
interface PlayerGameStats extends GameStatsIdentity, PlayerMetrics, FirstDownCredits {
  playerId: PlayerId;
  gamesPlayed: 0 | 1; // 1 when snaps > 0
  snaps: number;
}
interface TeamGameStats extends GameStatsIdentity, TeamMetrics {
  points: number;
  pointsQ1: number;
  pointsQ2: number;
  pointsQ3: number;
  pointsQ4: number;
  pointsOt: number;
}
```

SQL and JSON use snake_case. Summary tables enforce their composite primary keys, Game/Team references, Player membership, distinct Team/opponent values, Week range, nonnegative integer scores, nonnegative snaps defaulting to 0, and games played equal to 1 exactly when snaps are above 0. The Game foreign keys enforce source Game Week. The stored-database audit requires both summary sets for every completed Game and none for an unfinished one, and checks opponent membership, full roster coverage, exactly two Team rows, and equality with recalculated values.

The completed-Game calculator reuses whole-Game validation, requires the final Game State, and rejects duplicate roster identities. SQL calculations select completed Games from validated stored records and do not depend on materialized summary tables. The contribution proxy includes every implemented Player metric, including negative values. Games played comes only from Snap Counts. Scores are Team-only.

## SQL schema examples

The [DuckDB schema](../../sql/schema.sql) is the executable definition. These examples show how composite keys keep repeated values consistent. DuckDB does not enforce the length specified in `VARCHAR(n)`, so identifier checks enforce those limits.

```sql
CREATE TABLE dim_seasons (
    season_id varchar(20) PRIMARY KEY
        CHECK (season_id SIMILAR TO '[A-Z0-9][A-Z0-9-]{0,19}')
);

CREATE TABLE dim_leagues (
    league_id varchar(20) PRIMARY KEY
        CHECK (league_id SIMILAR TO '[A-Z0-9][A-Z0-9-]{0,19}'),
    season_id varchar(20) NOT NULL REFERENCES dim_seasons (season_id),
    UNIQUE (league_id, season_id)
);

CREATE TABLE dim_scheduled_games (
    scheduled_game_id varchar(6) NOT NULL
        CHECK (scheduled_game_id SIMILAR TO 'gm[0-9]{4}' AND scheduled_game_id <> 'gm0000'),
    season_id varchar(20) NOT NULL REFERENCES dim_seasons (season_id),
    week integer NOT NULL CHECK (week BETWEEN 1 AND 18),
    home_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    away_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    CHECK (home_team_id <> away_team_id),
    PRIMARY KEY (season_id, scheduled_game_id),
    UNIQUE (season_id, scheduled_game_id, week, home_team_id, away_team_id),
    UNIQUE (season_id, week, home_team_id),
    UNIQUE (season_id, week, away_team_id)
);

CREATE TABLE dim_games (
    game_id varchar(6) NOT NULL
        CHECK (game_id SIMILAR TO 'gm[0-9]{4}' AND game_id <> 'gm0000'),
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    scheduled_game_id varchar(6) NOT NULL,
    week integer NOT NULL,
    home_team_id varchar(3) NOT NULL,
    away_team_id varchar(3) NOT NULL,
    period_seconds integer NOT NULL CHECK (period_seconds > 0),
    FOREIGN KEY (league_id, season_id) REFERENCES dim_leagues (league_id, season_id),
    FOREIGN KEY (season_id, scheduled_game_id, week, home_team_id, away_team_id)
        REFERENCES dim_scheduled_games (season_id, scheduled_game_id, week, home_team_id, away_team_id),
    PRIMARY KEY (league_id, game_id),
    UNIQUE (league_id, scheduled_game_id),
    UNIQUE (game_id, league_id, season_id),
    UNIQUE (game_id, league_id, season_id, home_team_id, away_team_id),
    UNIQUE (game_id, league_id, season_id, week)
);
```

The schedule’s two unique keys reject two home appearances or two away appearances for the same Team in a Week. The schedule loader checks both roles together before accepting a batch and serializes those batches with Game creation in the process. The database audit checks the same invariant for direct SQL writes. The Game foreign keys enforce the League’s Season and the Scheduled Game’s Week and Teams. The Game check bounds every Game State's Clock by its Period's length: `period_seconds` in regulation, 600 in overtime.

### Players

```sql
CREATE TABLE dim_players (
    player_id varchar(6) NOT NULL,
    season_id varchar(20) NOT NULL REFERENCES dim_seasons (season_id),
    PRIMARY KEY (season_id, player_id),
    UNIQUE (season_id, player_id, team_id),
    player_name varchar(60) NOT NULL,
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    age integer NOT NULL CHECK (age >= 0),
    position varchar(2) NOT NULL,
    detailed_position varchar(2) NOT NULL,
    player_unit varchar(7) NOT NULL,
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
    CONSTRAINT dim_players_player_id_format CHECK (player_id SIMILAR TO 'pl[1-9][0-9]{3}'),
    -- Non-ASCII whitespace: U+00A0, U+1680, U+2000-U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF.
    CONSTRAINT dim_players_name_not_blank CHECK (player_name NOT SIMILAR TO '[[:space:]                 　﻿]*'),
    CONSTRAINT dim_players_name_max_length CHECK (CHAR_LENGTH(player_name) <= 60),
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

### Game States

`fact_game_states` contains simulation-generated rows. The additional unique key on `dim_games` enables a composite foreign key to enforce that copied Team IDs agree with their Game.

```sql
CREATE TABLE fact_game_states (
    game_id varchar(6) NOT NULL,
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    play_id integer NOT NULL CHECK (play_id BETWEEN 1 AND 999),
    game_state_sequence integer NOT NULL,
    home_team_id varchar(3) NOT NULL,
    away_team_id varchar(3) NOT NULL,
    possession_team_id varchar(3) NOT NULL,
    home_score integer NOT NULL CHECK (home_score >= 0),
    away_score integer NOT NULL CHECK (away_score >= 0),
    home_timeouts integer NOT NULL CHECK (home_timeouts BETWEEN 0 AND 3),
    away_timeouts integer NOT NULL CHECK (away_timeouts BETWEEN 0 AND 3),
    down integer,
    yards_to_down integer,
    yards_to_goal integer NOT NULL CHECK (yards_to_goal BETWEEN 0 AND 100),
    period varchar(2) NOT NULL CHECK (period IN ('Q1', 'Q2', 'Q3', 'Q4', 'OT')),
    clock_seconds_remaining integer NOT NULL CHECK (clock_seconds_remaining >= 0),
    clock_run_stop_status varchar(7) NOT NULL,
    PRIMARY KEY (league_id, game_id, play_id),
    FOREIGN KEY (game_id, league_id, season_id, home_team_id, away_team_id)
        REFERENCES dim_games (game_id, league_id, season_id, home_team_id, away_team_id),
    CHECK (game_state_sequence = play_id),
    CHECK (home_team_id <> away_team_id),
    CHECK (possession_team_id IN (home_team_id, away_team_id)),
    CHECK (
        (down IS NULL AND yards_to_down IS NULL) OR
        (down IS NOT NULL AND yards_to_down IS NOT NULL
         AND down BETWEEN 1 AND 4 AND yards_to_down > 0
         AND yards_to_down <= yards_to_goal)
    ),
    CHECK (
        (play_id = 999
         AND ((clock_seconds_remaining = 0 AND clock_run_stop_status = 'expired') OR
              (period = 'OT' AND clock_seconds_remaining > 0 AND clock_run_stop_status = 'stopped'))
         AND down IS NULL AND yards_to_down IS NULL) OR
        (play_id BETWEEN 1 AND 998 AND
         ((clock_seconds_remaining > 0 AND clock_run_stop_status IN ('running', 'stopped')) OR
          (clock_seconds_remaining = 0 AND clock_run_stop_status = 'expired')))
        -- The completed-record audit restricts zero-clock initial states to eligible conversions.
    )
);
```

Application validation checks that states numbered 1–998 reference existing Plays in the same Game; 999 is exempt. It also checks null down/distance for Kickoff, Onside Kick, and conversion Play Types, the Rulebook's Period-length limit, and that final-state existence agrees with completion. Standalone parsing and SQL row checks admit 0/expired because Game State has no Play Type or predecessor. Complete-record validation checks conversion eligibility, matching Period, and the expiring touchdown; PlayContext includes the existing Period and Clock status. The stored database audit applies those checks too. No new Game State field or type is needed. The primary key allows at most one final state per Game. SQL enforces the remaining value and relationship rules above.

The one-to-one Play/Initial Game State relationship uses the full `(league_id, game_id, play_id)` key. Primary keys enforce at most one record per side. The [SQL relationship validation query](../../sql/validation/validate-play-states.sql) detects missing partners in either direction and invalid possession mismatches, exempting final Game State 999 and the explicitly permitted copied continuation state. The [SQL Clock validation query](../../sql/validation/validate-game-clocks.sql) checks final Clock continuity, including copied continuation Plays, and rejects leaving or restarting OT. Run `npm run db:validate` after writing a complete batch; database rebuilds run it before replacing the database. This is a validation step, not an immediate cross-table insertion constraint: inserting the two separate records can temporarily leave one side unmatched. TypeScript's `checkGameStates` rejects duplicate identities and missing partners before accepting a complete Game's records.

### Plays

```sql
CREATE TABLE fact_plays (
    game_id varchar(6) NOT NULL,
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    play_id integer NOT NULL CHECK (play_id BETWEEN 1 AND 998),
    drive_number integer CHECK (drive_number > 0),
    play_order integer CHECK (play_order > 0),
    play_type varchar(18) NOT NULL CHECK (play_type IN (
        'kickoff', 'pass', 'rush', 'punt', 'fieldGoal',
        'extraPoint', 'twoPointConversion', 'onsideKick', 'penalty', 'interception', 'fumble', 'clock'
    )),
    play_duration_seconds integer NOT NULL CHECK (play_duration_seconds >= 0),
    clock_run_stop_after_play varchar(7) NOT NULL
        CHECK (clock_run_stop_after_play IN ('running', 'stopped', 'expired')),
    possession_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    main_player_id varchar(6),
    related_player_id varchar(6),
    related_player_team_id varchar(3),
    yard_gain integer,
    FOREIGN KEY (season_id, main_player_id, possession_team_id) REFERENCES dim_players (season_id, player_id, team_id),
    FOREIGN KEY (season_id, related_player_id, related_player_team_id) REFERENCES dim_players (season_id, player_id, team_id),
    CHECK ((related_player_id IS NULL AND related_player_team_id IS NULL) OR
           (related_player_id IS NOT NULL AND related_player_team_id IS NOT NULL)),
    CHECK (main_player_id <> related_player_id),
    PRIMARY KEY (league_id, game_id, play_id),
    CHECK ((drive_number IS NULL AND play_order IS NULL) OR (drive_number IS NOT NULL AND play_order IS NOT NULL)),
    CHECK (CASE WHEN play_type IN ('kickoff', 'onsideKick') THEN drive_number IS NULL
                WHEN play_type IN ('extraPoint', 'twoPointConversion', 'penalty', 'fumble', 'clock') THEN TRUE
                ELSE drive_number IS NOT NULL END),
    CHECK (play_type <> 'clock' OR (main_player_id IS NULL AND related_player_id IS NULL
           AND yard_gain IS NULL AND clock_run_stop_after_play <> 'running')),
    FOREIGN KEY (game_id, league_id, season_id) REFERENCES dim_games (game_id, league_id, season_id),
    UNIQUE (game_id, play_id, league_id, season_id),
    UNIQUE (league_id, game_id, drive_number, play_order)
);
```

SQL enforces required fields, row-level ranges, allowed values, the Game reference, and unique order within a drive group. Application validation checks consecutive numbering, a matching Initial Game State, duration and Clock consistency, and common possession within each drive group. There is no Drive table or Drive foreign key. Composite Player foreign keys reference `(season_id, player_id, team_id)` and enforce Season roster membership; null combinations and distinct Players are checked per row. Game participation is checked after the batch by [the action-Team validation query](../../sql/validation/validate-action-teams.sql). Game State's existing conditional Play-reference validation remains in application code because its final-state marker 999 is exempt.

### Events

```sql
CREATE TABLE fact_events (
    game_id varchar(6) NOT NULL,
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    play_id integer NOT NULL,
    event_id integer NOT NULL CHECK (event_id > 0),
    event_order integer NOT NULL CHECK (event_order > 0),
    event_name varchar(60) NOT NULL,
    is_play_start boolean NOT NULL,
    is_play_end boolean NOT NULL,
    possession_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    main_player_id varchar(6),
    related_player_id varchar(6),
    related_player_team_id varchar(3),
    -- Event distance is distinct from Play yard_gain. Incomplete depth may be signed or NULL.
    -- Completed-batch validation enforces kneel loss, direct dropback loss, signed recovery movement,
    -- and NULL on tackleAssist and other non-distance Events. A flag may hold its spot foul's location (spec Q9).
    event_yards integer,
    event_details varchar,
    is_recorded boolean NOT NULL,
    FOREIGN KEY (season_id, main_player_id, possession_team_id) REFERENCES dim_players (season_id, player_id, team_id),
    FOREIGN KEY (season_id, related_player_id, related_player_team_id) REFERENCES dim_players (season_id, player_id, team_id),
    CHECK ((related_player_id IS NULL AND related_player_team_id IS NULL) OR
           (related_player_id IS NOT NULL AND related_player_team_id IS NOT NULL)),
    CHECK (main_player_id <> related_player_id),
    PRIMARY KEY (league_id, game_id, play_id, event_id),
    FOREIGN KEY (game_id, play_id, league_id, season_id) REFERENCES fact_plays (game_id, play_id, league_id, season_id),
    UNIQUE (league_id, game_id, play_id, event_order),
    CHECK (event_name SIMILAR TO '[a-z][A-Za-z0-9]*'),
    CHECK (CHAR_LENGTH(event_name) <= 60),
    CONSTRAINT fact_events_penalty_details CHECK (
        CASE WHEN event_name = 'flag' THEN
            event_details IS NOT NULL AND event_details IN ('holding', 'passInterference', 'unnecessaryRoughness', 'illegalBlockInTheBack', 'roughingThePasser', 'illegalUseOfHands', 'faceMask', 'illegalContact', 'falseStart', 'neutralZoneInfraction', 'offsides', 'illegalMotion', 'delayOfGame', 'tooManyMenOnField', 'illegalFormation', 'unsportsmanlikeConduct', 'ineligibleReceiverDownfield', 'ineligibleKickingPlayerDownfield', 'illegalBlock', 'illegalSubstitution', 'illegalTouching', 'offensiveDelayOfGame', 'defensiveDelayOfGame', 'offensiveTooManyMenOnField', 'defensiveTooManyMenOnField', 'offensiveIllegalFormation')
            AND is_recorded
        WHEN event_name = 'penaltyAccepted' THEN
            event_details IS NOT NULL AND event_details IN ('scrimmage', 'spotFoul', 'tackOn', 'kickEndOrFoulSpot')
            AND event_yards IS NOT NULL AND is_recorded
            AND main_player_id IS NULL AND related_player_id IS NULL
        WHEN event_name = 'kickFirstTouch' THEN
            (event_details IS NULL OR event_details = 'landingZone')
            AND event_yards IS NULL AND is_recorded AND NOT is_play_start AND NOT is_play_end
            AND main_player_id IS NULL AND related_player_id IS NULL
        WHEN event_name = 'timeout' THEN
            event_details IS NOT NULL AND event_details IN ('possessionTeam', 'opponent')
            AND event_yards IS NULL AND is_recorded AND main_player_id IS NULL AND related_player_id IS NULL
        WHEN event_name = 'injury' THEN
            event_details IS NOT NULL AND event_details IN ('Knee', 'Ankle', 'Shoulder', 'Hip & groin', 'Hamstring', 'Foot & toe', 'Head & face', 'Wrist & hand', 'Back', 'Lower leg', 'Chest & ribs', 'Thigh', 'Neck', 'Arm & elbow', 'Abdomen & core', 'Achilles', 'Other')
            AND event_yards IS NULL AND is_recorded AND NOT is_play_start AND is_play_end
            AND ((main_player_id IS NOT NULL AND related_player_id IS NULL)
                OR (main_player_id IS NULL AND related_player_id IS NOT NULL
                    AND related_player_team_id <> possession_team_id))
        WHEN event_name IN ('twoMinuteWarning', 'endOfQuarter', 'endOfHalf', 'halftime',
                            'endOfRegulation', 'endOfOvertime', 'endOfGame', 'penaltyDeclined', 'penaltiesOffset') THEN
            event_details IS NULL AND event_yards IS NULL AND is_recorded
            AND main_player_id IS NULL AND related_player_id IS NULL
        ELSE event_details IS NULL END
    ),
    CONSTRAINT fact_events_flag_players CHECK (
        CASE WHEN event_name <> 'flag' THEN TRUE
        WHEN event_details IN ('offensiveDelayOfGame', 'defensiveDelayOfGame', 'offensiveTooManyMenOnField', 'defensiveTooManyMenOnField', 'offensiveIllegalFormation') THEN
            main_player_id IS NULL AND related_player_id IS NULL
        ELSE (main_player_id IS NOT NULL AND related_player_id IS NULL)
            OR (main_player_id IS NULL AND related_player_id IS NOT NULL
                AND related_player_team_id <> possession_team_id) END
    )
);
```

The name pattern is a full-string check. SQL accepts normalized names and rejects surrounding whitespace; application parsing performs trimming. The explicit length check also enforces the limit on engines that do not enforce `varchar(60)` length.

The Play foreign key ensures every Event belongs to an existing Play. Composite Player foreign keys enforce Player existence and membership. Row checks enforce valid null combinations and distinct Players. The action-Team batch query checks that referenced Teams participate in the Game. No Event can reference the reserved final-state marker. Primary and unique keys enforce identity and order uniqueness. Complete-batch validation checks at least one Event per Play, consecutive order values, boundary flags, and starting possession. For SQL, given the keys and positive-order constraint above, the following query reports invalid groups after a complete batch:

```sql
SELECT p.game_id, p.play_id,
    CASE WHEN COUNT(e.event_id) = 0 THEN 'missing_events'
         WHEN MIN(e.event_order) <> 1 OR MAX(e.event_order) <> COUNT(e.event_id) THEN 'nonconsecutive_event_order'
         ELSE 'invalid_event_boundaries' END AS violation
FROM fact_plays AS p
LEFT JOIN fact_events AS e
    ON p.game_id = e.game_id AND p.play_id = e.play_id
GROUP BY p.game_id, p.play_id
HAVING COUNT(e.event_id) = 0
    OR MIN(e.event_order) <> 1
    OR MAX(e.event_order) <> COUNT(e.event_id)
    OR SUM(CASE WHEN e.is_play_start THEN 1 ELSE 0 END) <> 1
    OR SUM(CASE WHEN e.is_play_end THEN 1 ELSE 0 END) <> 1
    OR MIN(CASE WHEN e.is_play_start THEN e.event_order END) <> 1
    OR MAX(CASE WHEN e.is_play_end THEN e.event_order END) <> COUNT(e.event_id)
    OR SUM(CASE WHEN e.event_order = 1 AND e.possession_team_id <> p.possession_team_id THEN 1 ELSE 0 END) > 0
ORDER BY p.game_id, p.play_id;
```

Run this validation alongside the existing database batch checks, including action-Team participation and Play/Initial Game State agreement with the copied-continuation exception. Inserting the parent Play before its Events can temporarily leave a group empty; completeness is checked after the batch. This design specifies record validation and storage without implementing Event generation.

### Player injuries

One row per `injury` Event of a simulated Game, holding the Weeks the Player is out. `injury_week_start` is the Week of the Game; `injury_week_end` is the last Week out and may pass Week 18; `total_injury_weeks` is their difference, and 0 means the Player can play next Week. A bye Week counts toward recovery. Rows travel in a Game File's `injuries` array, which is empty when no Player was hurt. Every row must have its `injury` Event with the same Player and an `event_details` equal to `injury_type`, and every `injury` Event must have its row.

```sql
CREATE TABLE fact_injury_players (
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    game_id varchar(6) NOT NULL,
    play_id integer NOT NULL,
    team_id varchar(3) NOT NULL,
    player_id varchar(6) NOT NULL,
    injury_type varchar(14) NOT NULL CHECK (injury_type IN ('Knee', 'Ankle', 'Shoulder', 'Hip & groin', 'Hamstring', 'Foot & toe', 'Head & face', 'Wrist & hand', 'Back', 'Lower leg', 'Chest & ribs', 'Thigh', 'Neck', 'Arm & elbow', 'Abdomen & core', 'Achilles', 'Other')),
    injury_week_start integer NOT NULL,
    injury_week_end integer NOT NULL,
    total_injury_weeks integer NOT NULL CHECK (total_injury_weeks >= 0),
    CHECK (injury_week_end = injury_week_start + total_injury_weeks),
    PRIMARY KEY (league_id, game_id, play_id),
    FOREIGN KEY (game_id, play_id, league_id, season_id) REFERENCES fact_plays (game_id, play_id, league_id, season_id),
    FOREIGN KEY (game_id, league_id, season_id, injury_week_start) REFERENCES dim_games (game_id, league_id, season_id, week),
    FOREIGN KEY (season_id, player_id, team_id) REFERENCES dim_players (season_id, player_id, team_id)
);
```

### Sideline Stats

One row per Player with at least one snap in a Game, counted by the Game Recorder while the Game is played rather than read from its Events ([ADR-0011](../adr/0011-sideline-stats-cross-checked.md)). His Snap Count is the actions played out on which he was among the Players on Field, kickoffs and onside kicks included. An action counts once, however many Plays it records; an action stopped by a foul before the snap does not count. His Player First Downs and Fourth Down Conversions are split into rushing, passing, and receiving. A Player with no row has 0 of each. Rows travel in a Game File's `sidelineStats` array. The Game check requires each Team's Snap Counts to add up to 11 for every Play that starts with a `snap`, `kickoff`, or `onsideKick` Event, no count above that number of Plays, each Player once, on his own Team, and receiving counts equal to passing counts. The Game Stats calculation and the stored-database audit require each Team's Player Rushing and Passing First Downs to equal its rushing and passing first downs, and its Players' Rushing and Passing Fourth Down Conversions to add up to its Fourth Down Conversions. Every Game's records carry their Sideline Stats.

```sql
CREATE TABLE fact_player_sideline_stats (
    game_id varchar(6) NOT NULL,
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    player_id varchar(6) NOT NULL,
    team_id varchar(3) NOT NULL,
    snaps integer NOT NULL CHECK (snaps >= 1),
    rush_first_downs integer NOT NULL CHECK (rush_first_downs >= 0),
    pass_first_downs integer NOT NULL CHECK (pass_first_downs >= 0),
    receiving_first_downs integer NOT NULL CHECK (receiving_first_downs >= 0),
    rush_fourth_down_conversions integer NOT NULL CHECK (rush_fourth_down_conversions BETWEEN 0 AND rush_first_downs),
    pass_fourth_down_conversions integer NOT NULL CHECK (pass_fourth_down_conversions BETWEEN 0 AND pass_first_downs),
    receiving_fourth_down_conversions integer NOT NULL
        CHECK (receiving_fourth_down_conversions BETWEEN 0 AND receiving_first_downs),
    PRIMARY KEY (game_id, league_id, season_id, player_id),
    FOREIGN KEY (game_id, league_id, season_id) REFERENCES dim_games (game_id, league_id, season_id),
    FOREIGN KEY (season_id, player_id, team_id) REFERENCES dim_players (season_id, player_id, team_id)
);
```

### Team Rank Metrics

Two wide tables hold Rank Metrics, one row per League, Season, Week, and Team, keyed by all four: `fact_team_rank_metrics` from the Team's own Team Game Stats, and `fact_team_rank_metrics_allowed` from its opponents' rows in the same Games. `games_played` counts the Team's Games through the Week. Only `fact_team_rank_metrics` has the Team Record: `games_won`, `games_lost`, and `games_tied`, which a check makes add up to `games_played`. It also has `division_rank` (1–4) and `conference_rank` (1–16, in seeding order); no two Teams of a Division or Conference share a place in a Week, and [Metric Reference](METRIC-REFERENCE.md) gives the ranking order. In both tables, each tracked metric *m* then has `{m}_total`, `{m}_per_game` (unrounded; null only when `games_played` is 0), `{m}_total_rank`, and `{m}_per_game_rank`. Rank 1 is the best Team; tied Teams share a rank and the next is skipped. A Week has rows for every Team of the Season's schedule once that Week and every earlier Week have all their Scheduled Games stored with Team Game Stats; a Team on bye keeps its previous totals.

`RANK_METRICS` in `src/rank-metrics.ts` lists the tracked metrics, their Team Game Stats sources, and their rank direction; [Metric Reference](METRIC-REFERENCE.md) describes them. `npm run stats:generate:rank-metrics` generates both tables at the end of `sql/schema.sql` and their standalone calculations in `sql/stats/`. Storing a League's Games rebuilds that League's rows. The stored-database audit (`db:validate`) recalculates both tables for every League and rejects a changed, missing, or extra row, a rank above the League's Team count, or Division and Conference ranks that do not run 1 to the group's Team count. Unlike Game Stats, Rank Metrics cannot be left unmaterialized: once a Week is complete, its rows must exist. The shape for one metric:

```sql
CREATE TABLE fact_team_rank_metrics (
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    week integer NOT NULL CHECK (week BETWEEN 1 AND 18),
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    games_played integer NOT NULL CHECK (games_played >= 0),
    points_total integer NOT NULL,
    points_per_game double CHECK ((points_per_game IS NULL) = (games_played = 0)),
    points_total_rank integer NOT NULL CHECK (points_total_rank >= 1),
    points_per_game_rank integer CHECK ((points_per_game_rank IS NULL) = (games_played = 0) AND points_per_game_rank >= 1),
    PRIMARY KEY (league_id, season_id, week, team_id),
    FOREIGN KEY (league_id, season_id) REFERENCES dim_leagues (league_id, season_id)
);
```

## JSON

Each object represents one SQL row. JSON field names match SQL column names; mapping to and from TypeScript uses the corresponding camel-case names. Team records are referenced by `team_id`, not embedded in a Game.

Example Team rows:

<!-- model-example: Team -->

```json
{"team_id": "CLE", "team_code": "tm01", "team_name": "Browns", "region": "Cleveland", "conference": "AFC", "division": "NORTH"}
```

<!-- model-example: Team -->

```json
{"team_id": "NE", "team_code": "tm02", "team_name": "Patriots", "region": "New England", "conference": "AFC", "division": "EAST"}
```

Example Game row referring to those Teams:

<!-- model-example: Game -->

```json
{"game_id": "gm0001", "league_id": "DEFAULT", "scheduled_game_id": "gm0001", "season_id": "2026", "week": 1, "home_team_id": "CLE", "away_team_id": "NE", "period_seconds": 900}
```

Team and Game JSON values are strings, except `week` and `period_seconds`, the length of each regulation Period in seconds, which are integers; `season_id` is a string even when it looks like a year. Validating an individual JSON object can check its fields and formats; uniqueness and the existence of referenced team rows depend on the database context.

### Player row

The 21 ratings are top-level SQL columns and JSON fields. The application groups them into `baseRatings` when mapping the row to TypeScript.

<!-- model-example: Player -->

```json
{
  "player_id": "pl1007",
  "season_id": "2026",
  "player_name": "Example Player",
  "team_id": "CLE",
  "age": 25,
  "position": "OL",
  "detailed_position": "LS",
  "player_unit": "kicking",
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

### Game State rows

Each flat JSON object contains all 16 fields using the SQL column names. Missing down and distance values are explicit nulls. Example initial state for Play 51:

<!-- model-example: GameState -->

```json
{
  "game_id": "gm0001",
  "league_id": "TEST",
  "season_id": "TEST",
  "play_id": 51,
  "game_state_sequence": 51,
  "home_team_id": "CLE",
  "away_team_id": "NE",
  "possession_team_id": "CLE",
  "home_score": 7,
  "away_score": 3,
  "home_timeouts": 2,
  "away_timeouts": 3,
  "down": 2,
  "yards_to_down": 6,
  "yards_to_goal": 40,
  "period": "Q2",
  "clock_seconds_remaining": 420,
  "clock_run_stop_status": "running"
}
```

Example OT final state after a six-second Play starting at 6:47 (407 seconds): the final Clock is 6:41 (401 seconds), with no invented elapsed time.

<!-- model-example: GameState -->
```json
{
  "game_id": "gm0001",
  "league_id": "TEST",
  "season_id": "TEST",
  "play_id": 999,
  "game_state_sequence": 999,
  "home_team_id": "CLE",
  "away_team_id": "NE",
  "possession_team_id": "CLE",
  "home_score": 3,
  "away_score": 0,
  "home_timeouts": 2,
  "away_timeouts": 2,
  "down": null,
  "yards_to_down": null,
  "yards_to_goal": 80,
  "period": "OT",
  "clock_seconds_remaining": 401,
  "clock_run_stop_status": "stopped"
}
```

Example final state (999 is a reserved marker, not a Play reference):

<!-- model-example: GameState -->

```json
{
  "game_id": "gm0001",
  "league_id": "TEST",
  "season_id": "TEST",
  "play_id": 999,
  "game_state_sequence": 999,
  "home_team_id": "CLE",
  "away_team_id": "NE",
  "possession_team_id": "CLE",
  "home_score": 7,
  "away_score": 3,
  "home_timeouts": 2,
  "away_timeouts": 3,
  "down": null,
  "yards_to_down": null,
  "yards_to_goal": 40,
  "period": "Q4",
  "clock_seconds_remaining": 0,
  "clock_run_stop_status": "expired"
}
```

### Play row

One flat object represents one SQL row; values retain the agreed Play Type spelling. The Initial Game State is a separate row with matching Game and Play IDs.

<!-- model-example: Play -->

```json
{
  "game_id": "gm0001",
  "league_id": "TEST",
  "season_id": "TEST",
  "play_id": 51,
  "drive_number": 8,
  "play_order": 1,
  "play_type": "rush",
  "play_duration_seconds": 6,
  "clock_run_stop_after_play": "running",
  "possession_team_id": "CLE",
  "main_player_id": "pl1000",
  "related_player_id": null,
  "related_player_team_id": null,
  "yard_gain": -2
}
```

### Event rows

An Event serializes as one flat SQL-row object. Names remain camelCase values while keys use snake_case. This independent Rush illustration assumes a CLE QB `pl1000`, CLE center `pl1001`, and NE tackler `pl1003`. The IDs demonstrate permitted gaps; ordering remains consecutive:

<!-- model-example: Event -->

```json
[
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 51,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": "pl1001",
    "related_player_team_id": "CLE",
    "event_yards": null,
    "event_id": 2,
    "event_order": 1,
    "event_name": "snap",
    "is_play_start": true,
    "is_play_end": false,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 51,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": null,
    "related_player_team_id": null,
    "event_yards": -2,
    "event_id": 7,
    "event_order": 2,
    "event_name": "run",
    "is_play_start": false,
    "is_play_end": false,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 51,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": "pl1003",
    "related_player_team_id": "NE",
    "event_yards": null,
    "event_id": 9,
    "event_order": 3,
    "event_name": "tackleInbounds",
    "is_play_start": false,
    "is_play_end": true,
    "event_details": null,
    "is_recorded": true
  }
]
```

Every Event object has all fourteen keys. Absent Player references, related Team, Event Yards, and Event Details use explicit nulls. Boundary markers and recorded status are JSON Booleans. Interpret sequence through `event_order`, not Event ID or database row-return order.

### Kickoff followed by a touchback

This example assumes an existing Game between CLE and NE, with CLE receiving, and an existing kicker `pl1103` on NE. Its Initial Game State assigns possession to CLE and has null down and distance. The Play and both Events can record the kicker as Related Player with no Main Player. The kick starts the Play; the separate touchback Event ends it.

The recorded Play uses zero game-clock seconds and leaves the Clock stopped. These values are supplied record data; this example does not define generation or Play participant-selection rules.

<!-- model-example: Play fixture=kickoff-touchback -->

```json
{
  "possession_team_id": "CLE",
  "main_player_id": null,
  "related_player_id": "pl1103",
  "related_player_team_id": "NE",
  "yard_gain": null,
  "game_id": "gm0001",
  "league_id": "TEST",
  "season_id": "TEST",
  "play_id": 1,
  "drive_number": null,
  "play_order": null,
  "play_type": "kickoff",
  "play_duration_seconds": 0,
  "clock_run_stop_after_play": "stopped"
}
```

<!-- model-example: Event fixture=kickoff-touchback -->

```json
[
  {
    "possession_team_id": "CLE",
    "main_player_id": null,
    "related_player_id": "pl1103",
    "related_player_team_id": "NE",
    "event_yards": -65,
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 20,
    "event_order": 1,
    "event_name": "kickoff",
    "is_play_start": true,
    "is_play_end": false,
    "event_details": null,
    "is_recorded": true
  },
  {
    "possession_team_id": "CLE",
    "main_player_id": null,
    "related_player_id": "pl1103",
    "related_player_team_id": "NE",
    "event_yards": null,
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 3,
    "event_order": 2,
    "event_name": "touchback",
    "is_play_start": false,
    "is_play_end": true,
    "event_details": null,
    "is_recorded": true
  }
]
```

`kickoff` and `touchback` illustrate the agreed sequence. This bound example has null Drive grouping and is checked against the shared fixture. The complete Event Name catalogue and sequences are defined in [Play Types](./PLAY-TYPES.md); completed-batch and stored-database validation enforce them.

## Model-adjustment JSON examples

These action records follow the DuckDB export in `tmp/play-type-examples`, with required Event metadata made explicit. The Pass loses eight yards before the fumble and gains nine after own recovery. The Play records +1, while the assist and tackle have null Event Yards.

<!-- model-example: Play -->
```json
{
  "game_id": "gm0102",
  "league_id": "TEST",
  "season_id": "TEST",
  "play_id": 1,
  "drive_number": 1,
  "play_order": 1,
  "play_type": "pass",
  "play_duration_seconds": 30,
  "clock_run_stop_after_play": "expired",
  "possession_team_id": "CLE",
  "main_player_id": "pl1000",
  "related_player_id": null,
  "related_player_team_id": null,
  "yard_gain": 1
}
```

<!-- model-example: Event -->
```json
[
  {
    "game_id": "gm0102",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 100,
    "event_order": 1,
    "event_name": "snap",
    "is_play_start": true,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": "pl1002",
    "related_player_team_id": "CLE",
    "event_yards": null,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0102",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 98,
    "event_order": 2,
    "event_name": "dropback",
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": null,
    "related_player_team_id": null,
    "event_yards": null,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0102",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 96,
    "event_order": 3,
    "event_name": "fumble",
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": null,
    "related_player_team_id": null,
    "event_yards": -8,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0102",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 94,
    "event_order": 4,
    "event_name": "fumbleRecovered",
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": null,
    "related_player_id": "pl1001",
    "related_player_team_id": "CLE",
    "event_yards": 9,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0102",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 92,
    "event_order": 5,
    "event_name": "tackleAssist",
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1001",
    "related_player_id": "pl1100",
    "related_player_team_id": "NE",
    "event_yards": null,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0102",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 90,
    "event_order": 6,
    "event_name": "tackleInbounds",
    "is_play_start": false,
    "is_play_end": true,
    "possession_team_id": "CLE",
    "main_player_id": "pl1001",
    "related_player_id": "pl1106",
    "related_player_team_id": "NE",
    "event_yards": null,
    "event_details": null,
    "is_recorded": true
  }
]
```

The following incomplete-pass Events belong to separate example Plays. They illustrate positive depth, negative depth, and unknown depth, all with zero Play Yard Gain.

<!-- model-example: Event -->
```json
[
  {
    "game_id": "gm0099",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 96,
    "event_order": 3,
    "event_name": "passIncomplete",
    "is_play_start": false,
    "is_play_end": true,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": "pl1001",
    "related_player_team_id": "CLE",
    "event_yards": 22,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0100",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 96,
    "event_order": 3,
    "event_name": "passIncomplete",
    "is_play_start": false,
    "is_play_end": true,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": "pl1001",
    "related_player_team_id": "CLE",
    "event_yards": -3,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0101",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 96,
    "event_order": 3,
    "event_name": "passIncomplete",
    "is_play_start": false,
    "is_play_end": true,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": "pl1001",
    "related_player_team_id": "CLE",
    "event_yards": null,
    "event_details": null,
    "is_recorded": true
  }
]
```

## Untimed conversion JSON example

The touchdown consumes the Period's remaining seconds. Its Extra Point stays in Q4 at 0:00, consumes zero seconds, and leaves the Clock expired. The final marker represents the supplied Rulebook completion decision, not a score-based decision by record validation.

<!-- model-example: Play -->
```json
[
  {
    "possession_team_id": "CLE",
    "main_player_id": "pl1001",
    "related_player_id": "pl1000",
    "related_player_team_id": "CLE",
    "yard_gain": 80,
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "drive_number": 1,
    "play_order": 1,
    "play_type": "rush",
    "play_duration_seconds": 15,
    "clock_run_stop_after_play": "expired"
  },
  {
    "possession_team_id": "CLE",
    "main_player_id": "pl1003",
    "related_player_id": null,
    "related_player_team_id": null,
    "yard_gain": null,
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 2,
    "drive_number": 1,
    "play_order": 2,
    "play_type": "extraPoint",
    "play_duration_seconds": 0,
    "clock_run_stop_after_play": "expired"
  }
]
```

<!-- model-example: GameState -->
```json
[
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "game_state_sequence": 1,
    "home_team_id": "CLE",
    "away_team_id": "NE",
    "possession_team_id": "CLE",
    "home_score": 0,
    "away_score": 3,
    "home_timeouts": 3,
    "away_timeouts": 0,
    "down": 1,
    "yards_to_down": 10,
    "yards_to_goal": 80,
    "period": "Q4",
    "clock_seconds_remaining": 15,
    "clock_run_stop_status": "stopped"
  },
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 2,
    "game_state_sequence": 2,
    "home_team_id": "CLE",
    "away_team_id": "NE",
    "possession_team_id": "CLE",
    "home_score": 6,
    "away_score": 3,
    "home_timeouts": 3,
    "away_timeouts": 0,
    "down": null,
    "yards_to_down": null,
    "yards_to_goal": 15,
    "period": "Q4",
    "clock_seconds_remaining": 0,
    "clock_run_stop_status": "expired"
  },
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 999,
    "game_state_sequence": 999,
    "home_team_id": "CLE",
    "away_team_id": "NE",
    "possession_team_id": "CLE",
    "home_score": 7,
    "away_score": 3,
    "home_timeouts": 3,
    "away_timeouts": 0,
    "down": null,
    "yards_to_down": null,
    "yards_to_goal": 72,
    "period": "Q4",
    "clock_seconds_remaining": 0,
    "clock_run_stop_status": "expired"
  }
]
```

## Signed own-recovery JSON example

These action records follow the DuckDB export, with required Event metadata made explicit. An eight-yard run followed by three yards backward after own recovery gives five Play Yard Gain. The recovery keeps its recovering Player as Related Player; the following assisted tackle names that Player as carrier. Loose-ball travel remains omitted.

<!-- model-example: Play -->
```json
{
  "game_id": "gm0057",
  "league_id": "TEST",
  "season_id": "TEST",
  "play_id": 1,
  "drive_number": 1,
  "play_order": 1,
  "play_type": "rush",
  "play_duration_seconds": 30,
  "clock_run_stop_after_play": "expired",
  "possession_team_id": "CLE",
  "main_player_id": "pl1000",
  "related_player_id": null,
  "related_player_team_id": null,
  "yard_gain": 5
}
```

<!-- model-example: Event -->
```json
[
  {
    "game_id": "gm0057",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 100,
    "event_order": 1,
    "event_name": "snap",
    "is_play_start": true,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": "pl1002",
    "related_player_team_id": "CLE",
    "event_yards": null,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0057",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 98,
    "event_order": 2,
    "event_name": "run",
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": null,
    "related_player_team_id": null,
    "event_yards": 8,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0057",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 96,
    "event_order": 3,
    "event_name": "fumble",
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": null,
    "related_player_team_id": null,
    "event_yards": null,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0057",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 94,
    "event_order": 4,
    "event_name": "fumbleRecovered",
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": null,
    "related_player_id": "pl1001",
    "related_player_team_id": "CLE",
    "event_yards": -3,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0057",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 92,
    "event_order": 5,
    "event_name": "tackleAssist",
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1001",
    "related_player_id": "pl1100",
    "related_player_team_id": "NE",
    "event_yards": null,
    "event_details": null,
    "is_recorded": true
  },
  {
    "game_id": "gm0057",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 1,
    "event_id": 90,
    "event_order": 6,
    "event_name": "tackleInbounds",
    "is_play_start": false,
    "is_play_end": true,
    "possession_team_id": "CLE",
    "main_player_id": "pl1001",
    "related_player_id": "pl1106",
    "related_player_team_id": "NE",
    "event_yards": null,
    "event_details": null,
    "is_recorded": true
  }
]
```

## Penalty JSON example

This independent example assumes a CLE QB `pl1000`, CLE lineman `pl1001`, and NE tackler `pl1003`. Accepted holding cancels a two-yard loss; the Penalty Play records the fouler and ten enforced yards. The flag stays between movement and tackle rather than moving to an outcome suffix. These rows are parser-checked examples; complete Game-record and database verification uses the shared fixture boundaries.

<!-- model-example: Play -->

```json
{
  "game_id": "gm0001",
  "league_id": "TEST",
  "season_id": "TEST",
  "play_id": 2,
  "drive_number": 1,
  "play_order": 1,
  "play_type": "penalty",
  "play_duration_seconds": 6,
  "clock_run_stop_after_play": "stopped",
  "possession_team_id": "CLE",
  "main_player_id": "pl1001",
  "related_player_id": null,
  "related_player_team_id": null,
  "yard_gain": -10
}
```

<!-- model-example: Event -->

```json
[
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 2,
    "event_id": 1,
    "event_order": 1,
    "event_name": "snap",
    "event_details": null,
    "is_recorded": false,
    "is_play_start": true,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": "pl1001",
    "related_player_team_id": "CLE",
    "event_yards": null
  },
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 2,
    "event_id": 2,
    "event_order": 2,
    "event_name": "run",
    "event_details": null,
    "is_recorded": false,
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": null,
    "related_player_team_id": null,
    "event_yards": -2
  },
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 2,
    "event_id": 3,
    "event_order": 3,
    "event_name": "flag",
    "event_details": "holding",
    "is_recorded": true,
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1001",
    "related_player_id": null,
    "related_player_team_id": null,
    "event_yards": null
  },
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 2,
    "event_id": 4,
    "event_order": 4,
    "event_name": "tackleInbounds",
    "event_details": null,
    "is_recorded": false,
    "is_play_start": false,
    "is_play_end": false,
    "possession_team_id": "CLE",
    "main_player_id": "pl1000",
    "related_player_id": "pl1003",
    "related_player_team_id": "NE",
    "event_yards": null
  },
  {
    "game_id": "gm0001",
    "league_id": "TEST",
    "season_id": "TEST",
    "play_id": 2,
    "event_id": 5,
    "event_order": 5,
    "event_name": "penaltyAccepted",
    "event_details": "scrimmage",
    "is_recorded": true,
    "is_play_start": false,
    "is_play_end": true,
    "possession_team_id": "CLE",
    "main_player_id": null,
    "related_player_id": null,
    "related_player_team_id": null,
    "event_yards": -10
  }
]
```

### Metric property and query structure

`PlayerMetrics` contains the Player passing, receiving, rushing, ball-security, return, kicking, punting, fair-catch, and defensive metric properties listed in the Metric Reference. Counts and sack yards are nonnegative integers; movement yardage and longest values are signed integers. Team metric properties include all of those except receiving and target properties, plus Team-only penalties and penalty yards, and derived net passing yards, total yards, and turnovers. Team-only advancement, down efficiency, two-point conversions, Drives, Drive start yards, and possession time have separate properties without Player counterparts. Penalties count every accepted foul against the Team, whether or not its flag names a Player. Shared metrics have mandatory named actors or award no credit without attribution.

<!-- BEGIN metric-property-table -->
| Property | SQL and JSON | Value | Team representation |
| --- | --- | --- | --- |
| passAttempts | pass_attempts | Nonnegative integer | Sum of Player totals |
| passCompletions | pass_completions | Nonnegative integer | Sum of Player totals |
| passYards | pass_yards | Signed integer | Sum of Player totals |
| passTouchdowns | pass_touchdowns | Nonnegative integer | Sum of Player totals |
| interceptionsThrown | interceptions_thrown | Nonnegative integer | Sum of Player totals |
| passLong | pass_long | Signed integer | Sum of Player totals |
| sacked | sacked | Nonnegative integer | Sum of Player totals |
| sackedYards | sacked_yards | Nonnegative integer | Sum of Player totals |
| targets | targets | Nonnegative integer | Player only |
| receptions | receptions | Nonnegative integer | Player only |
| receivingYards | receiving_yards | Signed integer | Player only |
| receivingTouchdowns | receiving_touchdowns | Nonnegative integer | Player only |
| receivingLong | receiving_long | Signed integer | Player only |
| rushAttempts | rush_attempts | Nonnegative integer | Sum of Player totals |
| rushYards | rush_yards | Signed integer | Sum of Player totals |
| rushTouchdowns | rush_touchdowns | Nonnegative integer | Sum of Player totals |
| rushLong | rush_long | Signed integer | Sum of Player totals |
| fumbles | fumbles | Nonnegative integer | Sum of Player totals |
| fumblesLost | fumbles_lost | Nonnegative integer | Sum of Player totals |
| passTwoPointConversions | pass_two_point_conversions | Nonnegative integer | Sum of Player totals |
| receivingTwoPointConversions | receiving_two_point_conversions | Nonnegative integer | Player only |
| rushTwoPointConversions | rush_two_point_conversions | Nonnegative integer | Sum of Player totals |
| pickSixesThrown | pick_sixes_thrown | Nonnegative integer | Sum of Player totals |
| offensiveFumbleReturns | offensive_fumble_returns | Nonnegative integer | Sum of Player totals |
| offensiveFumbleReturnYards | offensive_fumble_return_yards | Signed integer | Sum of Player totals |
| offensiveFumbleReturnTouchdowns | offensive_fumble_return_touchdowns | Nonnegative integer | Sum of Player totals |
| passTouchdowns40Plus | pass_touchdowns_40_plus | Nonnegative integer | Sum of Player totals |
| rushTouchdowns40Plus | rush_touchdowns_40_plus | Nonnegative integer | Sum of Player totals |
| receivingTouchdowns40Plus | receiving_touchdowns_40_plus | Nonnegative integer | Player only |
| kickReturns | kick_returns | Nonnegative integer | Sum of Player totals |
| kickReturnYards | kick_return_yards | Signed integer | Sum of Player totals |
| kickReturnTouchdowns | kick_return_touchdowns | Nonnegative integer | Sum of Player totals |
| kickReturnLong | kick_return_long | Signed integer | Sum of Player totals |
| puntReturns | punt_returns | Nonnegative integer | Sum of Player totals |
| puntReturnYards | punt_return_yards | Signed integer | Sum of Player totals |
| puntReturnTouchdowns | punt_return_touchdowns | Nonnegative integer | Sum of Player totals |
| puntReturnLong | punt_return_long | Signed integer | Sum of Player totals |
| interceptionReturnYards | interception_return_yards | Signed integer | Sum of Player totals |
| interceptionReturnTouchdowns | interception_return_touchdowns | Nonnegative integer | Sum of Player totals |
| interceptionReturnLong | interception_return_long | Signed integer | Sum of Player totals |
| fumbleReturns | fumble_returns | Nonnegative integer | Sum of Player totals |
| fumbleReturnYards | fumble_return_yards | Signed integer | Sum of Player totals |
| fumbleReturnTouchdowns | fumble_return_touchdowns | Nonnegative integer | Sum of Player totals |
| fumbleReturnLong | fumble_return_long | Signed integer | Sum of Player totals |
| fieldGoalReturns | field_goal_returns | Nonnegative integer | Sum of Player totals |
| fieldGoalReturnYards | field_goal_return_yards | Signed integer | Sum of Player totals |
| fieldGoalReturnTouchdowns | field_goal_return_touchdowns | Nonnegative integer | Sum of Player totals |
| fieldGoalReturnLong | field_goal_return_long | Signed integer | Sum of Player totals |
| fgAttempts0To19 | fg_attempts_0_19 | Nonnegative integer | Sum of Player totals |
| fgMade0To19 | fg_made_0_19 | Nonnegative integer | Sum of Player totals |
| fgAttempts20To29 | fg_attempts_20_29 | Nonnegative integer | Sum of Player totals |
| fgMade20To29 | fg_made_20_29 | Nonnegative integer | Sum of Player totals |
| fgAttempts30To39 | fg_attempts_30_39 | Nonnegative integer | Sum of Player totals |
| fgMade30To39 | fg_made_30_39 | Nonnegative integer | Sum of Player totals |
| fgAttempts40To49 | fg_attempts_40_49 | Nonnegative integer | Sum of Player totals |
| fgMade40To49 | fg_made_40_49 | Nonnegative integer | Sum of Player totals |
| fgAttempts50To59 | fg_attempts_50_59 | Nonnegative integer | Sum of Player totals |
| fgMade50To59 | fg_made_50_59 | Nonnegative integer | Sum of Player totals |
| fgAttempts60Plus | fg_attempts_60_plus | Nonnegative integer | Sum of Player totals |
| fgMade60Plus | fg_made_60_plus | Nonnegative integer | Sum of Player totals |
| fgBlocked | fg_blocked | Nonnegative integer | Sum of Player totals |
| fgLong | fg_long | Signed integer | Sum of Player totals |
| xpAttempts | xp_attempts | Nonnegative integer | Sum of Player totals |
| xpMade | xp_made | Nonnegative integer | Sum of Player totals |
| xpBlocked | xp_blocked | Nonnegative integer | Sum of Player totals |
| kickoffs | kickoffs | Nonnegative integer | Sum of Player totals |
| kickoffYards | kickoff_yards | Signed integer | Sum of Player totals |
| kickoffTouchbacks | kickoff_touchbacks | Nonnegative integer | Sum of Player totals |
| onsideKicks | onside_kicks | Nonnegative integer | Sum of Player totals |
| onsideKicksRecovered | onside_kicks_recovered | Nonnegative integer | Sum of Player totals |
| punts | punts | Nonnegative integer | Sum of Player totals |
| puntYards | punt_yards | Signed integer | Sum of Player totals |
| puntLong | punt_long | Signed integer | Sum of Player totals |
| puntsInside20 | punts_inside_20 | Nonnegative integer | Sum of Player totals |
| puntTouchbacks | punt_touchbacks | Nonnegative integer | Sum of Player totals |
| puntsBlocked | punts_blocked | Nonnegative integer | Sum of Player totals |
| fairCatches | fair_catches | Nonnegative integer | Sum of Player totals |
| tacklesSolo | tackles_solo | Nonnegative integer | Sum of Player totals |
| tacklesAssisted | tackles_assisted | Nonnegative integer | Sum of Player totals |
| tacklesForLoss | tackles_for_loss | Nonnegative integer | Sum of Player totals |
| sacks | sacks | Nonnegative integer | Sum of Player totals |
| interceptions | interceptions | Nonnegative integer | Sum of Player totals |
| forcedFumbles | forced_fumbles | Nonnegative integer | Sum of Player totals |
| fumbleRecoveries | fumble_recoveries | Nonnegative integer | Sum of Player totals |
| safeties | safeties | Nonnegative integer | Sum of Player totals |
| penalties | penalties | Nonnegative integer | Team only; every accepted foul against the Team |
| penaltyYards | penalty_yards | Nonnegative integer | Team only; every accepted foul against the Team |
| netPassYards | net_pass_yards | Signed integer | Derived Team total only |
| totalYards | total_yards | Signed integer | Derived Team total only |
| turnovers | turnovers | Nonnegative integer | Derived Team total only |
| firstDowns | first_downs | Nonnegative integer | Derived Team total only |
| firstDownsRush | first_downs_rush | Nonnegative integer | Derived Team total only |
| firstDownsPass | first_downs_pass | Nonnegative integer | Derived Team total only |
| firstDownsPenalty | first_downs_penalty | Nonnegative integer | Derived Team total only |
| thirdDownAttempts | third_down_attempts | Nonnegative integer | Derived Team total only |
| thirdDownConversions | third_down_conversions | Nonnegative integer | Derived Team total only |
| fourthDownAttempts | fourth_down_attempts | Nonnegative integer | Derived Team total only |
| fourthDownConversions | fourth_down_conversions | Nonnegative integer | Derived Team total only |
| twoPointAttempts | two_point_attempts | Nonnegative integer | Derived Team total only |
| twoPointMade | two_point_made | Nonnegative integer | Derived Team total only |
| drives | drives | Nonnegative integer | Derived Team total only |
| driveStartYards | drive_start_yards | Nonnegative integer | Derived Team total only |
| timeOfPossession | time_of_possession | Nonnegative integer | Derived Team total only |
<!-- END metric-property-table -->

The standalone Player and Team SELECT queries embed query-local WITH components: `offensive_movement`, `offensive_stat_credits`, `return_stat_credits`, `kicking_stat_credits`, `penalty_stat_credits`, and `defense_stat_credits` for independently authored attribution, `game_stat_credits` for their combined contributions, `game_stat_values` for aggregation and per-action longest, and `game_score_stats` for scoring. These names are not installed database objects. The schema contains the seven source tables, Sideline Stats included, and the two statistics fact tables; it creates no statistics helper views or replacement calculation objects. A return action is identified by its initiating return Event, and own-Team recovery movement retains that action until opponent possession. The source Event grammar retains its existing exclusions, including onside-kick fumbles. Kicking credit uses the kicker's Team, including the opponent of kickoff Event possession. Inside-20 evaluates the first awarded Game State after linked return continuations and enforcement, excluding an independent following foul. Field-goal longest directly maximizes recorded made distance; punt longest derives from signed punt movement. The executable Player and Team queries project these results alongside roster and scoring properties; they do not read stored summary rows. TypeScript uses its own ordered-action calculation. Return yards are excluded from offensive total yards; return touchdowns never also receive offensive touchdown credit. There is no separate interception-return count property: the specified interception count is a defensive metric implemented in defensive credit. `accepted_fouls` resolves accepted enforcement once for penalty attribution and advancement. `team_advancement_stats` and `team_possession_stats` calculate Team-only properties from ordered source records. Representation generation maintains property declarations, parsers, row mappings, SQL columns, and complete JSON examples without loading a calculator. Separate calculation generation composes standalone queries and eight smaller runnable examples from authoritative SQL sources and readable templates; `check:stats-generated` verifies that regeneration produces no changes. The [SQL usage guide](../../sql/README.md) explains direct execution, output shapes, regeneration, and explicit optional materialization. Both complete calculations return rows without inserting them into the fact tables. In-memory DuckDB tests verify actual schema objects and unchanged source records after repeated execution. Formulas are independently authored rather than generated from the TypeScript calculator.

### Player Game Stats JSON row

<!-- model-example: PlayerGameStats -->
```json
{
  "game_id": "gm0001",
  "league_id": "TEST",
  "season_id": "TEST",
  "player_id": "pl1000",
  "week": 1,
  "team_id": "CLE",
  "opponent_team_id": "NE",
  "games_played": 0,
  "snaps": 0,
  "rush_first_downs": 0,
  "pass_first_downs": 0,
  "receiving_first_downs": 0,
  "rush_fourth_down_conversions": 0,
  "pass_fourth_down_conversions": 0,
  "receiving_fourth_down_conversions": 0,
  "pass_attempts": 0,
  "pass_completions": 0,
  "pass_yards": 0,
  "pass_touchdowns": 0,
  "interceptions_thrown": 0,
  "pass_long": 0,
  "sacked": 0,
  "sacked_yards": 0,
  "targets": 0,
  "receptions": 0,
  "receiving_yards": 0,
  "receiving_touchdowns": 0,
  "receiving_long": 0,
  "rush_attempts": 0,
  "rush_yards": 0,
  "rush_touchdowns": 0,
  "rush_long": 0,
  "fumbles": 0,
  "fumbles_lost": 0,
  "kick_returns": 0,
  "kick_return_yards": 0,
  "kick_return_touchdowns": 0,
  "kick_return_long": 0,
  "punt_returns": 0,
  "punt_return_yards": 0,
  "punt_return_touchdowns": 0,
  "punt_return_long": 0,
  "interception_return_yards": 0,
  "interception_return_touchdowns": 0,
  "interception_return_long": 0,
  "fumble_returns": 0,
  "fumble_return_yards": 0,
  "fumble_return_touchdowns": 0,
  "fumble_return_long": 0,
  "field_goal_returns": 0,
  "field_goal_return_yards": 0,
  "field_goal_return_touchdowns": 0,
  "field_goal_return_long": 0,
  "fg_attempts_0_19": 0,
  "fg_made_0_19": 0,
  "fg_attempts_20_29": 0,
  "fg_made_20_29": 0,
  "fg_attempts_30_39": 0,
  "fg_made_30_39": 0,
  "fg_attempts_40_49": 0,
  "fg_made_40_49": 0,
  "fg_blocked": 0,
  "fg_long": 0,
  "xp_attempts": 0,
  "xp_made": 0,
  "kickoffs": 0,
  "kickoff_yards": 0,
  "kickoff_touchbacks": 0,
  "onside_kicks": 0,
  "onside_kicks_recovered": 0,
  "punts": 0,
  "punt_yards": 0,
  "punt_long": 0,
  "punts_inside_20": 0,
  "punt_touchbacks": 0,
  "punts_blocked": 0,
  "fair_catches": 0,
  "tackles_solo": 0,
  "tackles_assisted": 0,
  "tackles_for_loss": 0,
  "sacks": 0,
  "interceptions": 0,
  "forced_fumbles": 0,
  "fumble_recoveries": 0,
  "safeties": 0,
  "fg_attempts_50_59": 0,
  "fg_made_50_59": 0,
  "fg_attempts_60_plus": 0,
  "fg_made_60_plus": 0,
  "pass_two_point_conversions": 0,
  "receiving_two_point_conversions": 0,
  "rush_two_point_conversions": 0,
  "pick_sixes_thrown": 0,
  "offensive_fumble_returns": 0,
  "offensive_fumble_return_yards": 0,
  "offensive_fumble_return_touchdowns": 0,
  "pass_touchdowns_40_plus": 0,
  "rush_touchdowns_40_plus": 0,
  "receiving_touchdowns_40_plus": 0,
  "xp_blocked": 0
}
```

### Team Game Stats JSON row

<!-- model-example: TeamGameStats -->
```json
{
  "game_id": "gm0001",
  "league_id": "TEST",
  "season_id": "TEST",
  "team_id": "CLE",
  "week": 1,
  "opponent_team_id": "NE",
  "points": 7,
  "points_q1": 0,
  "points_q2": 0,
  "points_q3": 0,
  "points_q4": 7,
  "points_ot": 0,
  "pass_attempts": 0,
  "pass_completions": 0,
  "pass_yards": 0,
  "pass_touchdowns": 0,
  "interceptions_thrown": 0,
  "pass_long": 0,
  "sacked": 0,
  "sacked_yards": 0,
  "rush_attempts": 1,
  "rush_yards": 80,
  "rush_touchdowns": 1,
  "rush_long": 80,
  "fumbles": 0,
  "fumbles_lost": 0,
  "net_pass_yards": 0,
  "total_yards": 80,
  "turnovers": 0,
  "kick_returns": 1,
  "kick_return_yards": 20,
  "kick_return_touchdowns": 0,
  "kick_return_long": 20,
  "punt_returns": 0,
  "punt_return_yards": 0,
  "punt_return_touchdowns": 0,
  "punt_return_long": 0,
  "interception_return_yards": 0,
  "interception_return_touchdowns": 0,
  "interception_return_long": 0,
  "fumble_returns": 0,
  "fumble_return_yards": 0,
  "fumble_return_touchdowns": 0,
  "fumble_return_long": 0,
  "field_goal_returns": 0,
  "field_goal_return_yards": 0,
  "field_goal_return_touchdowns": 0,
  "field_goal_return_long": 0,
  "fg_attempts_0_19": 0,
  "fg_made_0_19": 0,
  "fg_attempts_20_29": 0,
  "fg_made_20_29": 0,
  "fg_attempts_30_39": 0,
  "fg_made_30_39": 0,
  "fg_attempts_40_49": 0,
  "fg_made_40_49": 0,
  "fg_blocked": 0,
  "fg_long": 0,
  "xp_attempts": 1,
  "xp_made": 1,
  "kickoffs": 1,
  "kickoff_yards": 65,
  "kickoff_touchbacks": 0,
  "onside_kicks": 0,
  "onside_kicks_recovered": 0,
  "punts": 0,
  "punt_yards": 0,
  "punt_long": 0,
  "punts_inside_20": 0,
  "punt_touchbacks": 0,
  "punts_blocked": 0,
  "fair_catches": 0,
  "penalties": 0,
  "penalty_yards": 0,
  "tackles_solo": 2,
  "tackles_assisted": 0,
  "tackles_for_loss": 0,
  "sacks": 0,
  "interceptions": 0,
  "forced_fumbles": 0,
  "fumble_recoveries": 0,
  "safeties": 0,
  "first_downs": 1,
  "first_downs_rush": 1,
  "first_downs_pass": 0,
  "first_downs_penalty": 0,
  "third_down_attempts": 0,
  "third_down_conversions": 0,
  "fourth_down_attempts": 0,
  "fourth_down_conversions": 0,
  "two_point_attempts": 0,
  "two_point_made": 0,
  "drives": 1,
  "drive_start_yards": 20,
  "time_of_possession": 15,
  "fg_attempts_50_59": 0,
  "fg_made_50_59": 0,
  "fg_attempts_60_plus": 0,
  "fg_made_60_plus": 0,
  "pass_two_point_conversions": 0,
  "rush_two_point_conversions": 0,
  "pick_sixes_thrown": 0,
  "offensive_fumble_returns": 0,
  "offensive_fumble_return_yards": 0,
  "offensive_fumble_return_touchdowns": 0,
  "pass_touchdowns_40_plus": 0,
  "rush_touchdowns_40_plus": 1,
  "xp_blocked": 0
}
```

## Appendix: Revision History

| Version | Date       | Summary of Changes                                           |
| ------- | ---------- | ------------------------------------------------------------ |
| 0.75 | 2026/12/16 | Replace `fact_player_snaps` with `fact_player_sideline_stats`, adding Player First Downs and Fourth Down Conversions by rushing, passing, and receiving; Player Game Stats carry them, and each Team's Player totals must equal its first downs and Fourth Down Conversions. |
| 0.74 | 2026/12/14 | Credit blocked punts and field goals to the blocker and defending Team. Add blocked extra points. |
| 0.73 | 2026/12/14 | Split long field goals and add conversion, pick six, recovery and long Touchdown metrics. |
| 0.72 | 2026/12/11 | Store each Game's regulation Period length (`period_seconds`) and always check Clocks against it; Game Files always carry `injuries` and every `injury` Event needs its row; every completed stored Game needs Game Stats; every Game's records carry Snap Counts. |
| 0.71 | 2026/12/11 | Add `fact_player_snaps`; `snaps` is a Player's Snap Count and `games_played` is 1 when it is above 0. |
| 0.70 | 2026/12/10 | Accept any same-Team OL as the snapper on Rush, Pass, and Two Point Conversion Plays. |
| 0.69 | 2026/12/09 | Add `division_rank` and `conference_rank` to `fact_team_rank_metrics`. |
| 0.68 | 2026/12/09 | Add the Team Record columns to `fact_team_rank_metrics`. |
| 0.67 | 2026/12/09 | Add `conference` and `division` to `dim_teams`. |
| 0.66 | 2026/12/09 | Key both Rank Metric tables by League, Season, Week, and Team. |
| 0.65 | 2026/12/09 | The stored-database audit recalculates Rank Metrics for every League. |
| 0.64 | 2026/12/09 | Add `fact_team_rank_metrics` and `fact_team_rank_metrics_allowed`: each Team's Week-by-Week Rank Metrics, own and Allowed. |
| 0.63 | 2026/12/09 | Add `fact_injury_players`: one row per simulated injury Event, with its Weeks out. |
| 0.62 | 2026/12/09 | Drop `injury_status` from `dim_players`: every Player starts the Season healthy. |
| 0.61 | 2026/12/09 | Add the `injury` Event and its Event Details check. |
| 0.60 | 2026/12/07 | Name the NFL fouls each Foul Name represents, not legacy names; offsetting always has its two flags. |
| 0.59 | 2026/12/06 | Key Games and their records by League and Game ID, so each League may reuse Game IDs. |
| 0.58 | 2026/12/06 | Say Conversion instead of Try. |
| 0.57 | 2026/12/05 | Add the Clock Play Type, standalone sequences, and Timeout Event Details. |
| 0.56 | 2026/12/05 | Bring the EnforcementSpot type and SQL check excerpt in line with the schema; enforcement before a free kick belongs to no Drive. |
| 0.55 | 2026/12/05 | Add the `kickEndOrFoulSpot` enforcement value. |
| 0.54 | 2026/12/05 | Place enforcement after a free kick outside all Drives. |
| 0.53 | 2026/12/05 | Record a spot foul's location on its flag Event Yards. |
| 0.52 | 2026/12/05 | Define the first-touch Event for Kickoffs. |
| 0.51 | 2026/12/04 | Rename foul category and foul type to Foul Name, the glossary term. |
| 0.50 | 2026/12/03 | Align the schema examples and seed mappings with Season and League storage. |
| 0.49 | 2026/12/03 | Require the 2026 Scheduled Game seed to match all current schedule rows exactly. |
| 0.48 | 2026/12/03 | Seed a default 2026 League with zero Games. |
| 0.47 | 2026/12/03 | Specify a seed-only cutover with empty simulation history. |
| 0.46 | 2026/12/03 | Record approval for Game record table changes and defer Player status tracking across Weeks. |
| 0.45 | 2026/12/03 | Record authorization for the six core table designs. |
| 0.44 | 2026/12/03 | Record the preference for readable denormalized rows, required Game identifiers, and per-entity review. |
| 0.43 | 2026/12/03 | Define target Season and League identities, same-Season references, and Game isolation. |
| 0.42 | 2026/12/03 | Make penalties and penalty yards Team-only; remove Player penalty properties and `unassigned_penalties` and `unassigned_penalty_yards`. |
| 0.41 | 2026/12/03 | Remove `unassigned_safeties`; blocked kicks end the action. |
| 0.40 | 2026/12/03 | Exclude fumbles from Two Point Conversion. |
| 0.39 | 2026/12/03 | Separate unchanged statistics representation and its generation from replaceable calculation and explicit formula auditing. |
| 0.38 | 2026/12/03 | Replace 11 installed statistics views with query-local WITH components in standalone Player/Team calculations and eight runnable examples; preserve tables, contracts, and formulas. |
| 0.37 | 2026/12/02 | Remove 66 unreachable unassigned Team properties from TypeScript, SQL, JSON examples, and the generated property catalog; retain three nonnegative unassigned metrics. |
| 0.36 | 2026/12/02 | Complete penalty and defensive structures, Team-only advancement and possession properties, and independently executable SQL views. |
| 0.35 | 2026/12/02 | Add 26 kicking/punting properties and explicit unassigned counterparts, independent SQL kicking credit, direct field-goal maximum, and final-award inside-20 grouping. |
| 0.34 | 2026/12/02 | Add 19 return properties, their explicit unassigned Team counterparts, independent return SQL, and shared generated metric structures. |
| 0.33 | 2026/12/02 | Add offensive statistics, explicit unassigned properties, independent SQL attribution, generated structures, and complete JSON examples; replace blanket recovery-as-rushing credit. |
| 0.32 | 2026/12/02 | Add PlayerGameStats and TeamGameStats identity, initial scoring and participation properties, JSON examples, and stored-summary constraints. |
| 0.31 | 2026/12/02 | Allow accurate stopped OT completion Clocks and constrain Games to one OT Period. |
| 0.30 | 2026/12/02 | Encode Event variants in the domain type and clarify Clock validation for copied continuation states. |
| 0.29 | 2026/12/01 | Add required Event details/recorded status, penalty catalogue, turnover classifications, split continuations, and matching storage examples. |
| 0.28 | 2026/12/01 | Allow signed movement after own-team fumble recovery while preserving ending and goal-line rules. |
| 0.27 | 2026/12/01 | Allow specialist substitutions and zero-clock Conversions with complete-record eligibility checks. |
| 0.26 | 2026/12/01 | Separate Event distance storage and define incomplete depth, assists, kneel losses, and recovery advances. |
| 0.25    | 2026/11/30 | Allow any same-Team OL to snap Punt, Extra Point, and Field Goal Plays regardless of Player Unit. |
| 0.24    | 2026/11/30 | Implement the eight-type catalogue, transition grouping, sequence validation, and current executable examples. |
| 0.23    | 2026/11/30 | Record the confirmed eight-type catalogue, conversion transition grouping, Yard Gain rules, and implementation migration boundary. |
| 0.22    | 2026/11/30 | Extend nullable transition grouping to conversions after transition-play touchdowns. |
| 0.21    | 2026/11/30 | Record nullable transition grouping as the agreed target, pending coordinated schema, parser, and fixture migration. |
| 0.20    | 2026/11/30 | Record agreed Rush and Kickoff Yard Gain conventions pending Play Type implementation. |
| 0.19    | 2026/11/28 | Mark JSON examples for parser validation and bind the kickoff example to its tested fixture. |
| 0.18    | 2026/11/28 | Rename the Main Player reference, allow independent Related Player references, and illustrate separate kickoff and touchback Events. |
| 0.17    | 2026/11/28 | Add shared possession, optional Player references and signed Yard Gain, Event boundary flags, roster and batch constraints, and rename Game State possession. |
| 0.16    | 2026/11/28 | Add core Event types, composite keys, Event Name validation, ordering and cardinality checks, and JSON representation. |
| 0.15    | 2026/11/27 | Add explicit SQL validation of the Play/Initial Game State one-to-one relationship, with final marker exemption. |
| 0.14    | 2026/11/27 | Add core Play types, SQL, JSON, and drive grouping and Clock rules. |
| 0.13    | 2026/11/27 | Add Game State types, composite identity, SQL constraints, and JSON rows. |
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

