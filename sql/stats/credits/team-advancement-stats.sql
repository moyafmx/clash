-- Independent relational derivation of observed action and penalty first downs.
WITH ordered_events AS (
    SELECT e.*, LAG(event_name) OVER (PARTITION BY league_id, game_id, play_id ORDER BY event_order) AS previous_event,
        MIN(CASE WHEN event_name='possessionChange' THEN event_order END) OVER (PARTITION BY league_id, game_id, play_id) AS change_order
    FROM fact_events e WHERE is_recorded AND event_name NOT IN ('flag','penaltyAccepted','penaltyDeclined','penaltiesOffset')
), actions AS (
    SELECT league_id, game_id, play_id,
        BOOL_OR(event_name='possessionChange') AS changed,
        BOOL_OR(event_name='twoPointConversionGood') AS two_good,
        BOOL_OR((change_order IS NULL OR event_order<change_order) AND
            (event_name IN ('passComplete','passIncomplete','interception','sack') OR
             event_name IN ('run','kneel') OR (event_name='fumble' AND previous_event='dropback'))) AS attempted,
        BOOL_OR((change_order IS NULL OR event_order<change_order) AND event_name='passComplete') AS passing,
        BOOL_OR((change_order IS NULL OR event_order<change_order) AND (event_name IN ('run','kneel','sack') OR (event_name='fumble' AND previous_event='dropback'))) AS rushing,
        BOOL_OR((change_order IS NULL OR event_order<change_order) AND event_name='touchdown') AS touchdown,
        SUM(CASE WHEN (change_order IS NULL OR event_order<change_order) AND (event_name IN ('run','kneel','passComplete','sack','fumbleRecovered') OR (event_name='fumble' AND previous_event='dropback')) THEN COALESCE(event_yards,0) ELSE 0 END) AS gain
    FROM ordered_events GROUP BY league_id, game_id,play_id
), states AS (
    SELECT *, LEAD(play_id) OVER w AS next_id, LEAD(possession_team_id) OVER w AS next_team,
        LEAD(down) OVER w AS next_down, LEAD(yards_to_down) OVER w AS next_distance,
        LEAD(yards_to_goal) OVER w AS next_yards, LEAD(period) OVER w AS next_period
    FROM fact_game_states WINDOW w AS (PARTITION BY league_id, game_id ORDER BY play_id)
), observations AS (
    SELECT p.league_id, p.game_id,p.play_id,p.possession_team_id AS team_id,p.play_type,s.down,s.yards_to_down,s.yards_to_goal,s.next_yards,s.next_down,s.next_team,s.next_distance,
        COALESCE(a.attempted,false) AS attempted, COALESCE(a.two_good,false) AS two_good,
        CASE WHEN a.passing THEN 'pass' WHEN a.rushing THEN 'rush' END AS family,
        COALESCE(a.changed,false) AS changed, COALESCE(a.touchdown,false) AS touchdown,COALESCE(a.gain,0) AS gain,
        s.next_id=999 OR s.period<>s.next_period OR EXISTS (
            SELECT 1 FROM fact_events e WHERE e.game_id=n.game_id AND e.league_id=n.league_id AND e.play_id=n.play_id AND n.play_type='clock'
                AND e.event_name IN ('endOfQuarter','endOfHalf','endOfRegulation','endOfOvertime')
        ) AS period_ended,
        s.next_team=p.possession_team_id AND s.next_down=1 AND n.drive_number=p.drive_number AND p.drive_number IS NOT NULL AS observed_reset,
        EXISTS (SELECT 1 FROM accepted_fouls f WHERE f.game_id=p.game_id AND f.league_id=p.league_id AND (f.play_id=p.play_id OR f.flag_play_id=p.play_id) AND f.team_id<>p.possession_team_id) AS defensive_foul,
        EXISTS (SELECT 1 FROM accepted_fouls f JOIN states award ON award.game_id=f.game_id AND award.league_id=f.league_id AND award.play_id=f.play_id
            WHERE f.game_id=p.game_id AND f.league_id=p.league_id AND (f.play_id=p.play_id OR f.flag_play_id=p.play_id) AND f.team_id=p.possession_team_id
                AND award.next_team=p.possession_team_id AND award.next_down=s.down) AS replayed
    FROM fact_plays p JOIN states s ON s.game_id=p.game_id AND s.league_id=p.league_id AND s.play_id=p.play_id
    LEFT JOIN fact_plays n ON n.game_id=p.game_id AND n.league_id=p.league_id AND n.play_id=s.next_id
    LEFT JOIN actions a ON a.game_id=p.game_id AND a.league_id=p.league_id AND a.play_id=p.play_id
), awards AS (
    SELECT *, COALESCE(play_type NOT IN ('extraPoint','twoPointConversion') AND down IS NOT NULL AND family IS NOT NULL AND NOT changed AND NOT replayed AND
        (touchdown OR (observed_reset AND (gain>=yards_to_down OR NOT defensive_foul)) OR (period_ended AND gain>=yards_to_down)),false) AS first_action
    FROM observations
), penalty_awards AS (
    SELECT f.league_id, f.game_id,o.team_id,COUNT(*) AS first_penalty
    FROM accepted_fouls f JOIN awards o ON o.game_id=f.game_id AND o.league_id=f.league_id AND o.play_id=f.play_id
    WHERE NOT (f.flag_play_id=f.play_id AND o.first_action) AND o.down IS NOT NULL AND o.yards_to_down IS NOT NULL
        AND f.team_id<>o.team_id AND o.next_team=o.team_id AND o.next_down=1
        AND (o.down<>1 OR o.yards_to_goal-o.next_yards>=o.yards_to_down OR o.next_distance>o.yards_to_down-(o.yards_to_goal-o.next_yards))
    GROUP BY f.league_id, f.game_id,o.team_id
), totals AS (
    SELECT league_id, game_id,team_id,COUNT(*) FILTER (WHERE first_action AND family='rush') AS first_downs_rush,
        COUNT(*) FILTER (WHERE first_action AND family='pass') AS first_downs_pass,
        COUNT(*) FILTER (WHERE down=3 AND attempted AND NOT replayed AND play_type NOT IN ('extraPoint','twoPointConversion')) AS third_down_attempts,
        COUNT(*) FILTER (WHERE down=3 AND attempted AND first_action) AS third_down_conversions,
        COUNT(*) FILTER (WHERE down=4 AND attempted AND NOT replayed AND play_type NOT IN ('extraPoint','twoPointConversion')) AS fourth_down_attempts,
        COUNT(*) FILTER (WHERE down=4 AND attempted AND first_action) AS fourth_down_conversions,
        COUNT(*) FILTER (WHERE play_type='twoPointConversion') AS two_point_attempts,
        COUNT(*) FILTER (WHERE play_type='twoPointConversion' AND two_good) AS two_point_made
    FROM awards GROUP BY league_id, game_id,team_id
), teams AS (
    SELECT league_id, game_id,home_team_id AS team_id FROM dim_games UNION ALL SELECT league_id, game_id,away_team_id FROM dim_games
)
SELECT t.league_id, t.game_id,t.team_id,
    COALESCE(a.first_downs_rush,0)+COALESCE(a.first_downs_pass,0)+COALESCE(p.first_penalty,0) AS first_downs,
    COALESCE(a.first_downs_rush,0) AS first_downs_rush,COALESCE(a.first_downs_pass,0) AS first_downs_pass,COALESCE(p.first_penalty,0) AS first_downs_penalty,
    COALESCE(a.third_down_attempts,0) AS third_down_attempts,COALESCE(a.third_down_conversions,0) AS third_down_conversions,
    COALESCE(a.fourth_down_attempts,0) AS fourth_down_attempts,COALESCE(a.fourth_down_conversions,0) AS fourth_down_conversions,
    COALESCE(a.two_point_attempts,0) AS two_point_attempts,COALESCE(a.two_point_made,0) AS two_point_made
FROM teams t LEFT JOIN totals a USING (league_id, game_id,team_id) LEFT JOIN penalty_awards p USING (league_id, game_id,team_id)
