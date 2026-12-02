-- Run after complete batches: final Clock continuity and a single OT Period.
WITH copied_continuations AS (
    SELECT p.game_id, p.play_id
    FROM fact_plays AS p
    JOIN fact_plays AS previous
        ON previous.game_id = p.game_id AND previous.play_id = p.play_id - 1
    JOIN fact_game_states AS s ON s.game_id = p.game_id AND s.play_id = p.play_id
    JOIN fact_game_states AS original ON original.game_id = previous.game_id AND original.play_id = previous.play_id
    JOIN fact_events AS first_event ON first_event.game_id = p.game_id AND first_event.play_id = p.play_id AND first_event.event_order = 1
    JOIN fact_events AS last_action ON last_action.game_id = previous.game_id AND last_action.play_id = previous.play_id
    WHERE p.play_type = 'fumble' AND p.drive_number IS NULL AND p.play_order IS NULL
      AND previous.play_type IN ('interception', 'fumble', 'punt', 'kickoff', 'fieldGoal')
      AND first_event.event_name = 'fumble' AND first_event.is_play_start AND first_event.is_recorded
      AND first_event.possession_team_id = p.possession_team_id
      AND last_action.event_order = (
          SELECT MAX(e.event_order) FROM fact_events AS e
          WHERE e.game_id = previous.game_id AND e.play_id = previous.play_id
            AND e.event_name NOT IN ('flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset')
      )
      AND last_action.event_name IN ('interceptionReturn', 'fumbleReturn', 'puntReturn', 'kickoffReturn', 'fieldGoalReturn', 'fumbleRecovered')
      AND last_action.is_recorded AND last_action.possession_team_id = p.possession_team_id
      AND s.home_team_id = original.home_team_id AND s.away_team_id = original.away_team_id
      AND s.possession_team_id = original.possession_team_id
      AND s.home_score = original.home_score AND s.away_score = original.away_score
      AND s.home_timeouts = original.home_timeouts AND s.away_timeouts = original.away_timeouts
      AND s.down IS NOT DISTINCT FROM original.down
      AND s.yards_to_down IS NOT DISTINCT FROM original.yards_to_down
      AND s.yards_to_goal = original.yards_to_goal AND s.period = original.period
      AND s.clock_seconds_remaining = original.clock_seconds_remaining
      AND s.clock_run_stop_status = original.clock_run_stop_status
), clock_groups AS (
    SELECT s.*, p.play_duration_seconds, p.clock_run_stop_after_play,
           SUM(CASE WHEN c.play_id IS NULL THEN 1 ELSE 0 END)
               OVER (PARTITION BY s.game_id ORDER BY s.play_id) AS clock_group
    FROM fact_game_states AS s
    JOIN fact_plays AS p ON p.game_id = s.game_id AND p.play_id = s.play_id
    LEFT JOIN copied_continuations AS c ON c.game_id = s.game_id AND c.play_id = s.play_id
), ending_clocks AS (
    SELECT game_id, play_id, period, clock_run_stop_after_play,
           FIRST_VALUE(clock_seconds_remaining)
               OVER (PARTITION BY game_id, clock_group ORDER BY play_id)
           - SUM(play_duration_seconds)
               OVER (PARTITION BY game_id, clock_group ORDER BY play_id) AS ending_seconds
    FROM clock_groups
)
SELECT final.game_id, final.play_id, 'final_clock_mismatch' AS violation
FROM fact_game_states AS final
JOIN ending_clocks AS last_play ON last_play.game_id = final.game_id
    AND last_play.play_id = (SELECT MAX(p.play_id) FROM fact_plays AS p WHERE p.game_id = final.game_id)
WHERE final.play_id = 999
  AND (final.period <> last_play.period OR final.clock_seconds_remaining <> last_play.ending_seconds
       OR final.clock_run_stop_status <> last_play.clock_run_stop_after_play)
UNION ALL
SELECT s.game_id, s.play_id, 'second_overtime_period' AS violation
FROM fact_game_states AS s
WHERE s.period <> 'OT' AND EXISTS (
    SELECT 1 FROM fact_game_states AS prior
    WHERE prior.game_id = s.game_id AND prior.play_id < s.play_id AND prior.period = 'OT'
)
UNION ALL
SELECT s.game_id, s.play_id, 'overtime_clock_reset' AS violation
FROM fact_game_states AS s
JOIN ending_clocks AS prior ON prior.game_id = s.game_id
    AND prior.play_id = (SELECT MAX(p.play_id) FROM fact_plays AS p
                         WHERE p.game_id = s.game_id AND p.play_id < s.play_id)
LEFT JOIN copied_continuations AS c ON c.game_id = s.game_id AND c.play_id = s.play_id
WHERE s.period = 'OT' AND prior.period = 'OT' AND c.play_id IS NULL
  AND s.clock_seconds_remaining > prior.ending_seconds
ORDER BY game_id, play_id;
