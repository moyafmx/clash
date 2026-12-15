-- Independent SQL kicking attribution, over validated source records.
WITH play_flags AS (
    SELECT p.*, EXISTS (SELECT 1 FROM fact_events e WHERE e.game_id = p.game_id AND e.league_id = p.league_id AND e.play_id = p.play_id AND e.is_recorded AND e.event_name = 'flag') AS has_flag
    FROM fact_plays p
), heads AS (
    SELECT *, CASE WHEN (play_type = 'fumble' AND drive_number IS NULL)
        OR (play_type = 'penalty' AND NOT has_flag AND LAG(has_flag) OVER (PARTITION BY league_id, game_id ORDER BY play_id)) THEN 0 ELSE 1 END AS head
    FROM play_flags
), grouped AS (
    SELECT *, SUM(head) OVER (PARTITION BY league_id, game_id ORDER BY play_id ROWS UNBOUNDED PRECEDING) AS action_group
    FROM heads
), endings AS (
    SELECT league_id, game_id, action_group, MAX(play_id) AS last_play FROM grouped GROUP BY league_id, game_id, action_group
), action_results AS (
    SELECT ends.league_id, ends.game_id, ends.action_group, s.possession_team_id AS final_team, s.yards_to_goal AS final_yards
    FROM endings ends JOIN fact_game_states s ON s.game_id = ends.game_id AND s.league_id = ends.league_id AND s.play_id = (
        SELECT MIN(next_state.play_id) FROM fact_game_states next_state
        WHERE next_state.game_id = ends.game_id AND next_state.league_id = ends.league_id AND next_state.play_id > ends.last_play
    )
), actions AS (
    SELECT e.*, p.yard_gain, initial.yards_to_goal,
        CASE WHEN e.event_name = 'kickoff' THEN CASE WHEN e.possession_team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END ELSE e.possession_team_id END AS credited_team,
        CASE WHEN e.possession_team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END AS receiving_team,
        result.final_team, result.final_yards,
        EXISTS (SELECT 1 FROM fact_events x WHERE x.game_id = e.game_id AND x.league_id = e.league_id AND x.play_id = e.play_id AND x.is_recorded AND x.event_name = 'fieldGoalGood') AS made,
        EXISTS (SELECT 1 FROM fact_events x WHERE x.game_id = e.game_id AND x.league_id = e.league_id AND x.play_id = e.play_id AND x.is_recorded AND x.event_name = 'puntBlocked') AS blocked,
        EXISTS (SELECT 1 FROM fact_events x JOIN grouped xp ON xp.game_id = x.game_id AND xp.league_id = x.league_id AND xp.play_id = x.play_id WHERE x.game_id = e.game_id AND x.league_id = e.league_id AND xp.action_group = p.action_group AND x.is_recorded AND x.event_name = 'touchback') AS touchback,
        EXISTS (SELECT 1 FROM fact_events x WHERE x.game_id = e.game_id AND x.league_id = e.league_id AND x.play_id = e.play_id AND x.is_recorded AND x.event_name = 'onsideKickSuccessful') AS onside_success
    FROM fact_events e JOIN grouped p ON p.game_id = e.game_id AND p.league_id = e.league_id AND p.play_id = e.play_id
    JOIN dim_games g ON g.game_id = e.game_id AND g.league_id = e.league_id
    JOIN fact_game_states initial ON initial.game_id = e.game_id AND initial.league_id = e.league_id AND initial.play_id = e.play_id
    JOIN action_results result ON result.game_id = e.game_id AND result.league_id = e.league_id AND result.action_group = p.action_group
    WHERE e.is_recorded AND p.play_type <> 'twoPointConversion'
), distances AS (
    SELECT *, CASE WHEN made THEN yard_gain ELSE yards_to_goal + 10 - coalesce(event_yards, -7) END AS distance FROM actions
), bands AS (
    SELECT *, CASE WHEN distance < 20 THEN '0_19' WHEN distance < 30 THEN '20_29' WHEN distance < 40 THEN '30_39' WHEN distance < 50 THEN '40_49' WHEN distance < 60 THEN '50_59' ELSE '60_plus' END AS band FROM distances
)
SELECT league_id, game_id, CAST(play_id AS VARCHAR) AS action_id, credited_team AS team_id, main_player_id AS player_id, 'fg_attempts_' || band AS metric, 1 AS value FROM bands WHERE event_name = 'fieldGoalKick'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'fg_made_' || band, 1 FROM bands WHERE event_name = 'fieldGoalKick' AND made
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'fg_long', distance FROM bands WHERE event_name = 'fieldGoalKick' AND made
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), related_player_team_id, related_player_id, 'fg_blocked', 1 FROM bands WHERE event_name = 'fieldGoalBlocked'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'xp_attempts', 1 FROM bands WHERE event_name = 'extraPointKick'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'xp_made', 1 FROM bands WHERE event_name = 'extraPointGood'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), related_player_team_id, related_player_id, 'xp_blocked', 1 FROM bands WHERE event_name = 'extraPointBlocked'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'fair_catches', 1 FROM bands WHERE event_name = 'fairCatch'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'kickoffs', 1 FROM bands WHERE event_name = 'kickoff'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'kickoff_yards', -event_yards FROM bands WHERE event_name = 'kickoff'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'kickoff_touchbacks', 1 FROM bands WHERE event_name = 'kickoff' AND touchback
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'onside_kicks', 1 FROM bands WHERE event_name = 'onsideKick'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'onside_kicks_recovered', 1 FROM bands WHERE event_name = 'onsideKick' AND onside_success
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'punts', 1 FROM bands WHERE event_name = 'punt'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'punt_yards', event_yards FROM bands WHERE event_name = 'punt'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'punt_touchbacks', 1 FROM bands WHERE event_name = 'punt' AND touchback
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), related_player_team_id, related_player_id, 'punts_blocked', 1 FROM bands WHERE event_name = 'puntBlocked'
UNION ALL SELECT league_id, game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'punts_inside_20', 1 FROM bands WHERE event_name = 'punt' AND NOT blocked AND NOT touchback AND final_team = receiving_team AND final_yards > 80
