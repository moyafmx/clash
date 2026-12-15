-- Independent SQL attribution of defensive action, excluding conversions and cancelled history.
WITH actions AS (
    SELECT e.*, m.sack_start AND NOT m.escaped_sack AS credited_sack,
        CASE WHEN e.possession_team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END AS defender_team,
        LAG(e.event_name) OVER (PARTITION BY e.league_id, e.game_id, e.play_id ORDER BY e.event_order) AS previous_name,
        LAG(e.related_player_id) OVER (PARTITION BY e.league_id, e.game_id, e.play_id ORDER BY e.event_order) AS previous_related,
        LEAD(e.event_name) OVER (PARTITION BY e.league_id, e.game_id, e.play_id ORDER BY e.event_order) AS next_name,
        MAX(CASE WHEN e.event_name IN ('run','kneel','sack','fumble','fumbleRecovered','fumbleLost','possessionChange','puntReturn','kickoffReturn','onsideKickReturn','interceptionReturn','fumbleReturn','fieldGoalReturn','passComplete') THEN e.event_order END)
            OVER (PARTITION BY e.league_id, e.game_id, e.play_id ORDER BY e.event_order ROWS UNBOUNDED PRECEDING) AS movement_order
    FROM fact_events e
    JOIN fact_plays p ON p.game_id = e.game_id AND p.league_id = e.league_id AND p.play_id = e.play_id
    JOIN dim_games g ON g.game_id = e.game_id AND g.league_id = e.league_id
    LEFT JOIN offensive_movement m ON e.league_id = m.league_id AND e.game_id = m.game_id
        AND e.play_id = m.play_id AND e.event_order = m.event_order
    WHERE e.is_recorded AND p.play_type NOT IN ('extraPoint','twoPointConversion')
      AND e.event_name NOT IN ('flag','penaltyAccepted','penaltyDeclined','penaltiesOffset')
), endings AS (
    SELECT a.*, movement.event_name AS movement_name, movement.event_yards AS movement_yards,
        movement.related_player_id AS movement_defender
    FROM actions a LEFT JOIN actions movement ON movement.game_id = a.game_id AND movement.league_id = a.league_id AND movement.play_id = a.play_id AND movement.event_order = a.movement_order
)
SELECT league_id, game_id, CAST(play_id AS VARCHAR) AS action_id, defender_team AS team_id, related_player_id AS player_id, 'tackles_solo' AS metric, 1 AS value
FROM endings WHERE event_name IN ('tackleInbounds','playerOutbounds') AND related_player_id IS NOT NULL AND (previous_name IS NULL OR previous_name <> 'tackleAssist')
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), defender_team, related_player_id, 'tackles_assisted', 1
FROM endings WHERE event_name = 'tackleAssist' OR (event_name IN ('tackleInbounds','playerOutbounds') AND related_player_id IS NOT NULL AND previous_name = 'tackleAssist')
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), defender_team, related_player_id, 'sacks', 1 FROM endings WHERE credited_sack
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), defender_team, related_player_id, 'tackles_for_loss', 1 FROM endings WHERE credited_sack AND related_player_id IS NOT NULL
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), defender_team, related_player_id, 'tackles_solo', 1 FROM endings WHERE credited_sack AND related_player_id IS NOT NULL AND (event_name = 'fumble' OR next_name = 'fumble')
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), defender_team, related_player_id, 'tackles_for_loss', 1 FROM endings
WHERE (event_name IN ('tackleAssist','tackleInbounds','playerOutbounds') AND related_player_id IS NOT NULL AND movement_name = 'run' AND movement_yards < 0)
   OR (event_name = 'tackleAssist' AND movement_name = 'sack' AND related_player_id <> movement_defender)
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), defender_team, related_player_id, 'interceptions', 1 FROM endings WHERE event_name = 'interception'
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), defender_team, related_player_id, 'forced_fumbles', 1 FROM endings WHERE event_name = 'fumble' AND related_player_id IS NOT NULL
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), CASE WHEN event_name = 'fumbleRecovered' THEN possession_team_id ELSE defender_team END, related_player_id, 'fumble_recoveries', 1 FROM endings WHERE event_name IN ('fumbleRecovered','fumbleLost')
UNION ALL
SELECT league_id, game_id, CAST(play_id AS VARCHAR), defender_team, CASE WHEN previous_name = 'tackleInbounds' THEN previous_related ELSE NULL END, 'safeties', 1 FROM endings WHERE event_name = 'safety'
