# Season and League

Status: ready-for-agent

## Problem Statement

Clash stores scheduled matchups as Games and shares one Player roster across Seasons. An engine user needs different rosters and Base Ratings for different Seasons, and needs to simulate the same scheduled matchup independently in multiple Leagues.

## Solution

A Season supplies Player versions and Scheduled Games to any League that uses it. Each League runs one Season and creates its own Game when simulation starts for a Scheduled Game. Teams are shared. Game records carry their Season and League identifiers directly so they can be read and filtered without routine joins.

## User Stories

1. As an engine user, I want the same 32 Teams available across Seasons and Leagues, so that Team identity stays consistent.
2. As an engine user, I want each Season to have its own Players, so that newcomers and retirements are reflected in availability.
3. As an engine user, I want Player Team assignments and Base Ratings to vary by Season, so that each Season has the appropriate roster and abilities.
4. As an engine user, I want Player Team assignments fixed throughout a League, so that Game records and statistics use a consistent roster.
5. As an engine user, I want each Season to define its own matchups, home and away Teams, and Weeks, so that the schedule can vary by Season.
6. As an engine user, I want a Team scheduled at most once per Week, so that a Week has at most one matchup per Team.
7. As an engine user, I want a League tied to one Season, so that its starting roster and schedule stay consistent.
8. As an engine user, I want multiple Leagues to use the same Season, so that I can replay the same schedule independently.
9. As an engine user, I want upcoming matchups visible from the schedule, so that an unplayed matchup needs no Game record.
10. As an engine user, I want at most one Game for a Scheduled Game in a League, so that a retry uses the same Game identity.
11. As an engine user, I want separate Plays, Events, Game States, and statistics for each Game, so that results from one League do not affect another.
12. As a data reader, I want Game, Season, and League IDs on each Game record, so that I can identify its context from the row.
13. As a data reader, I want repeated IDs, Week, and Team values to agree with their source records, so that joins and direct reads give consistent answers.
14. As a data reader, I want Player references resolved in the Game’s Season, so that reusing a Player ID in another Season cannot select a different roster entry.
15. As an engine user, I want the default 2026 League to have all 272 current schedule matchups, so that the existing workflow uses the same official regular-season schedule.
16. As an engine user, I want a fresh start from seeds, so that existing simulation results are excluded from the new model.
17. As an engine developer, I want to retain a test Game through a one-matchup custom Season and League, so that it uses the same relationships as a regular Game.

## Implementation Decisions

- Keep `dim_teams` and its Team keys and attributes unchanged.
- Add `dim_seasons` keyed by `season_id` using the existing identifier format. Add `dim_leagues` keyed by `league_id` with a required fixed Season reference.
- Add required `season_id` to `dim_players` and key Players by `(season_id, player_id)`. Preserve Team, starting injury status, Base Ratings, and all other Player attributes. Player identity across Seasons is optional in the domain and requires no stored link.
- Add `dim_scheduled_games` keyed by `(season_id, scheduled_game_id)` with required Week and distinct home and away Team references. Enforce the existing Week range and one appearance per Team per Week across both home and away slots.
- Keep `dim_games.game_id` as the primary key. Store `league_id`, `season_id`, `scheduled_game_id`, `week`, `home_team_id`, and `away_team_id` directly. Require agreement with the League’s Season and with the Scheduled Game’s Season, Week, and Teams. Enforce uniqueness of `(league_id, scheduled_game_id)`.
- Add required `league_id` and `season_id` beside `game_id` to `fact_plays`, `fact_events`, `fact_game_states`, `fact_player_game_stats`, and `fact_team_game_stats`. Keep their existing identities, record attributes, sequence rules, metrics, and calculation semantics. Enforce agreement with the parent Game and, for Events, the parent Play. Resolve Main and Related Players in that Season and preserve the existing Team checks. Game States retain the home and away Team checks. Player Game Stats must match the Season roster and Game Week. Team Game Stats must match the Game’s Team, opponent, and Week.
- Use the selected League and its schedule in the simulation workflow. Create or reuse the Game at simulation start. A failed or repeated attempt must preserve the same identity and must not leave duplicate Games or inconsistent records. Keep the League’s starting data stable after it starts.
- Seed shared Teams, the 2026 Season and its existing Player data, and one default 2026 League with zero Games. Convert all 272 current schedule seed rows one-for-one, preserving Week, home Team, and away Team exactly. Do not import prior simulation history.
- The approved persistent changes are the three new dimension tables and the changes to the existing Player, Game, and five Game record tables described above. Preserve unrelated persistent objects and property groups. Update the independent schema inventory and representation checks to reflect the approved changes.

## Testing Decisions

- Use the existing seed rebuild, Game record persistence, and database validation seams against temporary DuckDB storage. Assert what a caller can read back and which inconsistent records are rejected.
- Build from seeds and verify one default 2026 League, the same 272 schedule tuples with no omissions or extras, and empty Game and dependent record tables.
- Use the same Scheduled Game in two Leagues. Verify distinct Game IDs and independently attributable Plays, Events, Game States, and statistics. Retry in one League and verify its Game ID is reused and the other League’s records are unaffected.
- Exercise mismatched Season, League, and Scheduled Game data, wrong Player Seasons, incorrect repeated Week or Team values, and a duplicate Team appearance across home and away in one Week.
- Use the existing schedule seed checks, Game record fixtures, storage round trips, and independent real-DuckDB schema checks as prior art. Run the full project check pipeline before the local cutover.

## Out of Scope

- Preserving existing simulation history or carrying a League across Seasons.
- Persistent cross-Season Player identity, trades, Player status tracking across Weeks, injury progression, and any League-specific Player state table.
- Schedule editing and new rules for resuming a partially simulated Game.

## Further Notes

The Season and League conceptual model, logical model, and ADR-0005 record the approved design. The one-to-one comparison uses the current checked-in schedule seed as its baseline. Run acceptance checks in temporary storage before rebuilding the persistent local database.
