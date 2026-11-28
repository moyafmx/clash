-- Both primary keys enforce uniqueness. This query finds missing partners and possession mismatches.
-- Run after a complete batch: Plays and their initial states are inserted separately.
SELECT
    COALESCE(p.game_id, s.game_id) AS game_id,
    COALESCE(p.play_id, s.play_id) AS play_id,
    CASE WHEN p.game_id IS NULL THEN 'missing_play'
         WHEN s.game_id IS NULL THEN 'missing_initial_game_state'
         ELSE 'possession_mismatch' END AS violation
FROM fact_plays AS p
FULL OUTER JOIN fact_game_states AS s
    ON p.game_id = s.game_id AND p.play_id = s.play_id
WHERE s.game_id IS NULL
   OR (p.game_id IS NULL AND s.play_id <> 999)
   OR p.possession_team_id <> s.possession_team_id
ORDER BY game_id, play_id;
