-- Independent SQL attribution. Ignore bookkeeping when finding the preceding action.
WITH actions AS (
    SELECT e.*, LAG(e.event_name) OVER (PARTITION BY e.league_id, e.game_id, e.play_id ORDER BY e.event_order) AS previous_name
    FROM fact_events e
    JOIN fact_plays p ON p.game_id = e.game_id AND p.league_id = e.league_id AND p.play_id = e.play_id
    WHERE e.is_recorded AND p.play_type NOT IN ('extraPoint', 'twoPointConversion')
      AND e.event_name NOT IN ('flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset')
), segments AS (
    SELECT *, SUM(CASE WHEN event_name = 'possessionChange' THEN 1 ELSE 0 END)
        OVER (PARTITION BY league_id, game_id, play_id ORDER BY event_order ROWS UNBOUNDED PRECEDING) AS segment
    FROM actions
), context AS (
    SELECT *,
        MAX(CASE WHEN event_name = 'passComplete' THEN 1 ELSE 0 END) OVER action_context AS completed,
        MAX(CASE WHEN event_name = 'passComplete' THEN main_player_id END) OVER action_context AS passer,
        MAX(CASE WHEN event_name IN ('run', 'kneel', 'sack')
                      OR (event_name = 'fumble' AND previous_name = 'dropback') THEN 1 ELSE 0 END) OVER action_context AS rushing
    FROM segments
    WINDOW action_context AS (PARTITION BY league_id, game_id, play_id, segment ORDER BY event_order ROWS UNBOUNDED PRECEDING)
)
SELECT league_id, game_id, play_id AS action_id, possession_team_id AS team_id, main_player_id AS player_id, 'pass_attempts' AS metric, 1 AS value FROM context WHERE event_name IN ('passComplete', 'passIncomplete', 'interception')
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'pass_completions', 1 FROM context WHERE event_name = 'passComplete'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'pass_yards', event_yards FROM context WHERE event_name = 'passComplete'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'targets', 1 FROM context WHERE event_name IN ('passComplete', 'passIncomplete')
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'receptions', 1 FROM context WHERE event_name = 'passComplete'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'receiving_yards', event_yards FROM context WHERE event_name = 'passComplete'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'interceptions_thrown', 1 FROM context WHERE event_name = 'interception'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'sacked', 1 FROM context WHERE event_name = 'sack'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'sacked_yards', -event_yards FROM context WHERE event_name = 'sack'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'rush_attempts', 1 FROM context WHERE event_name IN ('run', 'kneel') OR (event_name = 'fumble' AND previous_name = 'dropback')
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'rush_yards', event_yards FROM context WHERE event_name IN ('run', 'kneel') OR (event_name = 'fumble' AND previous_name = 'dropback')
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'fumbles', 1 FROM context WHERE event_name = 'fumble'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'fumbles_lost', 1 FROM fact_plays WHERE play_type = 'fumble'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, passer, 'pass_yards', event_yards FROM context WHERE event_name = 'fumbleRecovered' AND completed = 1
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'receiving_yards', event_yards FROM context WHERE event_name = 'fumbleRecovered' AND completed = 1
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'rush_yards', event_yards FROM context WHERE event_name = 'fumbleRecovered' AND completed = 0 AND rushing = 1 AND event_yards IS NOT NULL
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, passer, 'pass_touchdowns', 1 FROM context WHERE event_name = 'touchdown' AND completed = 1
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'receiving_touchdowns', 1 FROM context WHERE event_name = 'touchdown' AND completed = 1
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'rush_touchdowns', 1 FROM context WHERE event_name = 'touchdown' AND completed = 0 AND rushing = 1
