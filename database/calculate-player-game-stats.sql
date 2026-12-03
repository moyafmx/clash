-- Generated structural projection; attribution is independently defined in offensive-stat-credits.sql.
WITH offense AS (
    SELECT game_id, team_id, player_id,
           CAST(COALESCE(SUM(CASE WHEN metric = 'pass_attempts' THEN value END), 0) AS INTEGER) AS pass_attempts,
           CAST(COALESCE(SUM(CASE WHEN metric = 'pass_completions' THEN value END), 0) AS INTEGER) AS pass_completions,
           CAST(COALESCE(SUM(CASE WHEN metric = 'pass_yards' THEN value END), 0) AS INTEGER) AS pass_yards,
           CAST(COALESCE(SUM(CASE WHEN metric = 'pass_touchdowns' THEN value END), 0) AS INTEGER) AS pass_touchdowns,
           CAST(COALESCE(SUM(CASE WHEN metric = 'interceptions_thrown' THEN value END), 0) AS INTEGER) AS interceptions_thrown,
           CAST(COALESCE(SUM(CASE WHEN metric = 'pass_long' THEN value END), 0) AS INTEGER) AS pass_long,
           CAST(COALESCE(SUM(CASE WHEN metric = 'sacked' THEN value END), 0) AS INTEGER) AS sacked,
           CAST(COALESCE(SUM(CASE WHEN metric = 'sacked_yards' THEN value END), 0) AS INTEGER) AS sacked_yards,
           CAST(COALESCE(SUM(CASE WHEN metric = 'targets' THEN value END), 0) AS INTEGER) AS targets,
           CAST(COALESCE(SUM(CASE WHEN metric = 'receptions' THEN value END), 0) AS INTEGER) AS receptions,
           CAST(COALESCE(SUM(CASE WHEN metric = 'receiving_yards' THEN value END), 0) AS INTEGER) AS receiving_yards,
           CAST(COALESCE(SUM(CASE WHEN metric = 'receiving_touchdowns' THEN value END), 0) AS INTEGER) AS receiving_touchdowns,
           CAST(COALESCE(SUM(CASE WHEN metric = 'receiving_long' THEN value END), 0) AS INTEGER) AS receiving_long,
           CAST(COALESCE(SUM(CASE WHEN metric = 'rush_attempts' THEN value END), 0) AS INTEGER) AS rush_attempts,
           CAST(COALESCE(SUM(CASE WHEN metric = 'rush_yards' THEN value END), 0) AS INTEGER) AS rush_yards,
           CAST(COALESCE(SUM(CASE WHEN metric = 'rush_touchdowns' THEN value END), 0) AS INTEGER) AS rush_touchdowns,
           CAST(COALESCE(SUM(CASE WHEN metric = 'rush_long' THEN value END), 0) AS INTEGER) AS rush_long,
           CAST(COALESCE(SUM(CASE WHEN metric = 'fumbles' THEN value END), 0) AS INTEGER) AS fumbles,
           CAST(COALESCE(SUM(CASE WHEN metric = 'fumbles_lost' THEN value END), 0) AS INTEGER) AS fumbles_lost
    FROM offensive_stat_values
    WHERE player_id IS NOT NULL
    GROUP BY game_id, team_id, player_id
)
SELECT g.game_id, p.player_id, g.week, p.team_id,
       CASE WHEN p.team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END AS opponent_team_id,
       CASE WHEN COALESCE(o.pass_attempts, 0) <> 0 OR COALESCE(o.pass_completions, 0) <> 0 OR COALESCE(o.pass_yards, 0) <> 0 OR COALESCE(o.pass_touchdowns, 0) <> 0 OR COALESCE(o.interceptions_thrown, 0) <> 0 OR COALESCE(o.pass_long, 0) <> 0 OR COALESCE(o.sacked, 0) <> 0 OR COALESCE(o.sacked_yards, 0) <> 0 OR COALESCE(o.targets, 0) <> 0 OR COALESCE(o.receptions, 0) <> 0 OR COALESCE(o.receiving_yards, 0) <> 0 OR COALESCE(o.receiving_touchdowns, 0) <> 0 OR COALESCE(o.receiving_long, 0) <> 0 OR COALESCE(o.rush_attempts, 0) <> 0 OR COALESCE(o.rush_yards, 0) <> 0 OR COALESCE(o.rush_touchdowns, 0) <> 0 OR COALESCE(o.rush_long, 0) <> 0 OR COALESCE(o.fumbles, 0) <> 0 OR COALESCE(o.fumbles_lost, 0) <> 0 THEN 1 ELSE 0 END AS games_played,
       CAST(NULL AS INTEGER) AS snaps,
       COALESCE(o.pass_attempts, 0) AS pass_attempts,
       COALESCE(o.pass_completions, 0) AS pass_completions,
       COALESCE(o.pass_yards, 0) AS pass_yards,
       COALESCE(o.pass_touchdowns, 0) AS pass_touchdowns,
       COALESCE(o.interceptions_thrown, 0) AS interceptions_thrown,
       COALESCE(o.pass_long, 0) AS pass_long,
       COALESCE(o.sacked, 0) AS sacked,
       COALESCE(o.sacked_yards, 0) AS sacked_yards,
       COALESCE(o.targets, 0) AS targets,
       COALESCE(o.receptions, 0) AS receptions,
       COALESCE(o.receiving_yards, 0) AS receiving_yards,
       COALESCE(o.receiving_touchdowns, 0) AS receiving_touchdowns,
       COALESCE(o.receiving_long, 0) AS receiving_long,
       COALESCE(o.rush_attempts, 0) AS rush_attempts,
       COALESCE(o.rush_yards, 0) AS rush_yards,
       COALESCE(o.rush_touchdowns, 0) AS rush_touchdowns,
       COALESCE(o.rush_long, 0) AS rush_long,
       COALESCE(o.fumbles, 0) AS fumbles,
       COALESCE(o.fumbles_lost, 0) AS fumbles_lost
FROM dim_games g
JOIN fact_game_states final ON final.game_id = g.game_id AND final.play_id = 999
JOIN dim_players p ON p.team_id = g.home_team_id OR p.team_id = g.away_team_id
LEFT JOIN offense o ON o.game_id = g.game_id AND o.player_id = p.player_id AND o.team_id = p.team_id
ORDER BY g.game_id, p.player_id;
