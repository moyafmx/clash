-- Completed, validated Games only. No Player action metric exists in the first slice,
-- so the provisional contribution proxy is zero; later slices extend this expression.
SELECT g.game_id, p.player_id, g.week, p.team_id,
       CASE WHEN p.team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END AS opponent_team_id,
       0 AS games_played, CAST(NULL AS INTEGER) AS snaps
FROM dim_games g
JOIN fact_game_states final ON final.game_id = g.game_id AND final.play_id = 999
JOIN dim_players p ON p.team_id = g.home_team_id OR p.team_id = g.away_team_id
ORDER BY g.game_id, p.player_id;
