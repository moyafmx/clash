-- Attribute accepted outcomes independently from the TypeScript implementation.
WITH accepted AS (
    SELECT a.*, p.play_type, g.home_team_id, g.away_team_id,
        CASE WHEN EXISTS (SELECT 1 FROM fact_events own_flag WHERE own_flag.game_id = a.game_id AND own_flag.league_id = a.league_id AND own_flag.play_id = a.play_id AND own_flag.is_recorded AND own_flag.event_name = 'flag')
             THEN a.play_id WHEN p.play_type = 'penalty' THEN a.play_id - 1 ELSE a.play_id END AS flag_play_id
    FROM fact_events a JOIN fact_plays p ON p.game_id = a.game_id AND p.league_id = a.league_id AND p.play_id = a.play_id
    JOIN dim_games g ON g.game_id = a.game_id AND g.league_id = a.league_id
    WHERE a.is_recorded AND a.event_name = 'penaltyAccepted'
), candidates AS (
    SELECT a.league_id, a.game_id, a.play_id, a.event_id AS accepted_event_id, a.flag_play_id,
        a.event_yards AS signed_yards, a.possession_team_id AS enforcement_team,
        CASE WHEN a.possession_team_id = a.home_team_id THEN a.away_team_id ELSE a.home_team_id END AS enforcement_opponent,
        f.event_order AS flag_order, COALESCE(f.main_player_id, f.related_player_id) AS player_id,
        CASE WHEN f.main_player_id IS NOT NULL THEN f.possession_team_id
             WHEN f.related_player_id IS NOT NULL THEN f.related_player_team_id
             WHEN f.event_details IN ('defensiveDelayOfGame', 'defensiveTooManyMenOnField')
             THEN CASE WHEN f.possession_team_id = a.home_team_id THEN a.away_team_id ELSE a.home_team_id END
             ELSE f.possession_team_id END AS team_id
    FROM accepted a JOIN fact_events f ON f.game_id = a.game_id AND f.league_id = a.league_id AND f.play_id = a.flag_play_id
    WHERE f.is_recorded AND f.event_name = 'flag'
), ranked AS (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY league_id, game_id, play_id, accepted_event_id ORDER BY
        CASE WHEN signed_yards = 0 OR team_id = CASE WHEN signed_yards < 0 THEN enforcement_team ELSE enforcement_opponent END THEN 0 ELSE 1 END,
        flag_order) AS credit_order
    FROM candidates
)
SELECT league_id, game_id, play_id, flag_play_id, team_id, player_id, ABS(signed_yards) AS yards
FROM ranked WHERE credit_order = 1
