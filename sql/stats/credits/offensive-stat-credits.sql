-- Independent SQL attribution. Ignore bookkeeping when finding the preceding action.
WITH conversions AS (
    SELECT e.* FROM fact_events e JOIN fact_plays p USING (league_id, game_id, play_id)
    WHERE e.is_recorded AND p.play_type = 'twoPointConversion'
    QUALIFY bool_or(e.event_name = 'twoPointConversionGood') OVER (PARTITION BY e.league_id, e.game_id, e.play_id)
)
SELECT league_id, game_id, play_id AS action_id, possession_team_id AS team_id, main_player_id AS player_id, 'pass_attempts' AS metric, 1 AS value FROM offensive_movement WHERE event_name IN ('passComplete', 'passIncomplete', 'interception')
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'pass_completions', 1 FROM offensive_movement WHERE event_name = 'passComplete'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'pass_yards', yards FROM offensive_movement WHERE event_name = 'passComplete'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'targets', 1 FROM offensive_movement WHERE event_name IN ('passComplete', 'passIncomplete')
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'receptions', 1 FROM offensive_movement WHERE event_name = 'passComplete'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'receiving_yards', yards FROM offensive_movement WHERE event_name = 'passComplete'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'interceptions_thrown', 1 FROM offensive_movement WHERE event_name = 'interception'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'sacked', 1 FROM offensive_movement WHERE event_name = 'sack' AND NOT escaped_sack
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'sacked_yards', -yards FROM offensive_movement WHERE event_name = 'sack' AND NOT escaped_sack
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'rush_attempts', 1 FROM offensive_movement WHERE run_start OR (event_name = 'sack' AND escaped_sack)
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'rush_yards', yards FROM offensive_movement WHERE run_start OR (event_name = 'sack' AND escaped_sack)
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'fumbles', 1 FROM fact_events WHERE is_recorded AND event_name = 'fumble'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'fumbles_lost', 1 FROM fact_plays WHERE play_type = 'fumble'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'pick_sixes_thrown', 1
FROM offensive_movement i WHERE event_name = 'interception' AND EXISTS (
    SELECT 1 FROM fact_events r JOIN fact_events t USING (league_id, game_id, play_id)
    WHERE r.league_id = i.league_id AND r.game_id = i.game_id AND r.play_id = i.play_id
      AND r.is_recorded AND t.is_recorded AND r.event_name = 'interceptionReturn' AND t.event_name = 'touchdown'
)
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id,
    CASE event_name WHEN 'passComplete' THEN 'pass_two_point_conversions' ELSE 'rush_two_point_conversions' END, 1
FROM conversions WHERE event_name IN ('passComplete','run')
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'receiving_two_point_conversions', 1
FROM conversions WHERE event_name = 'passComplete'
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'offensive_fumble_returns', 1
FROM offensive_movement WHERE teammate
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, related_player_id, 'offensive_fumble_return_yards', advance - reduction
FROM offensive_movement WHERE event_name = 'fumbleRecovered' AND recoveries > 0
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'offensive_fumble_return_touchdowns', 1
FROM offensive_movement WHERE event_name = 'touchdown' AND recoveries > 0
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, passer, 'pass_touchdowns', 1
FROM offensive_movement WHERE event_name = 'touchdown' AND recoveries = 0 AND passer IS NOT NULL
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, passer, 'pass_touchdowns_40_plus', 1
FROM offensive_movement WHERE event_name = 'touchdown' AND recoveries = 0 AND passer IS NOT NULL AND yards >= 40
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'receiving_touchdowns', 1
FROM offensive_movement WHERE event_name = 'touchdown' AND recoveries = 0 AND passer IS NOT NULL
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'receiving_touchdowns_40_plus', 1
FROM offensive_movement WHERE event_name = 'touchdown' AND recoveries = 0 AND passer IS NOT NULL AND yards >= 40
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'rush_touchdowns', 1
FROM offensive_movement WHERE event_name = 'touchdown' AND recoveries = 0 AND (rushing OR escaped_sack)
UNION ALL SELECT league_id, game_id, play_id, possession_team_id, main_player_id, 'rush_touchdowns_40_plus', 1
FROM offensive_movement WHERE event_name = 'touchdown' AND recoveries = 0 AND (rushing OR escaped_sack) AND yards >= 40
