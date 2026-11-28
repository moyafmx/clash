-- Run after writing a complete Play/Event batch. The keys enforce uniqueness.
SELECT p.game_id, p.play_id,
    CASE WHEN COUNT(e.event_id) = 0 THEN 'missing_events'
         ELSE 'nonconsecutive_event_order' END AS violation
FROM fact_plays AS p
LEFT JOIN fact_events AS e
    ON p.game_id = e.game_id AND p.play_id = e.play_id
GROUP BY p.game_id, p.play_id
HAVING COUNT(e.event_id) = 0
    OR MIN(e.event_order) <> 1
    OR MAX(e.event_order) <> COUNT(e.event_id)
ORDER BY p.game_id, p.play_id;
