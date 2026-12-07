-- Run over validated stored Game records. State order is Play identity, never Clock value.
WITH team_states AS (
    SELECT g.league_id, g.game_id, g.week, g.home_team_id AS team_id, g.away_team_id AS opponent_team_id,
           0 AS team_order, s.play_id, s.period, s.home_score AS score, f.home_score AS points
    FROM dim_games g
    JOIN fact_game_states f ON f.game_id = g.game_id AND f.league_id = g.league_id AND f.play_id = 999
    JOIN fact_game_states s ON s.game_id = g.game_id AND s.league_id = g.league_id
    UNION ALL
    SELECT g.league_id, g.game_id, g.week, g.away_team_id, g.home_team_id,
           1, s.play_id, s.period, s.away_score, f.away_score
    FROM dim_games g
    JOIN fact_game_states f ON f.game_id = g.game_id AND f.league_id = g.league_id AND f.play_id = 999
    JOIN fact_game_states s ON s.game_id = g.game_id AND s.league_id = g.league_id
), boundaries AS (
    SELECT *,
           FIRST_VALUE(score) OVER (PARTITION BY league_id, game_id, team_id, period ORDER BY play_id) AS period_start_score,
           LEAD(period) OVER (PARTITION BY league_id, game_id, team_id ORDER BY play_id) AS next_period,
           LEAD(play_id) OVER (PARTITION BY league_id, game_id, team_id ORDER BY play_id) AS next_play_id,
           LEAD(score) OVER (PARTITION BY league_id, game_id, team_id ORDER BY play_id) AS next_score
    FROM team_states
), period_points AS (
    SELECT *, CASE WHEN next_period <> period OR next_play_id = 999
                   THEN next_score - period_start_score ELSE 0 END AS gained
    FROM boundaries
)
SELECT league_id, game_id, week, team_id, opponent_team_id, points,
       CAST(SUM(CASE WHEN period = 'Q1' THEN gained ELSE 0 END) AS INTEGER) AS points_q1,
       CAST(SUM(CASE WHEN period = 'Q2' THEN gained ELSE 0 END) AS INTEGER) AS points_q2,
       CAST(SUM(CASE WHEN period = 'Q3' THEN gained ELSE 0 END) AS INTEGER) AS points_q3,
       CAST(SUM(CASE WHEN period = 'Q4' THEN gained ELSE 0 END) AS INTEGER) AS points_q4,
       CAST(SUM(CASE WHEN period = 'OT' THEN gained ELSE 0 END) AS INTEGER) AS points_ot
FROM period_points
GROUP BY league_id, game_id, week, team_id, opponent_team_id, points, team_order
ORDER BY league_id, game_id, team_order;
