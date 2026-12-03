CREATE TABLE dim_teams (
    team_id varchar(3) PRIMARY KEY,
    team_code varchar(4) NOT NULL UNIQUE,
    team_name varchar NOT NULL,
    region varchar NOT NULL,
    CONSTRAINT dim_teams_team_name_normalized CHECK (CHAR_LENGTH(team_name) > 0 AND SUBSTRING(team_name FROM 1 FOR 1) NOT SIMILAR TO '[[:space:]                 　﻿]' AND SUBSTRING(team_name FROM CHAR_LENGTH(team_name) FOR 1) NOT SIMILAR TO '[[:space:]                 　﻿]'),
    CONSTRAINT dim_teams_region_normalized CHECK (CHAR_LENGTH(region) > 0 AND SUBSTRING(region FROM 1 FOR 1) NOT SIMILAR TO '[[:space:]                 　﻿]' AND SUBSTRING(region FROM CHAR_LENGTH(region) FOR 1) NOT SIMILAR TO '[[:space:]                 　﻿]'),
    CONSTRAINT dim_teams_team_id_format
        CHECK (team_id SIMILAR TO '[A-Z]{2,3}'),
    CONSTRAINT dim_teams_team_code_format
        CHECK (team_code SIMILAR TO 'tm(0[1-9]|[12][0-9]|3[0-2])')
);

-- DuckDB requires an expression index for case-insensitive uniqueness.
CREATE UNIQUE INDEX dim_teams_team_name_ci ON dim_teams (LOWER(team_name));

CREATE TABLE dim_games (
    game_id varchar(6) PRIMARY KEY,
    season_id varchar(20) NOT NULL,
    week integer NOT NULL,
    home_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    away_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    CONSTRAINT dim_games_game_id_format
        CHECK (game_id SIMILAR TO 'gm[0-9]{4}' AND game_id <> 'gm0000'),
    CONSTRAINT dim_games_season_id_format
        CHECK (season_id SIMILAR TO '[A-Z0-9][A-Z0-9-]{0,19}'),
    CONSTRAINT dim_games_week_range
        CHECK (week BETWEEN 1 AND 18),
    CONSTRAINT dim_games_distinct_teams
        CHECK (home_team_id <> away_team_id),
    -- Partial: a Team that is home in one Game and away in another in the same Week
    -- is caught by checkOneGamePerTeamPerWeek in src/model.ts, not here.
    CONSTRAINT dim_games_one_home_game_per_week
        UNIQUE (season_id, week, home_team_id),
    CONSTRAINT dim_games_one_away_game_per_week
        UNIQUE (season_id, week, away_team_id),
    CONSTRAINT dim_games_state_team_reference
        UNIQUE (game_id, home_team_id, away_team_id)
);

CREATE TABLE dim_players (
    player_id varchar(6) PRIMARY KEY,
    UNIQUE (player_id, team_id),
    player_name varchar(60) NOT NULL,
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    age integer NOT NULL CHECK (age >= 0),
    position varchar(2) NOT NULL,
    detailed_position varchar(2) NOT NULL,
    player_unit varchar(7) NOT NULL,
    injury_status varchar(7) NOT NULL CHECK (injury_status IN ('healthy', 'injured')),
    hgt integer NOT NULL CHECK (hgt BETWEEN 0 AND 100),
    stre integer NOT NULL CHECK (stre BETWEEN 0 AND 100),
    spd integer NOT NULL CHECK (spd BETWEEN 0 AND 100),
    endu integer NOT NULL CHECK (endu BETWEEN 0 AND 100),
    thv integer NOT NULL CHECK (thv BETWEEN 0 AND 100),
    thp integer NOT NULL CHECK (thp BETWEEN 0 AND 100),
    tha integer NOT NULL CHECK (tha BETWEEN 0 AND 100),
    bsc integer NOT NULL CHECK (bsc BETWEEN 0 AND 100),
    elu integer NOT NULL CHECK (elu BETWEEN 0 AND 100),
    rtr integer NOT NULL CHECK (rtr BETWEEN 0 AND 100),
    hnd integer NOT NULL CHECK (hnd BETWEEN 0 AND 100),
    rbk integer NOT NULL CHECK (rbk BETWEEN 0 AND 100),
    pbk integer NOT NULL CHECK (pbk BETWEEN 0 AND 100),
    pcv integer NOT NULL CHECK (pcv BETWEEN 0 AND 100),
    tck integer NOT NULL CHECK (tck BETWEEN 0 AND 100),
    prs integer NOT NULL CHECK (prs BETWEEN 0 AND 100),
    rns integer NOT NULL CHECK (rns BETWEEN 0 AND 100),
    kpw integer NOT NULL CHECK (kpw BETWEEN 0 AND 100),
    kac integer NOT NULL CHECK (kac BETWEEN 0 AND 100),
    ppw integer NOT NULL CHECK (ppw BETWEEN 0 AND 100),
    pac integer NOT NULL CHECK (pac BETWEEN 0 AND 100),
    CONSTRAINT dim_players_player_id_format CHECK (player_id SIMILAR TO 'pl[1-9][0-9]{3}'),
    -- Non-ASCII whitespace: U+00A0, U+1680, U+2000-U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF.
    CONSTRAINT dim_players_name_not_blank CHECK (player_name NOT SIMILAR TO '[[:space:]                 　﻿]*'),
    CONSTRAINT dim_players_name_max_length CHECK (CHAR_LENGTH(player_name) <= 60),
    CONSTRAINT dim_players_position_combination CHECK (
        (player_unit = 'offense' AND position = detailed_position AND position IN ('QB', 'RB', 'WR', 'TE')) OR
        (player_unit = 'offense' AND position = 'OL' AND detailed_position IN ('LT', 'LG', 'C', 'RG', 'RT')) OR
        (player_unit = 'kicking' AND position = 'OL' AND detailed_position = 'LS') OR
        (player_unit = 'defense' AND position = 'DL' AND detailed_position IN ('DE', 'DT', 'NT')) OR
        (player_unit = 'defense' AND position = 'DP' AND detailed_position IN ('LB', 'CB', 'FS', 'SS')) OR
        (player_unit = 'kicking' AND position = 'K' AND detailed_position IN ('K', 'P'))
    )
);

CREATE TABLE fact_plays (
    game_id varchar(6) NOT NULL REFERENCES dim_games (game_id),
    play_id integer NOT NULL CHECK (play_id BETWEEN 1 AND 998),
    drive_number integer CHECK (drive_number > 0),
    play_order integer CHECK (play_order > 0),
    play_type varchar(18) NOT NULL CHECK (play_type IN (
        'kickoff', 'pass', 'rush', 'punt', 'fieldGoal',
        'extraPoint', 'twoPointConversion', 'onsideKick', 'penalty', 'interception', 'fumble'
    )),
    play_duration_seconds integer NOT NULL CHECK (play_duration_seconds >= 0),
    clock_run_stop_after_play varchar(7) NOT NULL
        CHECK (clock_run_stop_after_play IN ('running', 'stopped', 'expired')),
    possession_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    main_player_id varchar(6),
    related_player_id varchar(6),
    related_player_team_id varchar(3),
    yard_gain integer,
    FOREIGN KEY (main_player_id, possession_team_id) REFERENCES dim_players (player_id, team_id),
    FOREIGN KEY (related_player_id, related_player_team_id) REFERENCES dim_players (player_id, team_id),
    CHECK ((related_player_id IS NULL AND related_player_team_id IS NULL) OR
           (related_player_id IS NOT NULL AND related_player_team_id IS NOT NULL)),
    CHECK (main_player_id <> related_player_id),
    PRIMARY KEY (game_id, play_id),
    CHECK ((drive_number IS NULL AND play_order IS NULL) OR (drive_number IS NOT NULL AND play_order IS NOT NULL)),
    CHECK (CASE WHEN play_type IN ('kickoff', 'onsideKick') THEN drive_number IS NULL
                WHEN play_type IN ('extraPoint', 'twoPointConversion', 'penalty', 'fumble') THEN TRUE
                ELSE drive_number IS NOT NULL END),
    UNIQUE (game_id, drive_number, play_order)
);


CREATE TABLE fact_game_states (
    game_id varchar(6) NOT NULL,
    play_id integer NOT NULL CHECK (play_id BETWEEN 1 AND 999),
    game_state_sequence integer NOT NULL,
    home_team_id varchar(3) NOT NULL,
    away_team_id varchar(3) NOT NULL,
    possession_team_id varchar(3) NOT NULL,
    home_score integer NOT NULL CHECK (home_score >= 0),
    away_score integer NOT NULL CHECK (away_score >= 0),
    home_timeouts integer NOT NULL CHECK (home_timeouts BETWEEN 0 AND 3),
    away_timeouts integer NOT NULL CHECK (away_timeouts BETWEEN 0 AND 3),
    down integer,
    yards_to_down integer,
    yards_to_goal integer NOT NULL CHECK (yards_to_goal BETWEEN 0 AND 100),
    period varchar(2) NOT NULL CHECK (period IN ('Q1', 'Q2', 'Q3', 'Q4', 'OT')),
    clock_seconds_remaining integer NOT NULL CHECK (clock_seconds_remaining >= 0),
    clock_run_stop_status varchar(7) NOT NULL,
    PRIMARY KEY (game_id, play_id),
    FOREIGN KEY (game_id, home_team_id, away_team_id)
        REFERENCES dim_games (game_id, home_team_id, away_team_id),
    CHECK (game_state_sequence = play_id),
    CHECK (home_team_id <> away_team_id),
    CHECK (possession_team_id IN (home_team_id, away_team_id)),
    CHECK (
        (down IS NULL AND yards_to_down IS NULL) OR
        (down IS NOT NULL AND yards_to_down IS NOT NULL
         AND down BETWEEN 1 AND 4 AND yards_to_down > 0
         AND yards_to_down <= yards_to_goal)
    ),
    CHECK (
        (play_id = 999
         AND ((clock_seconds_remaining = 0 AND clock_run_stop_status = 'expired') OR
              (period = 'OT' AND clock_seconds_remaining > 0 AND clock_run_stop_status = 'stopped'))
         AND down IS NULL AND yards_to_down IS NULL) OR
        (play_id BETWEEN 1 AND 998 AND
         ((clock_seconds_remaining > 0 AND clock_run_stop_status IN ('running', 'stopped')) OR
          (clock_seconds_remaining = 0 AND clock_run_stop_status = 'expired')))
        -- The completed-record audit restricts zero-clock initial states to eligible conversions.
    )
);

CREATE TABLE fact_events (
    game_id varchar(6) NOT NULL,
    play_id integer NOT NULL,
    event_id integer NOT NULL CHECK (event_id > 0),
    event_order integer NOT NULL CHECK (event_order > 0),
    event_name varchar(60) NOT NULL,
    is_play_start boolean NOT NULL,
    is_play_end boolean NOT NULL,
    possession_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    main_player_id varchar(6),
    related_player_id varchar(6),
    related_player_team_id varchar(3),
    -- Event distance is distinct from Play yard_gain. Incomplete depth may be signed or NULL.
    -- Completed-batch validation enforces kneel loss, direct dropback loss, signed recovery movement,
    -- and NULL on tackleAssist and other non-distance Events.
    event_yards integer,
    event_details varchar,
    is_recorded boolean NOT NULL,
    FOREIGN KEY (main_player_id, possession_team_id) REFERENCES dim_players (player_id, team_id),
    FOREIGN KEY (related_player_id, related_player_team_id) REFERENCES dim_players (player_id, team_id),
    CHECK ((related_player_id IS NULL AND related_player_team_id IS NULL) OR
           (related_player_id IS NOT NULL AND related_player_team_id IS NOT NULL)),
    CHECK (main_player_id <> related_player_id),
    PRIMARY KEY (game_id, play_id, event_id),
    FOREIGN KEY (game_id, play_id) REFERENCES fact_plays (game_id, play_id),
    UNIQUE (game_id, play_id, event_order),
    CHECK (event_name SIMILAR TO '[a-z][A-Za-z0-9]*'),
    CHECK (CHAR_LENGTH(event_name) <= 60),
    CONSTRAINT fact_events_penalty_details CHECK (
        CASE WHEN event_name = 'flag' THEN
            event_details IS NOT NULL AND event_details IN ('holding', 'passInterference', 'unnecessaryRoughness', 'illegalBlockInTheBack', 'roughingThePasser', 'illegalUseOfHands', 'faceMask', 'illegalContact', 'falseStart', 'neutralZoneInfraction', 'offsides', 'illegalMotion', 'delayOfGame', 'tooManyMenOnField', 'illegalFormation', 'unsportsmanlikeConduct', 'ineligibleReceiverDownfield', 'ineligibleKickingPlayerDownfield', 'illegalBlock', 'illegalSubstitution', 'illegalTouching', 'offensiveDelayOfGame', 'defensiveDelayOfGame', 'offensiveTooManyMenOnField', 'defensiveTooManyMenOnField', 'offensiveIllegalFormation')
            AND event_yards IS NULL AND is_recorded
        WHEN event_name = 'penaltyAccepted' THEN
            event_details IS NOT NULL AND event_details IN ('scrimmage', 'spotFoul', 'tackOn')
            AND event_yards IS NOT NULL AND is_recorded
            AND main_player_id IS NULL AND related_player_id IS NULL
        WHEN event_name IN ('penaltyDeclined', 'penaltiesOffset') THEN
            event_details IS NULL AND event_yards IS NULL AND is_recorded
            AND main_player_id IS NULL AND related_player_id IS NULL
        ELSE event_details IS NULL END
    ),
    CONSTRAINT fact_events_flag_players CHECK (
        CASE WHEN event_name <> 'flag' THEN TRUE
        WHEN event_details IN ('offensiveDelayOfGame', 'defensiveDelayOfGame', 'offensiveTooManyMenOnField', 'defensiveTooManyMenOnField', 'offensiveIllegalFormation') THEN
            main_player_id IS NULL AND related_player_id IS NULL
        ELSE (main_player_id IS NOT NULL AND related_player_id IS NULL)
            OR (main_player_id IS NULL AND related_player_id IS NOT NULL
                AND related_player_team_id <> possession_team_id) END
    )
);

CREATE TABLE fact_player_game_stats (
    game_id varchar(6) NOT NULL REFERENCES dim_games (game_id),
    player_id varchar(6) NOT NULL,
    week integer NOT NULL CHECK (week BETWEEN 1 AND 18),
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    opponent_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    games_played integer NOT NULL CHECK (games_played IN (0, 1)),
    snaps integer CHECK (snaps IS NULL),
    -- BEGIN player-game-metrics
    pass_attempts integer NOT NULL CHECK (pass_attempts >= 0),
    pass_completions integer NOT NULL CHECK (pass_completions >= 0),
    pass_yards integer NOT NULL,
    pass_touchdowns integer NOT NULL CHECK (pass_touchdowns >= 0),
    interceptions_thrown integer NOT NULL CHECK (interceptions_thrown >= 0),
    pass_long integer NOT NULL,
    sacked integer NOT NULL CHECK (sacked >= 0),
    sacked_yards integer NOT NULL CHECK (sacked_yards >= 0),
    targets integer NOT NULL CHECK (targets >= 0),
    receptions integer NOT NULL CHECK (receptions >= 0),
    receiving_yards integer NOT NULL,
    receiving_touchdowns integer NOT NULL CHECK (receiving_touchdowns >= 0),
    receiving_long integer NOT NULL,
    rush_attempts integer NOT NULL CHECK (rush_attempts >= 0),
    rush_yards integer NOT NULL,
    rush_touchdowns integer NOT NULL CHECK (rush_touchdowns >= 0),
    rush_long integer NOT NULL,
    fumbles integer NOT NULL CHECK (fumbles >= 0),
    fumbles_lost integer NOT NULL CHECK (fumbles_lost >= 0),
    kick_returns integer NOT NULL CHECK (kick_returns >= 0),
    kick_return_yards integer NOT NULL,
    kick_return_touchdowns integer NOT NULL CHECK (kick_return_touchdowns >= 0),
    kick_return_long integer NOT NULL,
    punt_returns integer NOT NULL CHECK (punt_returns >= 0),
    punt_return_yards integer NOT NULL,
    punt_return_touchdowns integer NOT NULL CHECK (punt_return_touchdowns >= 0),
    punt_return_long integer NOT NULL,
    interception_return_yards integer NOT NULL,
    interception_return_touchdowns integer NOT NULL CHECK (interception_return_touchdowns >= 0),
    interception_return_long integer NOT NULL,
    fumble_returns integer NOT NULL CHECK (fumble_returns >= 0),
    fumble_return_yards integer NOT NULL,
    fumble_return_touchdowns integer NOT NULL CHECK (fumble_return_touchdowns >= 0),
    fumble_return_long integer NOT NULL,
    field_goal_returns integer NOT NULL CHECK (field_goal_returns >= 0),
    field_goal_return_yards integer NOT NULL,
    field_goal_return_touchdowns integer NOT NULL CHECK (field_goal_return_touchdowns >= 0),
    field_goal_return_long integer NOT NULL,
    fg_attempts_0_19 integer NOT NULL CHECK (fg_attempts_0_19 >= 0),
    fg_made_0_19 integer NOT NULL CHECK (fg_made_0_19 >= 0),
    fg_attempts_20_29 integer NOT NULL CHECK (fg_attempts_20_29 >= 0),
    fg_made_20_29 integer NOT NULL CHECK (fg_made_20_29 >= 0),
    fg_attempts_30_39 integer NOT NULL CHECK (fg_attempts_30_39 >= 0),
    fg_made_30_39 integer NOT NULL CHECK (fg_made_30_39 >= 0),
    fg_attempts_40_49 integer NOT NULL CHECK (fg_attempts_40_49 >= 0),
    fg_made_40_49 integer NOT NULL CHECK (fg_made_40_49 >= 0),
    fg_attempts_50_plus integer NOT NULL CHECK (fg_attempts_50_plus >= 0),
    fg_made_50_plus integer NOT NULL CHECK (fg_made_50_plus >= 0),
    fg_blocked integer NOT NULL CHECK (fg_blocked >= 0),
    fg_long integer NOT NULL,
    xp_attempts integer NOT NULL CHECK (xp_attempts >= 0),
    xp_made integer NOT NULL CHECK (xp_made >= 0),
    kickoffs integer NOT NULL CHECK (kickoffs >= 0),
    kickoff_yards integer NOT NULL,
    kickoff_touchbacks integer NOT NULL CHECK (kickoff_touchbacks >= 0),
    onside_kicks integer NOT NULL CHECK (onside_kicks >= 0),
    onside_kicks_recovered integer NOT NULL CHECK (onside_kicks_recovered >= 0),
    punts integer NOT NULL CHECK (punts >= 0),
    punt_yards integer NOT NULL,
    punt_long integer NOT NULL,
    punts_inside_20 integer NOT NULL CHECK (punts_inside_20 >= 0),
    punt_touchbacks integer NOT NULL CHECK (punt_touchbacks >= 0),
    punts_blocked integer NOT NULL CHECK (punts_blocked >= 0),
    fair_catches integer NOT NULL CHECK (fair_catches >= 0),
    -- END player-game-metrics
    PRIMARY KEY (game_id, player_id),
    FOREIGN KEY (player_id, team_id) REFERENCES dim_players (player_id, team_id),
    CHECK (team_id <> opponent_team_id)
);

CREATE TABLE fact_team_game_stats (
    game_id varchar(6) NOT NULL REFERENCES dim_games (game_id),
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    week integer NOT NULL CHECK (week BETWEEN 1 AND 18),
    opponent_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    points integer NOT NULL CHECK (points >= 0),
    points_q1 integer NOT NULL CHECK (points_q1 >= 0),
    points_q2 integer NOT NULL CHECK (points_q2 >= 0),
    points_q3 integer NOT NULL CHECK (points_q3 >= 0),
    points_q4 integer NOT NULL CHECK (points_q4 >= 0),
    points_ot integer NOT NULL CHECK (points_ot >= 0),
    -- BEGIN team-game-metrics
    pass_attempts integer NOT NULL CHECK (pass_attempts >= 0),
    pass_completions integer NOT NULL CHECK (pass_completions >= 0),
    pass_yards integer NOT NULL,
    pass_touchdowns integer NOT NULL CHECK (pass_touchdowns >= 0),
    interceptions_thrown integer NOT NULL CHECK (interceptions_thrown >= 0),
    pass_long integer NOT NULL,
    sacked integer NOT NULL CHECK (sacked >= 0),
    sacked_yards integer NOT NULL CHECK (sacked_yards >= 0),
    rush_attempts integer NOT NULL CHECK (rush_attempts >= 0),
    rush_yards integer NOT NULL,
    rush_touchdowns integer NOT NULL CHECK (rush_touchdowns >= 0),
    rush_long integer NOT NULL,
    fumbles integer NOT NULL CHECK (fumbles >= 0),
    fumbles_lost integer NOT NULL CHECK (fumbles_lost >= 0),
    kick_returns integer NOT NULL CHECK (kick_returns >= 0),
    kick_return_yards integer NOT NULL,
    kick_return_touchdowns integer NOT NULL CHECK (kick_return_touchdowns >= 0),
    kick_return_long integer NOT NULL,
    punt_returns integer NOT NULL CHECK (punt_returns >= 0),
    punt_return_yards integer NOT NULL,
    punt_return_touchdowns integer NOT NULL CHECK (punt_return_touchdowns >= 0),
    punt_return_long integer NOT NULL,
    interception_return_yards integer NOT NULL,
    interception_return_touchdowns integer NOT NULL CHECK (interception_return_touchdowns >= 0),
    interception_return_long integer NOT NULL,
    fumble_returns integer NOT NULL CHECK (fumble_returns >= 0),
    fumble_return_yards integer NOT NULL,
    fumble_return_touchdowns integer NOT NULL CHECK (fumble_return_touchdowns >= 0),
    fumble_return_long integer NOT NULL,
    field_goal_returns integer NOT NULL CHECK (field_goal_returns >= 0),
    field_goal_return_yards integer NOT NULL,
    field_goal_return_touchdowns integer NOT NULL CHECK (field_goal_return_touchdowns >= 0),
    field_goal_return_long integer NOT NULL,
    fg_attempts_0_19 integer NOT NULL CHECK (fg_attempts_0_19 >= 0),
    fg_made_0_19 integer NOT NULL CHECK (fg_made_0_19 >= 0),
    fg_attempts_20_29 integer NOT NULL CHECK (fg_attempts_20_29 >= 0),
    fg_made_20_29 integer NOT NULL CHECK (fg_made_20_29 >= 0),
    fg_attempts_30_39 integer NOT NULL CHECK (fg_attempts_30_39 >= 0),
    fg_made_30_39 integer NOT NULL CHECK (fg_made_30_39 >= 0),
    fg_attempts_40_49 integer NOT NULL CHECK (fg_attempts_40_49 >= 0),
    fg_made_40_49 integer NOT NULL CHECK (fg_made_40_49 >= 0),
    fg_attempts_50_plus integer NOT NULL CHECK (fg_attempts_50_plus >= 0),
    fg_made_50_plus integer NOT NULL CHECK (fg_made_50_plus >= 0),
    fg_blocked integer NOT NULL CHECK (fg_blocked >= 0),
    fg_long integer NOT NULL,
    xp_attempts integer NOT NULL CHECK (xp_attempts >= 0),
    xp_made integer NOT NULL CHECK (xp_made >= 0),
    kickoffs integer NOT NULL CHECK (kickoffs >= 0),
    kickoff_yards integer NOT NULL,
    kickoff_touchbacks integer NOT NULL CHECK (kickoff_touchbacks >= 0),
    onside_kicks integer NOT NULL CHECK (onside_kicks >= 0),
    onside_kicks_recovered integer NOT NULL CHECK (onside_kicks_recovered >= 0),
    punts integer NOT NULL CHECK (punts >= 0),
    punt_yards integer NOT NULL,
    punt_long integer NOT NULL,
    punts_inside_20 integer NOT NULL CHECK (punts_inside_20 >= 0),
    punt_touchbacks integer NOT NULL CHECK (punt_touchbacks >= 0),
    punts_blocked integer NOT NULL CHECK (punts_blocked >= 0),
    fair_catches integer NOT NULL CHECK (fair_catches >= 0),
    unassigned_pass_attempts integer NOT NULL CHECK (unassigned_pass_attempts >= 0),
    unassigned_pass_completions integer NOT NULL CHECK (unassigned_pass_completions >= 0),
    unassigned_pass_yards integer NOT NULL,
    unassigned_pass_touchdowns integer NOT NULL CHECK (unassigned_pass_touchdowns >= 0),
    unassigned_interceptions_thrown integer NOT NULL CHECK (unassigned_interceptions_thrown >= 0),
    unassigned_pass_long integer,
    unassigned_sacked integer NOT NULL CHECK (unassigned_sacked >= 0),
    unassigned_sacked_yards integer NOT NULL CHECK (unassigned_sacked_yards >= 0),
    unassigned_rush_attempts integer NOT NULL CHECK (unassigned_rush_attempts >= 0),
    unassigned_rush_yards integer NOT NULL,
    unassigned_rush_touchdowns integer NOT NULL CHECK (unassigned_rush_touchdowns >= 0),
    unassigned_rush_long integer,
    unassigned_fumbles integer NOT NULL CHECK (unassigned_fumbles >= 0),
    unassigned_fumbles_lost integer NOT NULL CHECK (unassigned_fumbles_lost >= 0),
    unassigned_kick_returns integer NOT NULL CHECK (unassigned_kick_returns >= 0),
    unassigned_kick_return_yards integer NOT NULL,
    unassigned_kick_return_touchdowns integer NOT NULL CHECK (unassigned_kick_return_touchdowns >= 0),
    unassigned_kick_return_long integer,
    unassigned_punt_returns integer NOT NULL CHECK (unassigned_punt_returns >= 0),
    unassigned_punt_return_yards integer NOT NULL,
    unassigned_punt_return_touchdowns integer NOT NULL CHECK (unassigned_punt_return_touchdowns >= 0),
    unassigned_punt_return_long integer,
    unassigned_interception_return_yards integer NOT NULL,
    unassigned_interception_return_touchdowns integer NOT NULL CHECK (unassigned_interception_return_touchdowns >= 0),
    unassigned_interception_return_long integer,
    unassigned_fumble_returns integer NOT NULL CHECK (unassigned_fumble_returns >= 0),
    unassigned_fumble_return_yards integer NOT NULL,
    unassigned_fumble_return_touchdowns integer NOT NULL CHECK (unassigned_fumble_return_touchdowns >= 0),
    unassigned_fumble_return_long integer,
    unassigned_field_goal_returns integer NOT NULL CHECK (unassigned_field_goal_returns >= 0),
    unassigned_field_goal_return_yards integer NOT NULL,
    unassigned_field_goal_return_touchdowns integer NOT NULL CHECK (unassigned_field_goal_return_touchdowns >= 0),
    unassigned_field_goal_return_long integer,
    unassigned_fg_attempts_0_19 integer NOT NULL CHECK (unassigned_fg_attempts_0_19 >= 0),
    unassigned_fg_made_0_19 integer NOT NULL CHECK (unassigned_fg_made_0_19 >= 0),
    unassigned_fg_attempts_20_29 integer NOT NULL CHECK (unassigned_fg_attempts_20_29 >= 0),
    unassigned_fg_made_20_29 integer NOT NULL CHECK (unassigned_fg_made_20_29 >= 0),
    unassigned_fg_attempts_30_39 integer NOT NULL CHECK (unassigned_fg_attempts_30_39 >= 0),
    unassigned_fg_made_30_39 integer NOT NULL CHECK (unassigned_fg_made_30_39 >= 0),
    unassigned_fg_attempts_40_49 integer NOT NULL CHECK (unassigned_fg_attempts_40_49 >= 0),
    unassigned_fg_made_40_49 integer NOT NULL CHECK (unassigned_fg_made_40_49 >= 0),
    unassigned_fg_attempts_50_plus integer NOT NULL CHECK (unassigned_fg_attempts_50_plus >= 0),
    unassigned_fg_made_50_plus integer NOT NULL CHECK (unassigned_fg_made_50_plus >= 0),
    unassigned_fg_blocked integer NOT NULL CHECK (unassigned_fg_blocked >= 0),
    unassigned_fg_long integer,
    unassigned_xp_attempts integer NOT NULL CHECK (unassigned_xp_attempts >= 0),
    unassigned_xp_made integer NOT NULL CHECK (unassigned_xp_made >= 0),
    unassigned_kickoffs integer NOT NULL CHECK (unassigned_kickoffs >= 0),
    unassigned_kickoff_yards integer NOT NULL,
    unassigned_kickoff_touchbacks integer NOT NULL CHECK (unassigned_kickoff_touchbacks >= 0),
    unassigned_onside_kicks integer NOT NULL CHECK (unassigned_onside_kicks >= 0),
    unassigned_onside_kicks_recovered integer NOT NULL CHECK (unassigned_onside_kicks_recovered >= 0),
    unassigned_punts integer NOT NULL CHECK (unassigned_punts >= 0),
    unassigned_punt_yards integer NOT NULL,
    unassigned_punt_long integer,
    unassigned_punts_inside_20 integer NOT NULL CHECK (unassigned_punts_inside_20 >= 0),
    unassigned_punt_touchbacks integer NOT NULL CHECK (unassigned_punt_touchbacks >= 0),
    unassigned_punts_blocked integer NOT NULL CHECK (unassigned_punts_blocked >= 0),
    unassigned_fair_catches integer NOT NULL CHECK (unassigned_fair_catches >= 0),
    net_pass_yards integer NOT NULL,
    total_yards integer NOT NULL,
    turnovers integer NOT NULL CHECK (turnovers >= 0),
    -- END team-game-metrics
    PRIMARY KEY (game_id, team_id),
    CHECK (team_id <> opponent_team_id)
);
-- BEGIN generated-game-stat-views
CREATE VIEW offensive_stat_credits AS
-- Independent SQL attribution. Ignore bookkeeping when finding the preceding action.
WITH actions AS (
    SELECT e.*, LAG(e.event_name) OVER (PARTITION BY e.game_id, e.play_id ORDER BY e.event_order) AS previous_name
    FROM fact_events e
    JOIN fact_plays p ON p.game_id = e.game_id AND p.play_id = e.play_id
    WHERE e.is_recorded AND p.play_type NOT IN ('extraPoint', 'twoPointConversion')
      AND e.event_name NOT IN ('flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset')
), segments AS (
    SELECT *, SUM(CASE WHEN event_name = 'possessionChange' THEN 1 ELSE 0 END)
        OVER (PARTITION BY game_id, play_id ORDER BY event_order ROWS UNBOUNDED PRECEDING) AS segment
    FROM actions
), context AS (
    SELECT *,
        MAX(CASE WHEN event_name = 'passComplete' THEN 1 ELSE 0 END) OVER action_context AS completed,
        MAX(CASE WHEN event_name = 'passComplete' THEN main_player_id END) OVER action_context AS passer,
        MAX(CASE WHEN event_name IN ('run', 'kneel', 'sack', 'puntBlocked', 'fieldGoalBlocked')
                      OR (event_name = 'fumble' AND previous_name = 'dropback') THEN 1 ELSE 0 END) OVER action_context AS rushing,
        MAX(CASE WHEN event_name IN ('puntBlocked', 'fieldGoalBlocked') THEN 1 ELSE 0 END) OVER action_context AS blocked
    FROM segments
    WINDOW action_context AS (PARTITION BY game_id, play_id, segment ORDER BY event_order ROWS UNBOUNDED PRECEDING)
)
SELECT game_id, play_id AS action_id, possession_team_id AS team_id, main_player_id AS player_id, 'pass_attempts' AS metric, 1 AS value FROM context WHERE event_name IN ('passComplete', 'passIncomplete', 'interception')
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'pass_completions', 1 FROM context WHERE event_name = 'passComplete'
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'pass_yards', event_yards FROM context WHERE event_name = 'passComplete'
UNION ALL SELECT game_id, play_id, possession_team_id, related_player_id, 'targets', 1 FROM context WHERE event_name IN ('passComplete', 'passIncomplete')
UNION ALL SELECT game_id, play_id, possession_team_id, related_player_id, 'receptions', 1 FROM context WHERE event_name = 'passComplete'
UNION ALL SELECT game_id, play_id, possession_team_id, related_player_id, 'receiving_yards', event_yards FROM context WHERE event_name = 'passComplete'
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'interceptions_thrown', 1 FROM context WHERE event_name = 'interception'
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'sacked', 1 FROM context WHERE event_name = 'sack'
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'sacked_yards', -event_yards FROM context WHERE event_name = 'sack'
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'rush_attempts', 1 FROM context WHERE (event_name IN ('run', 'kneel') AND blocked = 0) OR (event_name = 'fumble' AND previous_name = 'dropback')
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'rush_yards', event_yards FROM context WHERE event_name IN ('run', 'kneel') OR (event_name = 'fumble' AND previous_name = 'dropback')
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'fumbles', 1 FROM context WHERE event_name = 'fumble'
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'fumbles_lost', 1 FROM fact_plays WHERE play_type = 'fumble'
UNION ALL SELECT game_id, play_id, possession_team_id, passer, 'pass_yards', event_yards FROM context WHERE event_name = 'fumbleRecovered' AND completed = 1
UNION ALL SELECT game_id, play_id, possession_team_id, related_player_id, 'receiving_yards', event_yards FROM context WHERE event_name = 'fumbleRecovered' AND completed = 1
UNION ALL SELECT game_id, play_id, possession_team_id, related_player_id, 'rush_yards', event_yards FROM context WHERE event_name IN ('fumbleRecovered', 'puntRecovered', 'fieldGoalRecovered') AND completed = 0 AND rushing = 1 AND event_yards IS NOT NULL
UNION ALL SELECT game_id, play_id, possession_team_id, passer, 'pass_touchdowns', 1 FROM context WHERE event_name = 'touchdown' AND completed = 1
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'receiving_touchdowns', 1 FROM context WHERE event_name = 'touchdown' AND completed = 1
UNION ALL SELECT game_id, play_id, possession_team_id, main_player_id, 'rush_touchdowns', 1 FROM context WHERE event_name = 'touchdown' AND completed = 0 AND rushing = 1;

CREATE VIEW return_stat_credits AS
-- Independent attribution of recorded non-conversion returns and their own-Team recoveries.
WITH actions AS (
    SELECT e.*, CASE e.event_name
        WHEN 'kickoffReturn' THEN 'kick_return' WHEN 'onsideKickReturn' THEN 'kick_return'
        WHEN 'puntReturn' THEN 'punt_return' WHEN 'interceptionReturn' THEN 'interception_return'
        WHEN 'fumbleReturn' THEN 'fumble_return' WHEN 'fieldGoalReturn' THEN 'field_goal_return'
    END AS return_family
    FROM fact_events e
    JOIN fact_plays p ON p.game_id = e.game_id AND p.play_id = e.play_id
    WHERE e.is_recorded AND p.play_type NOT IN ('extraPoint', 'twoPointConversion')
), segments AS (
    SELECT *, SUM(CASE WHEN event_name = 'possessionChange' THEN 1 ELSE 0 END)
        OVER (PARTITION BY game_id, play_id ORDER BY event_order ROWS UNBOUNDED PRECEDING) AS segment
    FROM actions
), return_orders AS (
    SELECT *, MAX(CASE WHEN return_family IS NOT NULL THEN event_order END)
        OVER (PARTITION BY game_id, play_id, segment ORDER BY event_order ROWS UNBOUNDED PRECEDING) AS return_order
    FROM segments
), attributed AS (
    SELECT e.*, r.return_family AS family,
        CAST(e.play_id AS VARCHAR) || ':' || CAST(e.return_order AS VARCHAR) AS action_id
    FROM return_orders e
    JOIN actions r ON r.game_id = e.game_id AND r.play_id = e.play_id AND r.event_order = e.return_order
)
SELECT game_id, action_id, possession_team_id AS team_id,
    CASE WHEN event_name = 'fumbleRecovered' THEN related_player_id ELSE main_player_id END AS player_id,
    family || '_yards' AS metric, event_yards AS value
FROM attributed WHERE event_order = return_order OR event_name = 'fumbleRecovered'
UNION ALL
SELECT game_id, action_id, possession_team_id, main_player_id,
    CASE family WHEN 'kick_return' THEN 'kick_returns' WHEN 'punt_return' THEN 'punt_returns'
        WHEN 'fumble_return' THEN 'fumble_returns' ELSE 'field_goal_returns' END, 1
FROM attributed WHERE event_order = return_order AND family <> 'interception_return'
UNION ALL
SELECT game_id, action_id, possession_team_id, main_player_id, family || '_touchdowns', 1
FROM attributed WHERE event_name = 'touchdown';

CREATE VIEW kicking_stat_credits AS
-- Independent SQL kicking attribution, over validated source records.
WITH play_flags AS (
    SELECT p.*, EXISTS (SELECT 1 FROM fact_events e WHERE e.game_id = p.game_id AND e.play_id = p.play_id AND e.is_recorded AND e.event_name = 'flag') AS has_flag
    FROM fact_plays p
), heads AS (
    SELECT *, CASE WHEN (play_type = 'fumble' AND drive_number IS NULL)
        OR (play_type = 'penalty' AND NOT has_flag AND LAG(has_flag) OVER (PARTITION BY game_id ORDER BY play_id)) THEN 0 ELSE 1 END AS head
    FROM play_flags
), grouped AS (
    SELECT *, SUM(head) OVER (PARTITION BY game_id ORDER BY play_id ROWS UNBOUNDED PRECEDING) AS action_group
    FROM heads
), endings AS (
    SELECT game_id, action_group, MAX(play_id) AS last_play FROM grouped GROUP BY game_id, action_group
), action_results AS (
    SELECT ends.game_id, ends.action_group, s.possession_team_id AS final_team, s.yards_to_goal AS final_yards
    FROM endings ends JOIN fact_game_states s ON s.game_id = ends.game_id AND s.play_id = (
        SELECT MIN(next_state.play_id) FROM fact_game_states next_state
        WHERE next_state.game_id = ends.game_id AND next_state.play_id > ends.last_play
    )
), actions AS (
    SELECT e.*, p.yard_gain, initial.yards_to_goal,
        CASE WHEN e.event_name = 'kickoff' THEN CASE WHEN e.possession_team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END ELSE e.possession_team_id END AS credited_team,
        CASE WHEN e.possession_team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END AS receiving_team,
        result.final_team, result.final_yards,
        EXISTS (SELECT 1 FROM fact_events x WHERE x.game_id = e.game_id AND x.play_id = e.play_id AND x.is_recorded AND x.event_name = 'fieldGoalGood') AS made,
        EXISTS (SELECT 1 FROM fact_events x WHERE x.game_id = e.game_id AND x.play_id = e.play_id AND x.is_recorded AND x.event_name IN ('fieldGoalBlocked', 'puntBlocked')) AS blocked,
        EXISTS (SELECT 1 FROM fact_events x JOIN grouped xp ON xp.game_id = x.game_id AND xp.play_id = x.play_id WHERE x.game_id = e.game_id AND xp.action_group = p.action_group AND x.is_recorded AND x.event_name = 'touchback') AS touchback,
        EXISTS (SELECT 1 FROM fact_events x WHERE x.game_id = e.game_id AND x.play_id = e.play_id AND x.is_recorded AND x.event_name = 'onsideKickSuccessful') AS onside_success
    FROM fact_events e JOIN grouped p ON p.game_id = e.game_id AND p.play_id = e.play_id
    JOIN dim_games g ON g.game_id = e.game_id
    JOIN fact_game_states initial ON initial.game_id = e.game_id AND initial.play_id = e.play_id
    JOIN action_results result ON result.game_id = e.game_id AND result.action_group = p.action_group
    WHERE e.is_recorded AND p.play_type <> 'twoPointConversion'
), distances AS (
    SELECT *, CASE WHEN made THEN yard_gain ELSE yards_to_goal + 17 END AS distance FROM actions
), bands AS (
    SELECT *, CASE WHEN distance < 20 THEN '0_19' WHEN distance < 30 THEN '20_29' WHEN distance < 40 THEN '30_39' WHEN distance < 50 THEN '40_49' ELSE '50_plus' END AS band FROM distances
)
SELECT game_id, CAST(play_id AS VARCHAR) AS action_id, credited_team AS team_id, main_player_id AS player_id, 'fg_attempts_' || band AS metric, 1 AS value FROM bands WHERE event_name = 'fieldGoalKick'
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'fg_made_' || band, 1 FROM bands WHERE event_name = 'fieldGoalKick' AND made
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'fg_long', distance FROM bands WHERE event_name = 'fieldGoalKick' AND made
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'fg_blocked', 1 FROM bands WHERE event_name = 'fieldGoalKick' AND blocked
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'xp_attempts', 1 FROM bands WHERE event_name = 'extraPointKick'
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'xp_made', 1 FROM bands WHERE event_name = 'extraPointGood'
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'fair_catches', 1 FROM bands WHERE event_name = 'fairCatch'
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'kickoffs', 1 FROM bands WHERE event_name = 'kickoff'
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'kickoff_yards', -event_yards FROM bands WHERE event_name = 'kickoff'
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'kickoff_touchbacks', 1 FROM bands WHERE event_name = 'kickoff' AND touchback
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'onside_kicks', 1 FROM bands WHERE event_name = 'onsideKick'
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, related_player_id, 'onside_kicks_recovered', 1 FROM bands WHERE event_name = 'onsideKick' AND onside_success
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'punts', 1 FROM bands WHERE event_name = 'punt'
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'punt_yards', event_yards FROM bands WHERE event_name = 'punt'
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'punt_touchbacks', 1 FROM bands WHERE event_name = 'punt' AND touchback
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'punts_blocked', 1 FROM bands WHERE event_name = 'punt' AND blocked
UNION ALL SELECT game_id, CAST(play_id AS VARCHAR), credited_team, main_player_id, 'punts_inside_20', 1 FROM bands WHERE event_name = 'punt' AND NOT blocked AND NOT touchback AND final_team = receiving_team AND final_yards > 80;

CREATE VIEW game_stat_credits AS
SELECT game_id, CAST(action_id AS VARCHAR) AS action_id, team_id, player_id, metric, value FROM offensive_stat_credits
UNION ALL
SELECT game_id, action_id, team_id, player_id, metric, value FROM return_stat_credits
UNION ALL
SELECT game_id, action_id, team_id, player_id, metric, value FROM kicking_stat_credits;

CREATE VIEW game_stat_values AS
SELECT game_id, team_id, player_id, metric, CASE WHEN metric = 'fg_long' THEN MAX(value) ELSE SUM(value) END AS value
FROM game_stat_credits
GROUP BY game_id, team_id, player_id, metric
UNION ALL
SELECT game_id, team_id, player_id, CASE metric WHEN 'pass_yards' THEN 'pass_long' WHEN 'receiving_yards' THEN 'receiving_long' WHEN 'rush_yards' THEN 'rush_long' WHEN 'kick_return_yards' THEN 'kick_return_long' WHEN 'punt_return_yards' THEN 'punt_return_long' WHEN 'interception_return_yards' THEN 'interception_return_long' WHEN 'fumble_return_yards' THEN 'fumble_return_long' WHEN 'field_goal_return_yards' THEN 'field_goal_return_long' WHEN 'punt_yards' THEN 'punt_long' END, MAX(value)
FROM (
    SELECT game_id, team_id, player_id, action_id, metric, SUM(value) AS value
    FROM game_stat_credits
    WHERE metric IN ('pass_yards', 'receiving_yards', 'rush_yards', 'kick_return_yards', 'punt_return_yards', 'interception_return_yards', 'fumble_return_yards', 'field_goal_return_yards', 'punt_yards')
    GROUP BY game_id, team_id, player_id, action_id, metric
) action_distances
GROUP BY game_id, team_id, player_id, metric;

CREATE VIEW game_score_stats AS
-- Run over validated stored Game records. State order is Play identity, never Clock value.
WITH team_states AS (
    SELECT g.game_id, g.week, g.home_team_id AS team_id, g.away_team_id AS opponent_team_id,
           0 AS team_order, s.play_id, s.period, s.home_score AS score, f.home_score AS points
    FROM dim_games g
    JOIN fact_game_states f ON f.game_id = g.game_id AND f.play_id = 999
    JOIN fact_game_states s ON s.game_id = g.game_id
    UNION ALL
    SELECT g.game_id, g.week, g.away_team_id, g.home_team_id,
           1, s.play_id, s.period, s.away_score, f.away_score
    FROM dim_games g
    JOIN fact_game_states f ON f.game_id = g.game_id AND f.play_id = 999
    JOIN fact_game_states s ON s.game_id = g.game_id
), boundaries AS (
    SELECT *,
           FIRST_VALUE(score) OVER (PARTITION BY game_id, team_id, period ORDER BY play_id) AS period_start_score,
           LEAD(period) OVER (PARTITION BY game_id, team_id ORDER BY play_id) AS next_period,
           LEAD(play_id) OVER (PARTITION BY game_id, team_id ORDER BY play_id) AS next_play_id,
           LEAD(score) OVER (PARTITION BY game_id, team_id ORDER BY play_id) AS next_score
    FROM team_states
), period_points AS (
    SELECT *, CASE WHEN next_period <> period OR next_play_id = 999
                   THEN next_score - period_start_score ELSE 0 END AS gained
    FROM boundaries
)
SELECT game_id, week, team_id, opponent_team_id, points,
       CAST(SUM(CASE WHEN period = 'Q1' THEN gained ELSE 0 END) AS INTEGER) AS points_q1,
       CAST(SUM(CASE WHEN period = 'Q2' THEN gained ELSE 0 END) AS INTEGER) AS points_q2,
       CAST(SUM(CASE WHEN period = 'Q3' THEN gained ELSE 0 END) AS INTEGER) AS points_q3,
       CAST(SUM(CASE WHEN period = 'Q4' THEN gained ELSE 0 END) AS INTEGER) AS points_q4,
       CAST(SUM(CASE WHEN period = 'OT' THEN gained ELSE 0 END) AS INTEGER) AS points_ot
FROM period_points
GROUP BY game_id, week, team_id, opponent_team_id, points, team_order
ORDER BY game_id, team_order;
-- END generated-game-stat-views
