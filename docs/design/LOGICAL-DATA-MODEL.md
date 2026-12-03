# Clash logical data model

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.36        | Draft  | 2026/12/02   |

This model defines Teams, Games, Players, Plays, Game States, Events, Player Game Stats, and Team Game Stats, following the [conceptual model](./CONCEPTUAL-MODEL.md) and the [Clash glossary](../../GLOSSARY.md). The [Play Type design](./PLAY-TYPES.md) defines the confirmed sequence, participant, and Yard Gain rules; completed-batch validation and stored-database auditing enforce those rules. Remaining details of Teams and Players are deferred. Drive is an optional grouping property of Play, not an entity.

## Database portability

The database engine can be switched between database management systems. The initial implementation uses DuckDB 2.0. Use ANSI SQL as the default. If an implementation requires a specific SQL dialect, prefer PostgreSQL over other dialects.

Properties that express the same domain concept use the same name across entities, including references and repeated attributes such as `possessionTeamId`. Different concepts use distinct names. SQL and JSON use snake-case equivalents of the TypeScript property names.

## Naming and mapping

Tables use star-schema naming: each table name is `dim_` or `fact_` plus the snake_case plural of its TypeScript type. Where star-schema convention would make stored data harder to read, legibility wins ([ADR-0001](../adr/0001-legibility-over-star-schema-purity.md)).

| Entity | TypeScript type | Table | JSON rows |
| --- | --- | --- | --- |
| Team | `Team` | `dim_teams` | `data/teams.json` |
| Player | `Player` | `dim_players` | `data/players.json` |
| Game | `Game` | `dim_games` | `data/games.json` |
| Game State | `GameState` | `fact_game_states` | Generated rows; flat JSON representation |
| Play | `Play` | `fact_plays` | Generated rows; flat JSON representation |
| Event | `Event` | `fact_events` | Generated rows; flat JSON representation |
| Player Game Stats | `PlayerGameStats` | `fact_player_game_stats` | Calculated rows; flat JSON representation |
| Team Game Stats | `TeamGameStats` | `fact_team_game_stats` | Calculated rows; flat JSON representation |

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

`Player` combines common fields with a union of valid position combinations, so TypeScript can reject conflicting combinations. `position` is the default simplified position; `detailedPosition` determines both it and `playerUnit`. A long snapper is `OL` / `LS` / `kicking`. Punt, Extra Point, and Field Goal snaps accept any same-Team Player with `position: "OL"`, including offense-unit linemen and kicking-unit long snappers. Snap eligibility does not change the Player’s classification. For Punt, Field Goal, Extra Point, Kickoff, and Onside Kick, the kicking Player may have Detailed Position K or P, without injury or roster-shortage conditions. Both retain Player Position K and Player Unit kicking. Kicker and punter in participant tables describe the action performed. Punt still requires the kicking Player to receive the snap; Field Goal and Extra Point retain their holder and same-Team OL snapper rules. Returner roles are not modeled.

`PlayerId` is `pl1000` through `pl9999` and stays with the Player when their team changes. `teamId` refers to the current team; transfer history is outside this slice. `playerName` is required and must contain a non-whitespace character. Player names need not be unique; a Player name is not a guaranteed unique identifier for an NFL Player. The initial model has no separate NFL Player ID.

Each of the 21 Base Ratings, including `hgt`, is a required integer from 0 to 100. `hgt` is a rating, not a height measurement. Age is a nonnegative whole number. Validate IDs, ages, ratings, names, and position combinations at data boundaries. The selected database engine may limit the range of its integer type. Values written to it must fit that range; no domain-specific upper age limit is defined.

### Game State

```ts
type PlayId = number & { readonly __brand: "PlayId" };

interface GameState {
  gameId: GameId;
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
- Every Play-associated state is initial. Non-conversions require positive Clock seconds; Conversions start with stopped positive time or expired zero time. The final state has zero seconds and expired status, or positive seconds and stopped status when its Period is OT. It retains the final possession and field position and has no down or yards to down. Its Period, Clock seconds, and Clock status equal the last Play’s ending values; ending seconds are the effective Initial Game State Clock minus Play duration, including elapsed time in copied continuation Plays. Completion is indicated by 999; there is no completion Boolean.

An incomplete Game has no final state; a completed Game has exactly one. Intermediate end-of-Play states are calculated by the Rulebook and are not stored here. The state before a Kickoff assigns possession to the receiving Team; Onside Kick assigns it to the kicking Team.

### Play

The model makes `driveNumber` and `playOrder` null together for Transition Plays: Kickoff, Onside Kick, continuation Fumble, post-turnover enforcement, and conversions after transition-play or defending-Team return touchdowns. Drive Plays retain positive values. Global Play numbering includes transitions; Drive numbering skips them. A conversion after a touchdown by the Drive's Team remains in that Drive. Grouping validation must check the preceding scoring context for conversions.

The Play Type values are `kickoff`, `rush`, `pass`, `punt`, `extraPoint`, `fieldGoal`, `twoPointConversion`, `onsideKick`, `interception`, `fumble`, and `penalty`. Kneel is a Rush branch. The declarations, SQL, row mapping, and bound JSON examples use this catalogue and paired nullable Drive grouping.

```ts
type PlayType =
  | "kickoff" | "rush" | "pass" | "punt"
  | "fieldGoal" | "extraPoint" | "twoPointConversion" | "onsideKick"
  | "interception" | "fumble" | "penalty";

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

type Play = ActionDetails & DriveGrouping & {
  yardGain: number | null;
  gameId: GameId;
  playId: PlayId;
  playType: PlayType;
  playDurationSeconds: number;
  clockRunStopAfterPlay: "running" | "stopped" | "expired";
};
```

Every key is required; Player references, `yardGain`, and paired Drive grouping allow null as described below. Identity is `(gameId, playId)`, using the existing validated `PlayId` range 1–998; 999 never identifies a Play. A Play and its Initial Game State are separate records with the same composite identity.

Drive numbers and Play numbers start at 1 and advance consecutively within a Game. `playOrder` starts at 1 and advances consecutively within each drive group. `driveNumber` is a positive integer grouping property for Drive Plays and null for Transition Plays, not a reference to a Drive entity. All Plays in a group have the same starting Possession Team. Transition Plays have no within-Drive order; the next offensive series starts a new Drive. A separate tack-on Penalty without turnover takes the next order in the existing Drive. Order counts stored Play rows, not snaps. Conversions use the scoring context described above.

Duration is a nonnegative integer of game-clock seconds consumed during the Play, excluding time between Plays. It cannot exceed the initial Clock's remaining seconds. If it equals those seconds, after-Play Clock status is expired; otherwise status is running or stopped. Validate these cross-record rules at the application boundary. Every Conversion is untimed and records zero game-clock seconds. With positive time remaining, its Initial Game State and after-Play Clock status are stopped, preserving the same time. At zero, both are expired. An expired Clock has no time remaining but may still permit a required Conversion.

For copied continuation states, the effective starting Clock is the preceding Play's effective ending Clock, rather than the copied snapshot value. Durations across the split consume one continuous Clock timeline; copying a state does not restore elapsed time.

A zero-clock Conversion immediately follows its Team's touchdown that consumed the Period's remaining time. It remains in the touchdown's Period, including OT, before the Rulebook advances the Period or completes the Game. A Conversion cannot be deferred into the next Period. If play continues after an expiring touchdown, the next recorded Play must be its Conversion; omitting it is permitted when the touchdown is the last Play. Every other Play Type requires positive initial Clock time.

The Rulebook decides whether the Game ends after the touchdown or a Conversion is required. It omits a final try whenever the try cannot affect the outcome, including an already-determined win or a deficit of at least three. Record validation does not infer complete overtime outcomes from scores alone. A Game has at most one OT Period: once OT starts, subsequent Game States remain in OT and its Clock cannot reset. A final OT Game State may retain positive Clock time with stopped status, matching the last Play’s ending Clock. Other Periods retain zero/expired final Clocks.

### Shared Play and Event attributes

Both entities use `mainPlayerId` for the former initial-player reference. Both entities require `possessionTeamId`. On Play it normally matches the Initial Game State; on Event it identifies possession immediately before the Event. A continuation Fumble following an Interception has its own state identity but copies the Interception's state values; its Play possession still identifies the returning Team. Both possession and any related-player Team must be participants in the Game. Game State also uses `possessionTeamId`, replacing its former possession property name.

All keys are present. The permitted Player combinations are:

| Main Player | Related Player | Related Player Team |
| --- | --- | --- |
| null | null | null |
| Player ID | null | null |
| null | Player ID | Team ID |
| Player ID | Different Player ID | Team ID |

Player IDs reference existing Players. The Main Player belongs to the Possession Team; the Related Player belongs to `relatedPlayerTeamId`. The Related Player may belong to either Game Team and does not require a Main Player. When both Players are present, their IDs differ. Membership is checked against the current roster. Play participant-selection rules remain deferred.

`yardGain` on Play and `eventYards` on Event are distinct required properties whose values may be null. Both accept signed whole numbers in the SQL integer range, −2147483648 through 2147483647. Event Yards is measured in its Possession Team's direction. Rush, Pass, Interception, and Fumble Play Yard Gain records net movement in the starting Team's direction, including direct dropback fumble loss and signed own-recovery movement. Kneel Event Yards and Play Yard Gain match and are exactly −1 or −2; kneels reaching the offense's own goal line are excluded. A good Field Goal records NFL kick distance on the Play. Penalty Play Yard Gain equals actual enforced yards, or zero for offsetting. Other Field Goal outcomes and other kick or conversion Play Types record null Play Yard Gain.

An incomplete pass records intended depth in Event Yards, including negative, zero, or null for unknown. No field-position cap applies. Depth never contributes to net movement. A direct dropback fumble records a loss from −10 through −2 inclusive on the fumble Event in Pass and Two Point Conversion. Sack-fumbles retain the sack's loss without counting it twice.

Every `fumbleRecovered` records required signed whole-number Event Yards for movement after securing the ball, measured from the recovery spot. Positive means forward, negative means backward, and zero means no movement. Null is invalid; separate loose-ball movement before recovery remains omitted. The recoverer remains Related Player, with no Main Player. This applies in Rush, Pass, Two Point Conversion, Punt, and Field Goal, including second-fumble recoveries and defending-Team own recoveries. Nonzero movement uses ordinary named endings, and tackles may have an assist. Backward recovery movement cannot score directly. Playerless inbounds tackles are permitted only for zero movement; named zero-movement endings remain valid. A recoverer may fumble again after backward movement within the two-fumble limit. A second own recovery may move but cannot lead to a third fumble. With field-position context, movement cannot reach or cross the recovering Team's own goal line because recovery safeties remain excluded. The opposing goal-line bound and scoring rules remain unchanged. Effective lost-fumble actions use Fumble classification; lost fumbles during returns start separate continuation Plays. Conversion success uses `twoPointConversionGood` instead of touchdown; opponent recovery fails without return. Statistical allocation follows the continuing action family in the [Metric Reference](METRIC-REFERENCE.md), preserving earlier offensive credit and treating opponent recovery movement as returns. No separate recovery-yardage category is used.

An optional `tackleAssist` immediately precedes a named inbounds or outbounds tackle, repeating its carrier and possession and naming a distinct opposing tackler. It has null Event Yards and neither boundary marker. At most one assist is allowed per tackle; playerless tackles never allow it. The [Play Type tables](./PLAY-TYPES.md) own the complete branch rules.

Play Yard Gain is not a universal sum of Event values. Touchback net distance uses supplied initial and awarded field position; stored auditing obtains the award from the next Game State. A supplied actual Field Goal distance can validate successful kick length without assuming a fixed holder offset. Do not require ordinary Play movement to equal next-Game-State field position: the Rulebook adjudicates the award, including penalties.

Boundary parsers validate formats, integer values, null combinations, and distinct Player IDs. `checkActionDetails` validates Game participation and current Player membership. `checkEvents` applies those checks to the complete Play and Event batch using supplied Games and Players. `checkPlays` and `checkGameStates` enforce Play/Initial Game State agreement except the explicitly copied continuation state. Its distinct identity and copied values remain validated without assuming a mid-action snapshot. `checkEvents` validates historical Event order and returns effective possession and the recorded touchdown-scoring Team. Cancelled turnover and scoring Events remain historical records but do not award possession or points. Post-Play contexts separately carry Rulebook-adjudicated possession: the database audit uses the next Game State for implicit fourth-down or unblocked missed-Field-Goal outcomes, without inventing possession-change Events. It also checks final possession and Clock against the last Play and same-Period Clock continuity. Formations and Play participant selection remain deferred.

### Event

```ts
// Category keys are defined in src/penalties.ts.
type FoulType = keyof typeof foulTypes;
type EnforcementSpot = "scrimmage" | "spotFoul" | "tackOn";
type EventDetails = FoulType | EnforcementSpot;

type EventId = number & { readonly __brand: 'EventId' };
type ActionEventName = string & { readonly __brand: 'ActionEventName' };
type EventName = ActionEventName | 'flag' | 'penaltyAccepted' | 'penaltyDeclined' | 'penaltiesOffset';
type EventIdentity = {
  gameId: GameId;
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
    | { eventName: 'flag'; eventDetails: FoulType; isRecorded: true; eventYards: null }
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

### Penalty Event Details

The canonical catalogue in [`src/penalties.ts`](../../src/penalties.ts) defines `FoulType`. Named-Player flags require exactly one fouler: Main Player on the Event Possession Team, or Related Player on the opponent with its Team. Unnamed Team variants require both Players and Related Player Team to be null; their prefix identifies the fouling side relative to Event possession. No fouling-Team column or flag reference is stored.

| Named-Player `eventDetails` | Legacy names represented |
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
| `delayOfGame` | Delay of game with named Player |
| `tooManyMenOnField` | Too many men on the field with named Player |
| `illegalFormation` | Illegal formation with named Player |
| `unsportsmanlikeConduct` | Unsportsmanlike conduct; Taunting |
| `ineligibleReceiverDownfield` | Ineligible receiver downfield on a pass |
| `ineligibleKickingPlayerDownfield` | Ineligible man downfield on a punt |
| `illegalBlock` | Chop block; Illegal blindside block; Illegal low block; Clipping; Illegal crackback block |
| `illegalSubstitution` | Illegal Substitution |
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
| `flag` | One supported foul category | null | As above | TRUE |
| `penaltyAccepted` | `scrimmage`, `spotFoul`, or `tackOn` | Actual signed enforcement | None | TRUE |
| `penaltyDeclined` | null | null | None | TRUE |
| `penaltiesOffset` | null | null | None | TRUE |
| Other Names | null | Existing action-specific value | Existing action-specific Players | TRUE or permitted cancellation |

Actual acceptance yards reflect half-distance and ball-on-the-one adjustments. Negative means against the acceptance Event's Possession Team; positive favors that Team. The categories intentionally merge some NFL subtypes while retaining the recorded enforcement. Coach/staff misconduct and kick-touching variants are excluded.

### Penalty and turnover batch constraints

A flag stays at its actual sequence position, including relative to historical possession changes. Flags and outcomes need not be adjacent and individual outcomes do not link to flags. Acceptance and decline describe their effect on the action. At most two flags and one acceptance apply across the original action and immediately following enforcement Play together. Allowed outcome combinations are one decline, one acceptance, two declines, decline then acceptance, or offsetting. Unknown legacy offsetting cases may omit their unknown flags and Players.

FALSE action Events remain in the historical grammar but their result contributes no statistics, score, or effective possession. Require acceptance or offsetting in the same Play, or acceptance in the immediately following Penalty Play. Only-declined and penalty-free action remains recorded. Acceptance need not cancel all action, and cancellation alone does not undo elapsed time. The final penalty outcome is the final Event and Play End in its containing Play.

A penalty cancelling the original action, including its interception or lost fumble, is one Penalty Play. When an effective turnover stands, enforcement is a separate Penalty Play. A preserved run with tack-on enforcement also uses a following Penalty Play. Its flag stays in the original action if it occurred there; a later flag belongs to the following Penalty Play. Penalty Play Players identify the fouler in the appropriate slot; offsetting uses both Teams' foulers when known. Accepted Penalty Yard Gain is enforcement yards, offsetting is zero, and declined fouls preserve the original Play Type and participants.

An effective interception or first lost fumble reclassifies the original action as Interception or Fumble. Interception Play Players are passer and interceptor; Fumble Play Players are fumbler and opposing recoverer, or null Related Player/Team for an unrecovered end-zone touchback. A second lost fumble during a return starts a new Fumble Play at `fumble`; the preceding return ends the original Play. Own-Team recovery stays in the current type. Apply the split after Interception, Fumble, Punt, Kickoff, and Field Goal returns. Two Point Conversion retains its failed-turnover exception without a defensive return or possession change.

Continuation Fumble and post-turnover Penalty Plays have paired null Drive fields. A Fumble following an Interception has a separately identified Initial Game State copying the Interception's nonidentity values. Preserve its Play's actual starting Possession Team even when the copied state differs. State generation and Rulebook determination of Down, awards, and timing remain outside scope.

## Completed-Game statistics

Statistical definitions and formulas are owned by the [Metric Reference](METRIC-REFERENCE.md). The completed feature implements all specified metrics across TypeScript properties and parsers, SQL columns and queries, and JSON row representations, including provisional participation and nullable snaps. There is no fictional Player for unassigned Team credit.

| Entity | Key | Properties in addition to its key |
| --- | --- | --- |
| PlayerGameStats | Game and Player | Week, Team, opponent Team, provisional games played, pending snaps, offensive production, ball-security, return, kicking, punting, and fair-catch metrics |
| TeamGameStats | Game and Team | Week, opponent Team, final points, Q1–Q4 and OT points, shared production metrics and explicit unassigned properties, net passing yards, total yards, turnovers |

```ts
interface GameStatsIdentity {
  gameId: GameId;
  week: Week;
  teamId: TeamId;
  opponentTeamId: TeamId;
}
interface PlayerGameStats extends GameStatsIdentity, PlayerMetrics {
  playerId: PlayerId;
  gamesPlayed: 0 | 1;
  snaps: null;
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

SQL and JSON use snake_case. Summary tables enforce their composite primary keys, Game/Team references, Player membership, distinct Team/opponent values, Week range, nonnegative integer scores, binary games played, and null snaps. The stored-database audit enforces source Game Week and opponent membership, completed-Game status, full roster coverage, exactly two Team rows, and equality with recalculated values whenever either summary set has been materialized. Games with no materialized summaries remain valid.

The completed-Game calculator reuses whole-Game validation, requires the final Game State, and rejects duplicate roster identities. SQL calculations select completed Games from validated stored records and do not depend on materialized summary tables. The contribution proxy includes every implemented Player metric, including negative values. Scores are Team-only and have no unassigned counterpart.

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
    UNIQUE (player_id, team_id),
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

### Game States

`fact_game_states` contains simulation-generated rows. The additional unique key on `dim_games` enables a composite foreign key to enforce that copied Team IDs agree with their Game.

```sql
ALTER TABLE dim_games
    ADD CONSTRAINT dim_games_state_team_reference
    UNIQUE (game_id, home_team_id, away_team_id);

CREATE TABLE fact_game_states (
    game_id varchar(6) NOT NULL,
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
    PRIMARY KEY (game_id, play_id),
    FOREIGN KEY (game_id, home_team_id, away_team_id)
        REFERENCES dim_games (game_id, home_team_id, away_team_id),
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
        -- Completed-record auditing restricts zero-clock initial states to eligible Conversions.
    )
);
```

For an implementation that cannot add a unique constraint with `ALTER TABLE`, declare that unique key when creating `dim_games`. These definitions describe the logical schema, not a migration to an existing database.

Application validation checks that states numbered 1–998 reference existing Plays in the same Game; 999 is exempt. It also checks null down/distance for Kickoff, Onside Kick, and conversion Play Types, the Rulebook's Period-length limit, and that final-state existence agrees with completion. Standalone parsing and SQL row checks admit 0/expired because Game State has no Play Type or predecessor. Complete-record validation checks conversion eligibility, matching Period, and the expiring touchdown; PlayContext includes the existing Period and Clock status. The stored database audit applies those checks too. No new Game State field or type is needed. The primary key allows at most one final state per Game. SQL enforces the remaining value and relationship rules above.

The one-to-one Play/Initial Game State relationship uses the full `(game_id, play_id)` key. Primary keys enforce at most one record per side. The [SQL relationship validation query](../../database/validate-play-states.sql) detects missing partners in either direction and invalid possession mismatches, exempting final Game State 999 and the explicitly permitted copied continuation state. The [SQL Clock validation query](../../database/validate-game-clocks.sql) checks final Clock continuity, including copied continuation Plays, and rejects leaving or restarting OT. Run `npm run db:validate` after writing a complete batch; database rebuilds run it before replacing the database. This is a validation step, not an immediate cross-table insertion constraint: inserting the two separate records can temporarily leave one side unmatched. TypeScript's `checkGameStates` rejects duplicate identities and missing partners before accepting a complete Game's records.

### Plays

```sql
CREATE TABLE fact_plays (
    game_id varchar(6) NOT NULL REFERENCES dim_games (game_id),
    play_id integer NOT NULL CHECK (play_id BETWEEN 1 AND 998),
    drive_number integer CHECK (drive_number > 0),
    play_order integer CHECK (play_order > 0),
    play_type varchar(18) NOT NULL CHECK (play_type IN (
        'kickoff', 'pass', 'rush', 'punt', 'fieldGoal',
        'extraPoint', 'twoPointConversion', 'onsideKick', 'penalty', 'interception', 'fumble'
    )),
    play_duration_seconds integer NOT NULL CHECK (play_duration_seconds >= 0),
    clock_run_stop_after_play varchar(7) NOT NULL
        CHECK (clock_run_stop_after_play IN ('running', 'stopped', 'expired')),
    possession_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    main_player_id varchar(6),
    related_player_id varchar(6),
    related_player_team_id varchar(3),
    yard_gain integer,
    FOREIGN KEY (main_player_id, possession_team_id) REFERENCES dim_players (player_id, team_id),
    FOREIGN KEY (related_player_id, related_player_team_id) REFERENCES dim_players (player_id, team_id),
    CHECK ((related_player_id IS NULL AND related_player_team_id IS NULL) OR
           (related_player_id IS NOT NULL AND related_player_team_id IS NOT NULL)),
    CHECK (main_player_id <> related_player_id),
    PRIMARY KEY (game_id, play_id),
    CHECK ((drive_number IS NULL AND play_order IS NULL) OR (drive_number IS NOT NULL AND play_order IS NOT NULL)),
    CHECK (CASE WHEN play_type IN ('kickoff', 'onsideKick') THEN drive_number IS NULL
                WHEN play_type IN ('extraPoint', 'twoPointConversion', 'penalty', 'fumble') THEN TRUE
                ELSE drive_number IS NOT NULL END),
    UNIQUE (game_id, drive_number, play_order)
);
```

SQL enforces required fields, row-level ranges, allowed values, the Game reference, and unique order within a drive group. Application validation checks consecutive numbering, a matching Initial Game State, duration and Clock consistency, and common possession within each drive group. There is no Drive table or Drive foreign key. Composite Player foreign keys reference `(player_id, team_id)` and enforce current membership; null combinations and distinct Players are checked per row. Game participation is checked after the batch by [the action-Team validation query](../../database/validate-action-teams.sql). Game State's existing conditional Play-reference validation remains in application code because its final-state marker 999 is exempt.

### Events

```sql
CREATE TABLE fact_events (
    game_id varchar(6) NOT NULL,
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
    -- and NULL on tackleAssist and other non-distance Events.
    event_yards integer,
    event_details varchar,
    is_recorded boolean NOT NULL,
    FOREIGN KEY (main_player_id, possession_team_id) REFERENCES dim_players (player_id, team_id),
    FOREIGN KEY (related_player_id, related_player_team_id) REFERENCES dim_players (player_id, team_id),
    CHECK ((related_player_id IS NULL AND related_player_team_id IS NULL) OR
           (related_player_id IS NOT NULL AND related_player_team_id IS NOT NULL)),
    CHECK (main_player_id <> related_player_id),
    PRIMARY KEY (game_id, play_id, event_id),
    FOREIGN KEY (game_id, play_id) REFERENCES fact_plays (game_id, play_id),
    UNIQUE (game_id, play_id, event_order),
    CHECK (event_name SIMILAR TO '[a-z][A-Za-z0-9]*'),
    CHECK (CHAR_LENGTH(event_name) <= 60),
    CONSTRAINT fact_events_penalty_details CHECK (
        CASE WHEN event_name = 'flag' THEN
            event_details IS NOT NULL AND event_details IN ('holding', 'passInterference', 'unnecessaryRoughness', 'illegalBlockInTheBack', 'roughingThePasser', 'illegalUseOfHands', 'faceMask', 'illegalContact', 'falseStart', 'neutralZoneInfraction', 'offsides', 'illegalMotion', 'delayOfGame', 'tooManyMenOnField', 'illegalFormation', 'unsportsmanlikeConduct', 'ineligibleReceiverDownfield', 'ineligibleKickingPlayerDownfield', 'illegalBlock', 'illegalSubstitution', 'illegalTouching', 'offensiveDelayOfGame', 'defensiveDelayOfGame', 'offensiveTooManyMenOnField', 'defensiveTooManyMenOnField', 'offensiveIllegalFormation')
            AND event_yards IS NULL AND is_recorded
        WHEN event_name = 'penaltyAccepted' THEN
            event_details IS NOT NULL AND event_details IN ('scrimmage', 'spotFoul', 'tackOn')
            AND event_yards IS NOT NULL AND is_recorded
            AND main_player_id IS NULL AND related_player_id IS NULL
        WHEN event_name IN ('penaltyDeclined', 'penaltiesOffset') THEN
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

## JSON

Each object represents one SQL row. JSON field names match SQL column names; mapping to and from TypeScript uses the corresponding camel-case names. Team records are referenced by `team_id`, not embedded in a Game.

Example Team rows:

<!-- model-example: Team -->

```json
{"team_id": "CLE", "team_code": "tm01", "team_name": "Browns", "region": "Cleveland"}
```

<!-- model-example: Team -->

```json
{"team_id": "NE", "team_code": "tm02", "team_name": "Patriots", "region": "New England"}
```

Example Game row referring to those Teams:

<!-- model-example: Game -->

```json
{"game_id": "gm0001", "season_id": "2026", "week": 1, "home_team_id": "CLE", "away_team_id": "NE"}
```

Team and Game JSON values are strings, except `week`, which is an integer; `season_id` is a string even when it looks like a year. Validating an individual JSON object can check its fields and formats; uniqueness and the existence of referenced team rows depend on the database context.

### Player row

The 21 ratings are top-level SQL columns and JSON fields. The application groups them into `baseRatings` when mapping the row to TypeScript.

<!-- model-example: Player -->

```json
{
  "player_id": "pl1007",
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

### Game State rows

Each flat JSON object contains all 16 fields using the SQL column names. Missing down and distance values are explicit nulls. Example initial state for Play 51:

<!-- model-example: GameState -->

```json
{
  "game_id": "gm0001",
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
  "play_id": 999,
  "game_state_sequence": 999,
  "home_team_id": "CLE",
  "away_team_id": "NE",
  "possession_team_id": "CLE",
  "home_score": 3,
  "away_score": 0,
  "home_timeouts": 3,
  "away_timeouts": 3,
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

This example assumes an existing Game between CLE and NE, with CLE receiving, and an existing kicker `pl1002` on NE. Its Initial Game State assigns possession to CLE and has null down and distance. The Play and both Events can record the kicker as Related Player with no Main Player. The kick starts the Play; the separate touchback Event ends it.

The recorded Play uses zero game-clock seconds and leaves the Clock stopped. These values are supplied record data; this example does not define generation or Play participant-selection rules.

<!-- model-example: Play fixture=kickoff-touchback -->

```json
{
  "possession_team_id": "CLE",
  "main_player_id": null,
  "related_player_id": "pl1002",
  "related_player_team_id": "NE",
  "yard_gain": null,
  "game_id": "gm0001",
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
    "related_player_id": "pl1002",
    "related_player_team_id": "NE",
    "event_yards": -65,
    "game_id": "gm0001",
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
    "related_player_id": "pl1002",
    "related_player_team_id": "NE",
    "event_yards": null,
    "game_id": "gm0001",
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

`PlayerMetrics` contains the Player passing, receiving, rushing, ball-security, return, kicking, punting, fair-catch, penalty, and defensive metric properties listed in the Metric Reference. Counts and sack yards are nonnegative integers; movement yardage and longest values are signed integers. Team metric properties include all of those except receiving and target properties, plus explicit `unassigned` counterparts for every shared metric and derived net passing yards, total yards, and turnovers. Team-only advancement, down efficiency, two-point conversions, Drives, Drive start yards, and possession time have separate properties without Player or unassigned counterparts. Unassigned longest properties are nullable; all other unassigned properties are nonnull integers. For example, `unassignedPassYards` maps to `unassigned_pass_yards`, and `unassignedRushLong` maps to `unassigned_rush_long`.

<!-- BEGIN metric-property-table -->
| Property | SQL and JSON | Value | Team representation |
| --- | --- | --- | --- |
| passAttempts | pass_attempts | Nonnegative integer | Full total and explicit unassigned property |
| passCompletions | pass_completions | Nonnegative integer | Full total and explicit unassigned property |
| passYards | pass_yards | Signed integer | Full total and explicit unassigned property |
| passTouchdowns | pass_touchdowns | Nonnegative integer | Full total and explicit unassigned property |
| interceptionsThrown | interceptions_thrown | Nonnegative integer | Full total and explicit unassigned property |
| passLong | pass_long | Signed integer | Full total and explicit unassigned property |
| sacked | sacked | Nonnegative integer | Full total and explicit unassigned property |
| sackedYards | sacked_yards | Nonnegative integer | Full total and explicit unassigned property |
| targets | targets | Nonnegative integer | Player only |
| receptions | receptions | Nonnegative integer | Player only |
| receivingYards | receiving_yards | Signed integer | Player only |
| receivingTouchdowns | receiving_touchdowns | Nonnegative integer | Player only |
| receivingLong | receiving_long | Signed integer | Player only |
| rushAttempts | rush_attempts | Nonnegative integer | Full total and explicit unassigned property |
| rushYards | rush_yards | Signed integer | Full total and explicit unassigned property |
| rushTouchdowns | rush_touchdowns | Nonnegative integer | Full total and explicit unassigned property |
| rushLong | rush_long | Signed integer | Full total and explicit unassigned property |
| fumbles | fumbles | Nonnegative integer | Full total and explicit unassigned property |
| fumblesLost | fumbles_lost | Nonnegative integer | Full total and explicit unassigned property |
| kickReturns | kick_returns | Nonnegative integer | Full total and explicit unassigned property |
| kickReturnYards | kick_return_yards | Signed integer | Full total and explicit unassigned property |
| kickReturnTouchdowns | kick_return_touchdowns | Nonnegative integer | Full total and explicit unassigned property |
| kickReturnLong | kick_return_long | Signed integer | Full total and explicit unassigned property |
| puntReturns | punt_returns | Nonnegative integer | Full total and explicit unassigned property |
| puntReturnYards | punt_return_yards | Signed integer | Full total and explicit unassigned property |
| puntReturnTouchdowns | punt_return_touchdowns | Nonnegative integer | Full total and explicit unassigned property |
| puntReturnLong | punt_return_long | Signed integer | Full total and explicit unassigned property |
| interceptionReturnYards | interception_return_yards | Signed integer | Full total and explicit unassigned property |
| interceptionReturnTouchdowns | interception_return_touchdowns | Nonnegative integer | Full total and explicit unassigned property |
| interceptionReturnLong | interception_return_long | Signed integer | Full total and explicit unassigned property |
| fumbleReturns | fumble_returns | Nonnegative integer | Full total and explicit unassigned property |
| fumbleReturnYards | fumble_return_yards | Signed integer | Full total and explicit unassigned property |
| fumbleReturnTouchdowns | fumble_return_touchdowns | Nonnegative integer | Full total and explicit unassigned property |
| fumbleReturnLong | fumble_return_long | Signed integer | Full total and explicit unassigned property |
| fieldGoalReturns | field_goal_returns | Nonnegative integer | Full total and explicit unassigned property |
| fieldGoalReturnYards | field_goal_return_yards | Signed integer | Full total and explicit unassigned property |
| fieldGoalReturnTouchdowns | field_goal_return_touchdowns | Nonnegative integer | Full total and explicit unassigned property |
| fieldGoalReturnLong | field_goal_return_long | Signed integer | Full total and explicit unassigned property |
| fgAttempts0To19 | fg_attempts_0_19 | Nonnegative integer | Full total and explicit unassigned property |
| fgMade0To19 | fg_made_0_19 | Nonnegative integer | Full total and explicit unassigned property |
| fgAttempts20To29 | fg_attempts_20_29 | Nonnegative integer | Full total and explicit unassigned property |
| fgMade20To29 | fg_made_20_29 | Nonnegative integer | Full total and explicit unassigned property |
| fgAttempts30To39 | fg_attempts_30_39 | Nonnegative integer | Full total and explicit unassigned property |
| fgMade30To39 | fg_made_30_39 | Nonnegative integer | Full total and explicit unassigned property |
| fgAttempts40To49 | fg_attempts_40_49 | Nonnegative integer | Full total and explicit unassigned property |
| fgMade40To49 | fg_made_40_49 | Nonnegative integer | Full total and explicit unassigned property |
| fgAttempts50Plus | fg_attempts_50_plus | Nonnegative integer | Full total and explicit unassigned property |
| fgMade50Plus | fg_made_50_plus | Nonnegative integer | Full total and explicit unassigned property |
| fgBlocked | fg_blocked | Nonnegative integer | Full total and explicit unassigned property |
| fgLong | fg_long | Signed integer | Full total and explicit unassigned property |
| xpAttempts | xp_attempts | Nonnegative integer | Full total and explicit unassigned property |
| xpMade | xp_made | Nonnegative integer | Full total and explicit unassigned property |
| kickoffs | kickoffs | Nonnegative integer | Full total and explicit unassigned property |
| kickoffYards | kickoff_yards | Signed integer | Full total and explicit unassigned property |
| kickoffTouchbacks | kickoff_touchbacks | Nonnegative integer | Full total and explicit unassigned property |
| onsideKicks | onside_kicks | Nonnegative integer | Full total and explicit unassigned property |
| onsideKicksRecovered | onside_kicks_recovered | Nonnegative integer | Full total and explicit unassigned property |
| punts | punts | Nonnegative integer | Full total and explicit unassigned property |
| puntYards | punt_yards | Signed integer | Full total and explicit unassigned property |
| puntLong | punt_long | Signed integer | Full total and explicit unassigned property |
| puntsInside20 | punts_inside_20 | Nonnegative integer | Full total and explicit unassigned property |
| puntTouchbacks | punt_touchbacks | Nonnegative integer | Full total and explicit unassigned property |
| puntsBlocked | punts_blocked | Nonnegative integer | Full total and explicit unassigned property |
| fairCatches | fair_catches | Nonnegative integer | Full total and explicit unassigned property |
| penalties | penalties | Nonnegative integer | Full total and explicit unassigned property |
| penaltyYards | penalty_yards | Nonnegative integer | Full total and explicit unassigned property |
| tacklesSolo | tackles_solo | Nonnegative integer | Full total and explicit unassigned property |
| tacklesAssisted | tackles_assisted | Nonnegative integer | Full total and explicit unassigned property |
| tacklesForLoss | tackles_for_loss | Nonnegative integer | Full total and explicit unassigned property |
| sacks | sacks | Nonnegative integer | Full total and explicit unassigned property |
| interceptions | interceptions | Nonnegative integer | Full total and explicit unassigned property |
| forcedFumbles | forced_fumbles | Nonnegative integer | Full total and explicit unassigned property |
| fumbleRecoveries | fumble_recoveries | Nonnegative integer | Full total and explicit unassigned property |
| safeties | safeties | Nonnegative integer | Full total and explicit unassigned property |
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

The SQL schema installs `offensive_stat_credits`, `return_stat_credits`, `kicking_stat_credits`, `penalty_stat_credits`, and `defense_stat_credits` for independently authored attribution, `game_stat_credits` for their combined contributions, `game_stat_values` for aggregation and per-action longest, and `game_score_stats` for scoring. A return action is identified by its initiating return Event, and own-Team recovery movement retains that action until opponent possession. The source Event grammar retains its existing exclusions, including onside-kick fumbles. Kicking credit uses the kicker's Team, including the opponent of kickoff Event possession. Inside-20 evaluates the first awarded Game State after linked return continuations and enforcement, excluding an independent following foul. Field-goal longest directly maximizes recorded made distance; punt longest derives from signed punt movement. The executable Player and Team queries project these results alongside roster and scoring properties; they do not read stored summary rows. TypeScript uses its own ordered-action calculation. Return yards are excluded from offensive total yards; return touchdowns never also receive offensive touchdown credit. There is no separate interception-return count property: the specified interception count is a defensive metric implemented in defensive credit. `accepted_fouls` resolves accepted enforcement once for penalty attribution and advancement. `team_advancement_stats` and `team_possession_stats` calculate Team-only properties from ordered source records. The structural generator maintains property declarations, row mappings, SQL columns and projections, and complete JSON examples; `check:stats-generated` verifies that regeneration produces no changes. Formulas are independently authored rather than generated from the TypeScript calculator.

### Player Game Stats JSON row

<!-- model-example: PlayerGameStats -->
```json
{
  "game_id": "gm0001",
  "player_id": "pl1000",
  "week": 1,
  "team_id": "CLE",
  "opponent_team_id": "NE",
  "games_played": 0,
  "snaps": null,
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
  "fg_attempts_50_plus": 0,
  "fg_made_50_plus": 0,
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
  "penalties": 0,
  "penalty_yards": 0,
  "tackles_solo": 0,
  "tackles_assisted": 0,
  "tackles_for_loss": 0,
  "sacks": 0,
  "interceptions": 0,
  "forced_fumbles": 0,
  "fumble_recoveries": 0,
  "safeties": 0
}
```

### Team Game Stats JSON row

<!-- model-example: TeamGameStats -->
```json
{
  "game_id": "gm0001",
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
  "unassigned_pass_attempts": 0,
  "unassigned_pass_completions": 0,
  "unassigned_pass_yards": 0,
  "unassigned_pass_touchdowns": 0,
  "unassigned_interceptions_thrown": 0,
  "unassigned_pass_long": null,
  "unassigned_sacked": 0,
  "unassigned_sacked_yards": 0,
  "unassigned_rush_attempts": 0,
  "unassigned_rush_yards": 0,
  "unassigned_rush_touchdowns": 0,
  "unassigned_rush_long": null,
  "unassigned_fumbles": 0,
  "unassigned_fumbles_lost": 0,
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
  "unassigned_kick_returns": 0,
  "unassigned_kick_return_yards": 0,
  "unassigned_kick_return_touchdowns": 0,
  "unassigned_kick_return_long": null,
  "unassigned_punt_returns": 0,
  "unassigned_punt_return_yards": 0,
  "unassigned_punt_return_touchdowns": 0,
  "unassigned_punt_return_long": null,
  "unassigned_interception_return_yards": 0,
  "unassigned_interception_return_touchdowns": 0,
  "unassigned_interception_return_long": null,
  "unassigned_fumble_returns": 0,
  "unassigned_fumble_return_yards": 0,
  "unassigned_fumble_return_touchdowns": 0,
  "unassigned_fumble_return_long": null,
  "unassigned_field_goal_returns": 0,
  "unassigned_field_goal_return_yards": 0,
  "unassigned_field_goal_return_touchdowns": 0,
  "unassigned_field_goal_return_long": null,
  "fg_attempts_0_19": 0,
  "fg_made_0_19": 0,
  "fg_attempts_20_29": 0,
  "fg_made_20_29": 0,
  "fg_attempts_30_39": 0,
  "fg_made_30_39": 0,
  "fg_attempts_40_49": 0,
  "fg_made_40_49": 0,
  "fg_attempts_50_plus": 0,
  "fg_made_50_plus": 0,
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
  "unassigned_fg_attempts_0_19": 0,
  "unassigned_fg_made_0_19": 0,
  "unassigned_fg_attempts_20_29": 0,
  "unassigned_fg_made_20_29": 0,
  "unassigned_fg_attempts_30_39": 0,
  "unassigned_fg_made_30_39": 0,
  "unassigned_fg_attempts_40_49": 0,
  "unassigned_fg_made_40_49": 0,
  "unassigned_fg_attempts_50_plus": 0,
  "unassigned_fg_made_50_plus": 0,
  "unassigned_fg_blocked": 0,
  "unassigned_fg_long": null,
  "unassigned_xp_attempts": 0,
  "unassigned_xp_made": 0,
  "unassigned_kickoffs": 0,
  "unassigned_kickoff_yards": 0,
  "unassigned_kickoff_touchbacks": 0,
  "unassigned_onside_kicks": 0,
  "unassigned_onside_kicks_recovered": 0,
  "unassigned_punts": 0,
  "unassigned_punt_yards": 0,
  "unassigned_punt_long": null,
  "unassigned_punts_inside_20": 0,
  "unassigned_punt_touchbacks": 0,
  "unassigned_punts_blocked": 0,
  "unassigned_fair_catches": 0,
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
  "unassigned_penalties": 0,
  "unassigned_penalty_yards": 0,
  "unassigned_tackles_solo": 0,
  "unassigned_tackles_assisted": 0,
  "unassigned_tackles_for_loss": 0,
  "unassigned_sacks": 0,
  "unassigned_interceptions": 0,
  "unassigned_forced_fumbles": 0,
  "unassigned_fumble_recoveries": 0,
  "unassigned_safeties": 0,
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
  "time_of_possession": 15
}
```

## Appendix: Revision History

| Version | Date       | Summary of Changes                                           |
| ------- | ---------- | ------------------------------------------------------------ |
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

