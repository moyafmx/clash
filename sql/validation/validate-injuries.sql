-- Every stored Player injury has its injury Event: the same Play, Player, and injury type. An injury Event without a
-- row is allowed, since League DEFAULT's Games hold no injury data.
SELECT i.league_id, i.game_id, i.play_id, i.player_id, 'injury_without_event' AS violation
FROM fact_injury_players AS i
WHERE NOT EXISTS (
    SELECT 1 FROM fact_events AS e
    WHERE e.league_id = i.league_id AND e.game_id = i.game_id AND e.play_id = i.play_id
      AND e.event_name = 'injury' AND e.event_details = i.injury_type
      AND COALESCE(e.main_player_id, e.related_player_id) = i.player_id
)
UNION ALL
-- A Player out in a Week plays in that Week's Games only to snap, play quarterback, or kick: as a C, QB, K, or P.
SELECT DISTINCT g.league_id, g.game_id, e.play_id, i.player_id, 'out_player_plays' AS violation
FROM fact_injury_players AS i
JOIN dim_games AS g
  ON g.league_id = i.league_id AND g.week > i.injury_week_start AND g.week <= i.injury_week_end
 AND i.team_id IN (g.home_team_id, g.away_team_id)
JOIN fact_events AS e
  ON e.league_id = g.league_id AND e.game_id = g.game_id AND i.player_id IN (e.main_player_id, e.related_player_id)
JOIN dim_players AS p ON p.season_id = i.season_id AND p.player_id = i.player_id
WHERE p.detailed_position NOT IN ('C', 'QB', 'K', 'P');
