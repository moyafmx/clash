-- Independent attribution of recorded non-conversion returns and their own-Team recoveries.
WITH actions AS (
    SELECT e.*, CASE e.event_name
        WHEN 'kickoffReturn' THEN 'kick_return' WHEN 'onsideKickReturn' THEN 'kick_return'
        WHEN 'puntReturn' THEN 'punt_return' WHEN 'interceptionReturn' THEN 'interception_return'
        WHEN 'fumbleReturn' THEN 'fumble_return' WHEN 'fieldGoalReturn' THEN 'field_goal_return'
    END AS return_family
    FROM fact_events e
    JOIN fact_plays p ON p.game_id = e.game_id AND p.league_id = e.league_id AND p.play_id = e.play_id
    WHERE e.is_recorded AND p.play_type NOT IN ('extraPoint', 'twoPointConversion')
), segments AS (
    SELECT *, SUM(CASE WHEN event_name = 'possessionChange' THEN 1 ELSE 0 END)
        OVER (PARTITION BY league_id, game_id, play_id ORDER BY event_order ROWS UNBOUNDED PRECEDING) AS segment
    FROM actions
), return_orders AS (
    SELECT *, MAX(CASE WHEN return_family IS NOT NULL THEN event_order END)
        OVER (PARTITION BY league_id, game_id, play_id, segment ORDER BY event_order ROWS UNBOUNDED PRECEDING) AS return_order
    FROM segments
), attributed AS (
    SELECT e.*, r.return_family AS family,
        CAST(e.play_id AS VARCHAR) || ':' || CAST(e.return_order AS VARCHAR) AS action_id
    FROM return_orders e
    JOIN actions r ON r.game_id = e.game_id AND r.league_id = e.league_id AND r.play_id = e.play_id AND r.event_order = e.return_order
)
SELECT league_id, game_id, action_id, possession_team_id AS team_id,
    CASE WHEN event_name = 'fumbleRecovered' THEN related_player_id ELSE main_player_id END AS player_id,
    family || '_yards' AS metric, event_yards AS value
FROM attributed WHERE event_order = return_order OR event_name = 'fumbleRecovered'
UNION ALL
SELECT league_id, game_id, action_id, possession_team_id, main_player_id,
    CASE family WHEN 'kick_return' THEN 'kick_returns' WHEN 'punt_return' THEN 'punt_returns'
        WHEN 'fumble_return' THEN 'fumble_returns' ELSE 'field_goal_returns' END, 1
FROM attributed WHERE event_order = return_order AND family <> 'interception_return'
UNION ALL
SELECT league_id, game_id, action_id, possession_team_id, main_player_id, family || '_touchdowns', 1
FROM attributed WHERE event_name = 'touchdown'
