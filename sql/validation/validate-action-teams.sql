-- Player/team membership is enforced by composite foreign keys; Game participation needs a batch check.
WITH actions AS (
    SELECT league_id, game_id, play_id, possession_team_id, related_player_team_id FROM fact_plays
    UNION ALL
    SELECT league_id, game_id, play_id, possession_team_id, related_player_team_id FROM fact_events
)
SELECT DISTINCT a.league_id, a.game_id, a.play_id, 'team_not_in_game' AS violation
FROM actions AS a
JOIN dim_games AS g ON g.game_id = a.game_id AND g.league_id = a.league_id
WHERE a.possession_team_id NOT IN (g.home_team_id, g.away_team_id)
   OR a.related_player_team_id NOT IN (g.home_team_id, g.away_team_id);
