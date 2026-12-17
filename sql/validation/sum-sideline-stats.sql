-- Each Team's Player First Downs and Fourth Down Conversions per Game, summed from Sideline Stats, for comparison
-- with the Team reconstruction in sql/stats/calculate-team-game-stats.sql (ADR-0011).
SELECT league_id, game_id, team_id,
       SUM(rush_first_downs)::INTEGER AS rush,
       SUM(pass_first_downs)::INTEGER AS pass,
       SUM(receiving_first_downs)::INTEGER AS receiving,
       SUM(rush_fourth_down_conversions + pass_fourth_down_conversions)::INTEGER AS fourth
FROM fact_player_sideline_stats
GROUP BY ALL;
