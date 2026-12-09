-- Every stored Player injury has its injury Event: the same Play, Player, and injury type. An injury Event without a
-- row is allowed, since League DEFAULT's Games hold no injury data.
SELECT i.league_id, i.game_id, i.play_id, i.player_id, 'injury_without_event' AS violation
FROM fact_injury_players AS i
WHERE NOT EXISTS (
    SELECT 1 FROM fact_events AS e
    WHERE e.league_id = i.league_id AND e.game_id = i.game_id AND e.play_id = i.play_id
      AND e.event_name = 'injury' AND e.event_details = i.injury_type
      AND COALESCE(e.main_player_id, e.related_player_id) = i.player_id
);
