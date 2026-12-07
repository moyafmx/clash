-- Run after writing a complete Play/Event batch. The keys enforce uniqueness.
SELECT p.league_id, p.game_id, p.play_id,
    CASE WHEN COUNT(e.event_id) = 0 THEN 'missing_events'
         WHEN MIN(e.event_order) <> 1 OR MAX(e.event_order) <> COUNT(e.event_id) THEN 'nonconsecutive_event_order'
         ELSE 'invalid_event_boundaries' END AS violation
FROM fact_plays AS p
LEFT JOIN fact_events AS e
    ON p.game_id = e.game_id AND p.league_id = e.league_id AND p.play_id = e.play_id
GROUP BY p.league_id, p.game_id, p.play_id
HAVING COUNT(e.event_id) = 0
    OR MIN(e.event_order) <> 1
    OR MAX(e.event_order) <> COUNT(e.event_id)
    OR SUM(CASE WHEN e.is_play_start THEN 1 ELSE 0 END) <> 1
    OR SUM(CASE WHEN e.is_play_end THEN 1 ELSE 0 END) <> 1
    OR MIN(CASE WHEN e.is_play_start THEN e.event_order END) <> 1
    OR MAX(CASE WHEN e.is_play_end THEN e.event_order END) <> COUNT(e.event_id)
    OR SUM(CASE WHEN e.event_order = 1 AND e.possession_team_id <> p.possession_team_id THEN 1 ELSE 0 END) > 0
ORDER BY p.league_id, p.game_id, p.play_id;
