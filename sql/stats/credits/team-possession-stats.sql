-- Independent accounting of observed running Clock intervals over validated records.
WITH flags AS (
    SELECT p.*, EXISTS (SELECT 1 FROM fact_events e WHERE e.game_id=p.game_id AND e.league_id=p.league_id AND e.play_id=p.play_id AND e.is_recorded AND e.event_name='flag') AS has_flag,
        play_type='fumble' AND drive_number IS NULL AS continuation
    FROM fact_plays p
), heads AS (
    SELECT *, play_type='penalty' AND NOT has_flag AND COALESCE(LAG(has_flag) OVER (PARTITION BY league_id, game_id ORDER BY play_id), false) AS linked
    FROM flags
), groups AS (
    SELECT *, SUM(CASE WHEN continuation OR linked THEN 0 ELSE 1 END) OVER (PARTITION BY league_id, game_id ORDER BY play_id) AS action_group,
        SUM(CASE WHEN continuation THEN 0 ELSE 1 END) OVER (PARTITION BY league_id, game_id ORDER BY play_id) AS clock_group
    FROM heads
), clocks AS (
    SELECT p.*, s.period, s.yards_to_goal,
        FIRST_VALUE(s.clock_seconds_remaining) OVER (PARTITION BY p.league_id, p.game_id, clock_group ORDER BY p.play_id)
        - SUM(play_duration_seconds) OVER (PARTITION BY p.league_id, p.game_id, clock_group ORDER BY p.play_id) AS end_clock,
        FIRST_VALUE(CASE WHEN play_type='onsideKick' THEN CASE WHEN p.possession_team_id=g.home_team_id THEN g.away_team_id ELSE g.home_team_id END ELSE p.possession_team_id END)
            OVER (PARTITION BY p.league_id, p.game_id, action_group ORDER BY p.play_id) AS action_team,
        ROW_NUMBER() OVER (PARTITION BY p.league_id, p.game_id, drive_number ORDER BY p.play_id) AS drive_order
    FROM groups p JOIN fact_game_states s ON s.game_id=p.game_id AND s.league_id=p.league_id AND s.play_id=p.play_id
    JOIN dim_games g ON g.game_id=p.game_id AND g.league_id=p.league_id
), intervals AS (
    SELECT p.league_id, p.game_id, p.action_team AS team_id, p.play_duration_seconds AS seconds FROM clocks p
    UNION ALL
    SELECT p.league_id, p.game_id, CASE WHEN n.linked THEN p.action_team ELSE s.possession_team_id END,
        CASE WHEN p.period=s.period THEN p.end_clock-s.clock_seconds_remaining ELSE p.end_clock END
    FROM clocks p JOIN clocks n ON n.game_id=p.game_id AND n.league_id=p.league_id AND n.play_id=(SELECT MIN(q.play_id) FROM clocks q WHERE q.game_id=p.game_id AND q.league_id=p.league_id AND q.play_id>p.play_id)
    JOIN fact_game_states s ON s.game_id=n.game_id AND s.league_id=n.league_id AND s.play_id=n.play_id
    WHERE p.clock_run_stop_after_play='running' AND NOT n.continuation
), times AS (
    SELECT league_id, game_id, team_id, SUM(seconds) AS seconds FROM intervals GROUP BY league_id, game_id, team_id
), drives AS (
    SELECT league_id, game_id, possession_team_id AS team_id, COUNT(*) AS drives, SUM(100-yards_to_goal) AS starts
    FROM clocks WHERE drive_number IS NOT NULL AND drive_order=1 GROUP BY league_id, game_id, possession_team_id
), teams AS (
    SELECT league_id, game_id, home_team_id AS team_id FROM dim_games UNION ALL SELECT league_id, game_id, away_team_id FROM dim_games
)
SELECT t.league_id, t.game_id, t.team_id, COALESCE(d.drives,0) AS drives, COALESCE(d.starts,0) AS drive_start_yards, COALESCE(p.seconds,0) AS time_of_possession
FROM teams t LEFT JOIN drives d USING (league_id, game_id,team_id) LEFT JOIN times p USING (league_id, game_id,team_id)
