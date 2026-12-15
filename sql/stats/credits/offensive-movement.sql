-- Attribute movement through the first change of possession. Each teammate advance
-- first offsets any remaining loss. A self-recovery continues the current category.
WITH actions AS (
    SELECT e.*,
        lag(e.event_name) OVER ordered AS previous_name,
        lag(e.main_player_id) OVER ordered AS previous_carrier,
        count(*) FILTER (WHERE e.event_name = 'possessionChange') OVER ordered AS changes
    FROM fact_events e JOIN fact_plays p USING (league_id, game_id, play_id)
    WHERE e.is_recorded AND p.play_type NOT IN ('extraPoint','twoPointConversion')
      AND e.event_name NOT IN ('flag','penaltyAccepted','penaltyDeclined','penaltiesOffset')
    WINDOW ordered AS (PARTITION BY e.league_id, e.game_id, e.play_id ORDER BY e.event_order)
), phases AS (
    SELECT *,
        event_name = 'fumbleRecovered' AND previous_carrier <> related_player_id AS teammate,
        count(*) FILTER (WHERE teammate) OVER (PARTITION BY league_id, game_id, play_id ORDER BY event_order) AS recoveries,
        event_name IN ('run','kneel') AS run_start,
        event_name = 'sack' OR (event_name = 'fumble' AND previous_name = 'dropback') AS sack_start
    FROM actions WHERE changes = 0
), movement AS (
    SELECT *,
        max(main_player_id) FILTER (WHERE event_name = 'passComplete') OVER play AS passer,
        bool_or(sack_start) OVER play AS sack,
        bool_or(run_start) OVER play AS rushing,
        sum(event_yards) FILTER (WHERE run_start OR sack_start OR event_name = 'passComplete'
            OR (event_name = 'fumbleRecovered' AND recoveries = 0)) OVER play AS original_yards,
        CASE WHEN recoveries > 0 AND event_name = 'fumbleRecovered' THEN event_yards ELSE 0 END AS advance
    FROM phases
    WINDOW play AS (PARTITION BY league_id, game_id, play_id)
), adjustments AS (
    SELECT *,
        greatest(0, least(advance, -original_yards - coalesce(sum(greatest(advance, 0)) OVER (
            PARTITION BY league_id, game_id, play_id ORDER BY event_order ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ), 0))) AS reduction
    FROM movement
    WHERE passer IS NOT NULL OR rushing OR sack OR event_name IN ('passIncomplete','interception','fumble')
)
SELECT *, original_yards + sum(reduction) OVER (PARTITION BY league_id, game_id, play_id) AS yards,
    sack AND original_yards > 0 AS escaped_sack
FROM adjustments
