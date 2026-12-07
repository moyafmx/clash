SELECT league_id, game_id, CAST(play_id AS VARCHAR) AS action_id, team_id, player_id, 'penalties' AS metric, 1 AS value FROM accepted_fouls
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), team_id, player_id, 'penalty_yards', yards FROM accepted_fouls
