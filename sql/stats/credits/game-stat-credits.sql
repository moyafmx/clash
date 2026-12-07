SELECT league_id, game_id, CAST(action_id AS VARCHAR) AS action_id, team_id, player_id, metric, value FROM offensive_stat_credits
UNION ALL
SELECT league_id, game_id, action_id, team_id, player_id, metric, value FROM return_stat_credits
UNION ALL
SELECT league_id, game_id, action_id, team_id, player_id, metric, value FROM kicking_stat_credits
UNION ALL
SELECT league_id, game_id, action_id, team_id, player_id, metric, value FROM penalty_stat_credits
UNION ALL
SELECT league_id, game_id, action_id, team_id, player_id, metric, value FROM defense_stat_credits;
