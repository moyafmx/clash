CREATE TABLE dim_teams (
    team_id varchar(3) PRIMARY KEY,
    team_code varchar(4) NOT NULL UNIQUE,
    team_name varchar NOT NULL,
    region varchar NOT NULL,
    conference varchar(3) NOT NULL CHECK (conference IN ('AFC', 'NFC')),
    division varchar(5) NOT NULL CHECK (division IN ('NORTH', 'SOUTH', 'EAST', 'WEST')),
    CONSTRAINT dim_teams_team_name_normalized CHECK (CHAR_LENGTH(team_name) > 0 AND SUBSTRING(team_name FROM 1 FOR 1) NOT SIMILAR TO '[[:space:]                 　﻿]' AND SUBSTRING(team_name FROM CHAR_LENGTH(team_name) FOR 1) NOT SIMILAR TO '[[:space:]                 　﻿]'),
    CONSTRAINT dim_teams_region_normalized CHECK (CHAR_LENGTH(region) > 0 AND SUBSTRING(region FROM 1 FOR 1) NOT SIMILAR TO '[[:space:]                 　﻿]' AND SUBSTRING(region FROM CHAR_LENGTH(region) FOR 1) NOT SIMILAR TO '[[:space:]                 　﻿]'),
    CONSTRAINT dim_teams_team_id_format
        CHECK (team_id SIMILAR TO '[A-Z]{2,3}'),
    CONSTRAINT dim_teams_team_code_format
        CHECK (team_code SIMILAR TO 'tm(0[1-9]|[12][0-9]|3[0-2])')
);

-- DuckDB requires an expression index for case-insensitive uniqueness.
CREATE UNIQUE INDEX dim_teams_team_name_ci ON dim_teams (LOWER(team_name));

CREATE TABLE dim_seasons (
    season_id varchar(20) PRIMARY KEY
        CHECK (season_id SIMILAR TO '[A-Z0-9][A-Z0-9-]{0,19}')
);

CREATE TABLE dim_leagues (
    league_id varchar(20) PRIMARY KEY
        CHECK (league_id SIMILAR TO '[A-Z0-9][A-Z0-9-]{0,19}'),
    season_id varchar(20) NOT NULL REFERENCES dim_seasons (season_id),
    UNIQUE (league_id, season_id)
);

CREATE TABLE dim_scheduled_games (
    scheduled_game_id varchar(6) NOT NULL
        CHECK (scheduled_game_id SIMILAR TO 'gm[0-9]{4}' AND scheduled_game_id <> 'gm0000'),
    season_id varchar(20) NOT NULL REFERENCES dim_seasons (season_id),
    week integer NOT NULL CHECK (week BETWEEN 1 AND 18),
    home_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    away_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    CHECK (home_team_id <> away_team_id),
    PRIMARY KEY (season_id, scheduled_game_id),
    UNIQUE (season_id, scheduled_game_id, week, home_team_id, away_team_id),
    UNIQUE (season_id, week, home_team_id),
    UNIQUE (season_id, week, away_team_id)
);

CREATE TABLE dim_games (
    game_id varchar(6) NOT NULL
        CHECK (game_id SIMILAR TO 'gm[0-9]{4}' AND game_id <> 'gm0000'),
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    scheduled_game_id varchar(6) NOT NULL,
    week integer NOT NULL,
    home_team_id varchar(3) NOT NULL,
    away_team_id varchar(3) NOT NULL,
    period_seconds integer NOT NULL CHECK (period_seconds > 0),
    FOREIGN KEY (league_id, season_id) REFERENCES dim_leagues (league_id, season_id),
    FOREIGN KEY (season_id, scheduled_game_id, week, home_team_id, away_team_id)
        REFERENCES dim_scheduled_games (season_id, scheduled_game_id, week, home_team_id, away_team_id),
    PRIMARY KEY (league_id, game_id),
    UNIQUE (league_id, scheduled_game_id),
    UNIQUE (game_id, league_id, season_id),
    UNIQUE (game_id, league_id, season_id, home_team_id, away_team_id),
    UNIQUE (game_id, league_id, season_id, week)
);

CREATE TABLE dim_players (
    player_id varchar(6) NOT NULL,
    season_id varchar(20) NOT NULL REFERENCES dim_seasons (season_id),
    PRIMARY KEY (season_id, player_id),
    UNIQUE (season_id, player_id, team_id),
    player_name varchar(60) NOT NULL,
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    age integer NOT NULL CHECK (age >= 0),
    position varchar(2) NOT NULL,
    detailed_position varchar(2) NOT NULL,
    player_unit varchar(7) NOT NULL,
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
    game_id varchar(6) NOT NULL,
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    play_id integer NOT NULL CHECK (play_id BETWEEN 1 AND 998),
    drive_number integer CHECK (drive_number > 0),
    play_order integer CHECK (play_order > 0),
    play_type varchar(18) NOT NULL CHECK (play_type IN (
        'kickoff', 'pass', 'rush', 'punt', 'fieldGoal',
        'extraPoint', 'twoPointConversion', 'onsideKick', 'penalty', 'interception', 'fumble', 'clock'
    )),
    play_duration_seconds integer NOT NULL CHECK (play_duration_seconds >= 0),
    clock_run_stop_after_play varchar(7) NOT NULL
        CHECK (clock_run_stop_after_play IN ('running', 'stopped', 'expired')),
    possession_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    main_player_id varchar(6),
    related_player_id varchar(6),
    related_player_team_id varchar(3),
    yard_gain integer,
    FOREIGN KEY (season_id, main_player_id, possession_team_id) REFERENCES dim_players (season_id, player_id, team_id),
    FOREIGN KEY (season_id, related_player_id, related_player_team_id) REFERENCES dim_players (season_id, player_id, team_id),
    CHECK ((related_player_id IS NULL AND related_player_team_id IS NULL) OR
           (related_player_id IS NOT NULL AND related_player_team_id IS NOT NULL)),
    CHECK (main_player_id <> related_player_id),
    PRIMARY KEY (league_id, game_id, play_id),
    CHECK ((drive_number IS NULL AND play_order IS NULL) OR (drive_number IS NOT NULL AND play_order IS NOT NULL)),
    CHECK (CASE WHEN play_type IN ('kickoff', 'onsideKick') THEN drive_number IS NULL
                WHEN play_type IN ('extraPoint', 'twoPointConversion', 'penalty', 'fumble', 'clock') THEN TRUE
                ELSE drive_number IS NOT NULL END),
    CHECK (play_type <> 'clock' OR (main_player_id IS NULL AND related_player_id IS NULL
           AND yard_gain IS NULL AND clock_run_stop_after_play <> 'running')),
    FOREIGN KEY (game_id, league_id, season_id) REFERENCES dim_games (game_id, league_id, season_id),
    UNIQUE (game_id, play_id, league_id, season_id),
    UNIQUE (league_id, game_id, drive_number, play_order)
);


CREATE TABLE fact_game_states (
    game_id varchar(6) NOT NULL,
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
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
    PRIMARY KEY (league_id, game_id, play_id),
    FOREIGN KEY (game_id, league_id, season_id, home_team_id, away_team_id)
        REFERENCES dim_games (game_id, league_id, season_id, home_team_id, away_team_id),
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
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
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
    -- and NULL on tackleAssist and other non-distance Events. A flag may hold its spot foul's location (spec Q9).
    event_yards integer,
    event_details varchar,
    is_recorded boolean NOT NULL,
    FOREIGN KEY (season_id, main_player_id, possession_team_id) REFERENCES dim_players (season_id, player_id, team_id),
    FOREIGN KEY (season_id, related_player_id, related_player_team_id) REFERENCES dim_players (season_id, player_id, team_id),
    CHECK ((related_player_id IS NULL AND related_player_team_id IS NULL) OR
           (related_player_id IS NOT NULL AND related_player_team_id IS NOT NULL)),
    CHECK (main_player_id <> related_player_id),
    PRIMARY KEY (league_id, game_id, play_id, event_id),
    FOREIGN KEY (game_id, play_id, league_id, season_id) REFERENCES fact_plays (game_id, play_id, league_id, season_id),
    UNIQUE (league_id, game_id, play_id, event_order),
    CHECK (event_name SIMILAR TO '[a-z][A-Za-z0-9]*'),
    CHECK (CHAR_LENGTH(event_name) <= 60),
    CONSTRAINT fact_events_penalty_details CHECK (
        CASE WHEN event_name = 'flag' THEN
            event_details IS NOT NULL AND event_details IN ('holding', 'passInterference', 'unnecessaryRoughness', 'illegalBlockInTheBack', 'roughingThePasser', 'illegalUseOfHands', 'faceMask', 'illegalContact', 'falseStart', 'neutralZoneInfraction', 'offsides', 'illegalMotion', 'delayOfGame', 'tooManyMenOnField', 'illegalFormation', 'unsportsmanlikeConduct', 'ineligibleReceiverDownfield', 'ineligibleKickingPlayerDownfield', 'illegalBlock', 'illegalSubstitution', 'illegalTouching', 'offensiveDelayOfGame', 'defensiveDelayOfGame', 'offensiveTooManyMenOnField', 'defensiveTooManyMenOnField', 'offensiveIllegalFormation')
            AND is_recorded
        WHEN event_name = 'penaltyAccepted' THEN
            event_details IS NOT NULL AND event_details IN ('scrimmage', 'spotFoul', 'tackOn', 'kickEndOrFoulSpot')
            AND event_yards IS NOT NULL AND is_recorded
            AND main_player_id IS NULL AND related_player_id IS NULL
        WHEN event_name = 'kickFirstTouch' THEN
            (event_details IS NULL OR event_details = 'landingZone')
            AND event_yards IS NULL AND is_recorded AND NOT is_play_start AND NOT is_play_end
            AND main_player_id IS NULL AND related_player_id IS NULL
        WHEN event_name = 'timeout' THEN
            event_details IS NOT NULL AND event_details IN ('possessionTeam', 'opponent')
            AND event_yards IS NULL AND is_recorded AND main_player_id IS NULL AND related_player_id IS NULL
        WHEN event_name = 'injury' THEN
            event_details IS NOT NULL AND event_details IN ('Knee', 'Ankle', 'Shoulder', 'Hip & groin', 'Hamstring', 'Foot & toe', 'Head & face', 'Wrist & hand', 'Back', 'Lower leg', 'Chest & ribs', 'Thigh', 'Neck', 'Arm & elbow', 'Abdomen & core', 'Achilles', 'Other')
            AND event_yards IS NULL AND is_recorded AND NOT is_play_start AND is_play_end
            AND ((main_player_id IS NOT NULL AND related_player_id IS NULL)
                OR (main_player_id IS NULL AND related_player_id IS NOT NULL
                    AND related_player_team_id <> possession_team_id))
        WHEN event_name IN ('twoMinuteWarning', 'endOfQuarter', 'endOfHalf', 'halftime',
                            'endOfRegulation', 'endOfOvertime', 'endOfGame', 'penaltyDeclined', 'penaltiesOffset') THEN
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

CREATE TABLE fact_injury_players (
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    game_id varchar(6) NOT NULL,
    play_id integer NOT NULL,
    team_id varchar(3) NOT NULL,
    player_id varchar(6) NOT NULL,
    injury_type varchar(14) NOT NULL CHECK (injury_type IN ('Knee', 'Ankle', 'Shoulder', 'Hip & groin', 'Hamstring', 'Foot & toe', 'Head & face', 'Wrist & hand', 'Back', 'Lower leg', 'Chest & ribs', 'Thigh', 'Neck', 'Arm & elbow', 'Abdomen & core', 'Achilles', 'Other')),
    injury_week_start integer NOT NULL,
    injury_week_end integer NOT NULL,
    total_injury_weeks integer NOT NULL CHECK (total_injury_weeks >= 0),
    CHECK (injury_week_end = injury_week_start + total_injury_weeks),
    PRIMARY KEY (league_id, game_id, play_id),
    FOREIGN KEY (game_id, play_id, league_id, season_id) REFERENCES fact_plays (game_id, play_id, league_id, season_id),
    FOREIGN KEY (game_id, league_id, season_id, injury_week_start) REFERENCES dim_games (game_id, league_id, season_id, week),
    FOREIGN KEY (season_id, player_id, team_id) REFERENCES dim_players (season_id, player_id, team_id)
);

-- A Player's Snap Count in one Game, for Players with at least one snap.
CREATE TABLE fact_player_snaps (
    game_id varchar(6) NOT NULL,
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    player_id varchar(6) NOT NULL,
    team_id varchar(3) NOT NULL,
    snaps integer NOT NULL CHECK (snaps >= 1),
    PRIMARY KEY (game_id, league_id, season_id, player_id),
    FOREIGN KEY (game_id, league_id, season_id) REFERENCES dim_games (game_id, league_id, season_id),
    FOREIGN KEY (season_id, player_id, team_id) REFERENCES dim_players (season_id, player_id, team_id)
);

CREATE TABLE fact_player_game_stats (
    game_id varchar(6) NOT NULL,
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    player_id varchar(6) NOT NULL,
    week integer NOT NULL CHECK (week BETWEEN 1 AND 18),
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    opponent_team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    games_played integer NOT NULL CHECK (games_played = CASE WHEN snaps > 0 THEN 1 ELSE 0 END),
    snaps integer NOT NULL DEFAULT 0 CHECK (snaps >= 0),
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
    tackles_solo integer NOT NULL CHECK (tackles_solo >= 0),
    tackles_assisted integer NOT NULL CHECK (tackles_assisted >= 0),
    tackles_for_loss integer NOT NULL CHECK (tackles_for_loss >= 0),
    sacks integer NOT NULL CHECK (sacks >= 0),
    interceptions integer NOT NULL CHECK (interceptions >= 0),
    forced_fumbles integer NOT NULL CHECK (forced_fumbles >= 0),
    fumble_recoveries integer NOT NULL CHECK (fumble_recoveries >= 0),
    safeties integer NOT NULL CHECK (safeties >= 0),
    -- END player-game-metrics
    PRIMARY KEY (league_id, game_id, player_id),
    FOREIGN KEY (season_id, player_id, team_id) REFERENCES dim_players (season_id, player_id, team_id),
    FOREIGN KEY (game_id, league_id, season_id, week) REFERENCES dim_games (game_id, league_id, season_id, week),
    CHECK (team_id <> opponent_team_id)
);

CREATE TABLE fact_team_game_stats (
    game_id varchar(6) NOT NULL,
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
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
    tackles_solo integer NOT NULL CHECK (tackles_solo >= 0),
    tackles_assisted integer NOT NULL CHECK (tackles_assisted >= 0),
    tackles_for_loss integer NOT NULL CHECK (tackles_for_loss >= 0),
    sacks integer NOT NULL CHECK (sacks >= 0),
    interceptions integer NOT NULL CHECK (interceptions >= 0),
    forced_fumbles integer NOT NULL CHECK (forced_fumbles >= 0),
    fumble_recoveries integer NOT NULL CHECK (fumble_recoveries >= 0),
    safeties integer NOT NULL CHECK (safeties >= 0),
    penalties integer NOT NULL CHECK (penalties >= 0),
    penalty_yards integer NOT NULL CHECK (penalty_yards >= 0),
    net_pass_yards integer NOT NULL,
    total_yards integer NOT NULL,
    turnovers integer NOT NULL CHECK (turnovers >= 0),
    first_downs integer NOT NULL CHECK (first_downs >= 0),
    first_downs_rush integer NOT NULL CHECK (first_downs_rush >= 0),
    first_downs_pass integer NOT NULL CHECK (first_downs_pass >= 0),
    first_downs_penalty integer NOT NULL CHECK (first_downs_penalty >= 0),
    third_down_attempts integer NOT NULL CHECK (third_down_attempts >= 0),
    third_down_conversions integer NOT NULL CHECK (third_down_conversions >= 0),
    fourth_down_attempts integer NOT NULL CHECK (fourth_down_attempts >= 0),
    fourth_down_conversions integer NOT NULL CHECK (fourth_down_conversions >= 0),
    two_point_attempts integer NOT NULL CHECK (two_point_attempts >= 0),
    two_point_made integer NOT NULL CHECK (two_point_made >= 0),
    drives integer NOT NULL CHECK (drives >= 0),
    drive_start_yards integer NOT NULL CHECK (drive_start_yards >= 0),
    time_of_possession integer NOT NULL CHECK (time_of_possession >= 0),
    -- END team-game-metrics
    PRIMARY KEY (league_id, game_id, team_id),
    FOREIGN KEY (game_id, league_id, season_id, week) REFERENCES dim_games (game_id, league_id, season_id, week),
    CHECK (team_id <> opponent_team_id)
);

-- BEGIN rank-metric-tables (generated by scripts/generate-rank-metrics.ts)
CREATE TABLE fact_team_rank_metrics (
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    week integer NOT NULL CHECK (week BETWEEN 1 AND 18),
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    games_played integer NOT NULL CHECK (games_played >= 0),
    games_won integer NOT NULL CHECK (games_won >= 0),
    games_lost integer NOT NULL CHECK (games_lost >= 0),
    games_tied integer NOT NULL CHECK (games_tied >= 0),
    CHECK (games_won + games_lost + games_tied = games_played),
    division_rank integer NOT NULL CHECK (division_rank BETWEEN 1 AND 4),
    conference_rank integer NOT NULL CHECK (conference_rank BETWEEN 1 AND 16),
    points_total integer NOT NULL,
    points_per_game double CHECK ((points_per_game IS NULL) = (games_played = 0)),
    points_total_rank integer NOT NULL CHECK (points_total_rank >= 1),
    points_per_game_rank integer CHECK ((points_per_game_rank IS NULL) = (games_played = 0) AND points_per_game_rank >= 1),
    total_yards_total integer NOT NULL,
    total_yards_per_game double CHECK ((total_yards_per_game IS NULL) = (games_played = 0)),
    total_yards_total_rank integer NOT NULL CHECK (total_yards_total_rank >= 1),
    total_yards_per_game_rank integer CHECK ((total_yards_per_game_rank IS NULL) = (games_played = 0) AND total_yards_per_game_rank >= 1),
    pass_yards_total integer NOT NULL,
    pass_yards_per_game double CHECK ((pass_yards_per_game IS NULL) = (games_played = 0)),
    pass_yards_total_rank integer NOT NULL CHECK (pass_yards_total_rank >= 1),
    pass_yards_per_game_rank integer CHECK ((pass_yards_per_game_rank IS NULL) = (games_played = 0) AND pass_yards_per_game_rank >= 1),
    sacked_yards_total integer NOT NULL,
    sacked_yards_per_game double CHECK ((sacked_yards_per_game IS NULL) = (games_played = 0)),
    sacked_yards_total_rank integer NOT NULL CHECK (sacked_yards_total_rank >= 1),
    sacked_yards_per_game_rank integer CHECK ((sacked_yards_per_game_rank IS NULL) = (games_played = 0) AND sacked_yards_per_game_rank >= 1),
    rush_yards_total integer NOT NULL,
    rush_yards_per_game double CHECK ((rush_yards_per_game IS NULL) = (games_played = 0)),
    rush_yards_total_rank integer NOT NULL CHECK (rush_yards_total_rank >= 1),
    rush_yards_per_game_rank integer CHECK ((rush_yards_per_game_rank IS NULL) = (games_played = 0) AND rush_yards_per_game_rank >= 1),
    pass_attempts_total integer NOT NULL,
    pass_attempts_per_game double CHECK ((pass_attempts_per_game IS NULL) = (games_played = 0)),
    pass_attempts_total_rank integer NOT NULL CHECK (pass_attempts_total_rank >= 1),
    pass_attempts_per_game_rank integer CHECK ((pass_attempts_per_game_rank IS NULL) = (games_played = 0) AND pass_attempts_per_game_rank >= 1),
    rush_attempts_total integer NOT NULL,
    rush_attempts_per_game double CHECK ((rush_attempts_per_game IS NULL) = (games_played = 0)),
    rush_attempts_total_rank integer NOT NULL CHECK (rush_attempts_total_rank >= 1),
    rush_attempts_per_game_rank integer CHECK ((rush_attempts_per_game_rank IS NULL) = (games_played = 0) AND rush_attempts_per_game_rank >= 1),
    pass_touchdowns_total integer NOT NULL,
    pass_touchdowns_per_game double CHECK ((pass_touchdowns_per_game IS NULL) = (games_played = 0)),
    pass_touchdowns_total_rank integer NOT NULL CHECK (pass_touchdowns_total_rank >= 1),
    pass_touchdowns_per_game_rank integer CHECK ((pass_touchdowns_per_game_rank IS NULL) = (games_played = 0) AND pass_touchdowns_per_game_rank >= 1),
    rush_touchdowns_total integer NOT NULL,
    rush_touchdowns_per_game double CHECK ((rush_touchdowns_per_game IS NULL) = (games_played = 0)),
    rush_touchdowns_total_rank integer NOT NULL CHECK (rush_touchdowns_total_rank >= 1),
    rush_touchdowns_per_game_rank integer CHECK ((rush_touchdowns_per_game_rank IS NULL) = (games_played = 0) AND rush_touchdowns_per_game_rank >= 1),
    first_downs_total integer NOT NULL,
    first_downs_per_game double CHECK ((first_downs_per_game IS NULL) = (games_played = 0)),
    first_downs_total_rank integer NOT NULL CHECK (first_downs_total_rank >= 1),
    first_downs_per_game_rank integer CHECK ((first_downs_per_game_rank IS NULL) = (games_played = 0) AND first_downs_per_game_rank >= 1),
    third_down_conversions_total integer NOT NULL,
    third_down_conversions_per_game double CHECK ((third_down_conversions_per_game IS NULL) = (games_played = 0)),
    third_down_conversions_total_rank integer NOT NULL CHECK (third_down_conversions_total_rank >= 1),
    third_down_conversions_per_game_rank integer CHECK ((third_down_conversions_per_game_rank IS NULL) = (games_played = 0) AND third_down_conversions_per_game_rank >= 1),
    interceptions_thrown_total integer NOT NULL,
    interceptions_thrown_per_game double CHECK ((interceptions_thrown_per_game IS NULL) = (games_played = 0)),
    interceptions_thrown_total_rank integer NOT NULL CHECK (interceptions_thrown_total_rank >= 1),
    interceptions_thrown_per_game_rank integer CHECK ((interceptions_thrown_per_game_rank IS NULL) = (games_played = 0) AND interceptions_thrown_per_game_rank >= 1),
    fumbles_lost_total integer NOT NULL,
    fumbles_lost_per_game double CHECK ((fumbles_lost_per_game IS NULL) = (games_played = 0)),
    fumbles_lost_total_rank integer NOT NULL CHECK (fumbles_lost_total_rank >= 1),
    fumbles_lost_per_game_rank integer CHECK ((fumbles_lost_per_game_rank IS NULL) = (games_played = 0) AND fumbles_lost_per_game_rank >= 1),
    sacks_total integer NOT NULL,
    sacks_per_game double CHECK ((sacks_per_game IS NULL) = (games_played = 0)),
    sacks_total_rank integer NOT NULL CHECK (sacks_total_rank >= 1),
    sacks_per_game_rank integer CHECK ((sacks_per_game_rank IS NULL) = (games_played = 0) AND sacks_per_game_rank >= 1),
    penalties_total integer NOT NULL,
    penalties_per_game double CHECK ((penalties_per_game IS NULL) = (games_played = 0)),
    penalties_total_rank integer NOT NULL CHECK (penalties_total_rank >= 1),
    penalties_per_game_rank integer CHECK ((penalties_per_game_rank IS NULL) = (games_played = 0) AND penalties_per_game_rank >= 1),
    penalty_yards_total integer NOT NULL,
    penalty_yards_per_game double CHECK ((penalty_yards_per_game IS NULL) = (games_played = 0)),
    penalty_yards_total_rank integer NOT NULL CHECK (penalty_yards_total_rank >= 1),
    penalty_yards_per_game_rank integer CHECK ((penalty_yards_per_game_rank IS NULL) = (games_played = 0) AND penalty_yards_per_game_rank >= 1),
    time_of_possession_total integer NOT NULL,
    time_of_possession_per_game double CHECK ((time_of_possession_per_game IS NULL) = (games_played = 0)),
    time_of_possession_total_rank integer NOT NULL CHECK (time_of_possession_total_rank >= 1),
    time_of_possession_per_game_rank integer CHECK ((time_of_possession_per_game_rank IS NULL) = (games_played = 0) AND time_of_possession_per_game_rank >= 1),
    return_yards_total integer NOT NULL,
    return_yards_per_game double CHECK ((return_yards_per_game IS NULL) = (games_played = 0)),
    return_yards_total_rank integer NOT NULL CHECK (return_yards_total_rank >= 1),
    return_yards_per_game_rank integer CHECK ((return_yards_per_game_rank IS NULL) = (games_played = 0) AND return_yards_per_game_rank >= 1),
    defense_touchdowns_total integer NOT NULL,
    defense_touchdowns_per_game double CHECK ((defense_touchdowns_per_game IS NULL) = (games_played = 0)),
    defense_touchdowns_total_rank integer NOT NULL CHECK (defense_touchdowns_total_rank >= 1),
    defense_touchdowns_per_game_rank integer CHECK ((defense_touchdowns_per_game_rank IS NULL) = (games_played = 0) AND defense_touchdowns_per_game_rank >= 1),
    two_point_conversions_made_total integer NOT NULL,
    two_point_conversions_made_per_game double CHECK ((two_point_conversions_made_per_game IS NULL) = (games_played = 0)),
    two_point_conversions_made_total_rank integer NOT NULL CHECK (two_point_conversions_made_total_rank >= 1),
    two_point_conversions_made_per_game_rank integer CHECK ((two_point_conversions_made_per_game_rank IS NULL) = (games_played = 0) AND two_point_conversions_made_per_game_rank >= 1),
    field_goals_attempted_total integer NOT NULL,
    field_goals_attempted_per_game double CHECK ((field_goals_attempted_per_game IS NULL) = (games_played = 0)),
    field_goals_attempted_total_rank integer NOT NULL CHECK (field_goals_attempted_total_rank >= 1),
    field_goals_attempted_per_game_rank integer CHECK ((field_goals_attempted_per_game_rank IS NULL) = (games_played = 0) AND field_goals_attempted_per_game_rank >= 1),
    field_goals_made_total integer NOT NULL,
    field_goals_made_per_game double CHECK ((field_goals_made_per_game IS NULL) = (games_played = 0)),
    field_goals_made_total_rank integer NOT NULL CHECK (field_goals_made_total_rank >= 1),
    field_goals_made_per_game_rank integer CHECK ((field_goals_made_per_game_rank IS NULL) = (games_played = 0) AND field_goals_made_per_game_rank >= 1),
    PRIMARY KEY (league_id, season_id, week, team_id),
    FOREIGN KEY (league_id, season_id) REFERENCES dim_leagues (league_id, season_id)
);

CREATE TABLE fact_team_rank_metrics_allowed (
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    week integer NOT NULL CHECK (week BETWEEN 1 AND 18),
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    games_played integer NOT NULL CHECK (games_played >= 0),
    points_total integer NOT NULL,
    points_per_game double CHECK ((points_per_game IS NULL) = (games_played = 0)),
    points_total_rank integer NOT NULL CHECK (points_total_rank >= 1),
    points_per_game_rank integer CHECK ((points_per_game_rank IS NULL) = (games_played = 0) AND points_per_game_rank >= 1),
    total_yards_total integer NOT NULL,
    total_yards_per_game double CHECK ((total_yards_per_game IS NULL) = (games_played = 0)),
    total_yards_total_rank integer NOT NULL CHECK (total_yards_total_rank >= 1),
    total_yards_per_game_rank integer CHECK ((total_yards_per_game_rank IS NULL) = (games_played = 0) AND total_yards_per_game_rank >= 1),
    pass_yards_total integer NOT NULL,
    pass_yards_per_game double CHECK ((pass_yards_per_game IS NULL) = (games_played = 0)),
    pass_yards_total_rank integer NOT NULL CHECK (pass_yards_total_rank >= 1),
    pass_yards_per_game_rank integer CHECK ((pass_yards_per_game_rank IS NULL) = (games_played = 0) AND pass_yards_per_game_rank >= 1),
    sacked_yards_total integer NOT NULL,
    sacked_yards_per_game double CHECK ((sacked_yards_per_game IS NULL) = (games_played = 0)),
    sacked_yards_total_rank integer NOT NULL CHECK (sacked_yards_total_rank >= 1),
    sacked_yards_per_game_rank integer CHECK ((sacked_yards_per_game_rank IS NULL) = (games_played = 0) AND sacked_yards_per_game_rank >= 1),
    rush_yards_total integer NOT NULL,
    rush_yards_per_game double CHECK ((rush_yards_per_game IS NULL) = (games_played = 0)),
    rush_yards_total_rank integer NOT NULL CHECK (rush_yards_total_rank >= 1),
    rush_yards_per_game_rank integer CHECK ((rush_yards_per_game_rank IS NULL) = (games_played = 0) AND rush_yards_per_game_rank >= 1),
    pass_attempts_total integer NOT NULL,
    pass_attempts_per_game double CHECK ((pass_attempts_per_game IS NULL) = (games_played = 0)),
    pass_attempts_total_rank integer NOT NULL CHECK (pass_attempts_total_rank >= 1),
    pass_attempts_per_game_rank integer CHECK ((pass_attempts_per_game_rank IS NULL) = (games_played = 0) AND pass_attempts_per_game_rank >= 1),
    rush_attempts_total integer NOT NULL,
    rush_attempts_per_game double CHECK ((rush_attempts_per_game IS NULL) = (games_played = 0)),
    rush_attempts_total_rank integer NOT NULL CHECK (rush_attempts_total_rank >= 1),
    rush_attempts_per_game_rank integer CHECK ((rush_attempts_per_game_rank IS NULL) = (games_played = 0) AND rush_attempts_per_game_rank >= 1),
    pass_touchdowns_total integer NOT NULL,
    pass_touchdowns_per_game double CHECK ((pass_touchdowns_per_game IS NULL) = (games_played = 0)),
    pass_touchdowns_total_rank integer NOT NULL CHECK (pass_touchdowns_total_rank >= 1),
    pass_touchdowns_per_game_rank integer CHECK ((pass_touchdowns_per_game_rank IS NULL) = (games_played = 0) AND pass_touchdowns_per_game_rank >= 1),
    rush_touchdowns_total integer NOT NULL,
    rush_touchdowns_per_game double CHECK ((rush_touchdowns_per_game IS NULL) = (games_played = 0)),
    rush_touchdowns_total_rank integer NOT NULL CHECK (rush_touchdowns_total_rank >= 1),
    rush_touchdowns_per_game_rank integer CHECK ((rush_touchdowns_per_game_rank IS NULL) = (games_played = 0) AND rush_touchdowns_per_game_rank >= 1),
    first_downs_total integer NOT NULL,
    first_downs_per_game double CHECK ((first_downs_per_game IS NULL) = (games_played = 0)),
    first_downs_total_rank integer NOT NULL CHECK (first_downs_total_rank >= 1),
    first_downs_per_game_rank integer CHECK ((first_downs_per_game_rank IS NULL) = (games_played = 0) AND first_downs_per_game_rank >= 1),
    third_down_conversions_total integer NOT NULL,
    third_down_conversions_per_game double CHECK ((third_down_conversions_per_game IS NULL) = (games_played = 0)),
    third_down_conversions_total_rank integer NOT NULL CHECK (third_down_conversions_total_rank >= 1),
    third_down_conversions_per_game_rank integer CHECK ((third_down_conversions_per_game_rank IS NULL) = (games_played = 0) AND third_down_conversions_per_game_rank >= 1),
    interceptions_thrown_total integer NOT NULL,
    interceptions_thrown_per_game double CHECK ((interceptions_thrown_per_game IS NULL) = (games_played = 0)),
    interceptions_thrown_total_rank integer NOT NULL CHECK (interceptions_thrown_total_rank >= 1),
    interceptions_thrown_per_game_rank integer CHECK ((interceptions_thrown_per_game_rank IS NULL) = (games_played = 0) AND interceptions_thrown_per_game_rank >= 1),
    fumbles_lost_total integer NOT NULL,
    fumbles_lost_per_game double CHECK ((fumbles_lost_per_game IS NULL) = (games_played = 0)),
    fumbles_lost_total_rank integer NOT NULL CHECK (fumbles_lost_total_rank >= 1),
    fumbles_lost_per_game_rank integer CHECK ((fumbles_lost_per_game_rank IS NULL) = (games_played = 0) AND fumbles_lost_per_game_rank >= 1),
    sacks_total integer NOT NULL,
    sacks_per_game double CHECK ((sacks_per_game IS NULL) = (games_played = 0)),
    sacks_total_rank integer NOT NULL CHECK (sacks_total_rank >= 1),
    sacks_per_game_rank integer CHECK ((sacks_per_game_rank IS NULL) = (games_played = 0) AND sacks_per_game_rank >= 1),
    penalties_total integer NOT NULL,
    penalties_per_game double CHECK ((penalties_per_game IS NULL) = (games_played = 0)),
    penalties_total_rank integer NOT NULL CHECK (penalties_total_rank >= 1),
    penalties_per_game_rank integer CHECK ((penalties_per_game_rank IS NULL) = (games_played = 0) AND penalties_per_game_rank >= 1),
    penalty_yards_total integer NOT NULL,
    penalty_yards_per_game double CHECK ((penalty_yards_per_game IS NULL) = (games_played = 0)),
    penalty_yards_total_rank integer NOT NULL CHECK (penalty_yards_total_rank >= 1),
    penalty_yards_per_game_rank integer CHECK ((penalty_yards_per_game_rank IS NULL) = (games_played = 0) AND penalty_yards_per_game_rank >= 1),
    time_of_possession_total integer NOT NULL,
    time_of_possession_per_game double CHECK ((time_of_possession_per_game IS NULL) = (games_played = 0)),
    time_of_possession_total_rank integer NOT NULL CHECK (time_of_possession_total_rank >= 1),
    time_of_possession_per_game_rank integer CHECK ((time_of_possession_per_game_rank IS NULL) = (games_played = 0) AND time_of_possession_per_game_rank >= 1),
    return_yards_total integer NOT NULL,
    return_yards_per_game double CHECK ((return_yards_per_game IS NULL) = (games_played = 0)),
    return_yards_total_rank integer NOT NULL CHECK (return_yards_total_rank >= 1),
    return_yards_per_game_rank integer CHECK ((return_yards_per_game_rank IS NULL) = (games_played = 0) AND return_yards_per_game_rank >= 1),
    defense_touchdowns_total integer NOT NULL,
    defense_touchdowns_per_game double CHECK ((defense_touchdowns_per_game IS NULL) = (games_played = 0)),
    defense_touchdowns_total_rank integer NOT NULL CHECK (defense_touchdowns_total_rank >= 1),
    defense_touchdowns_per_game_rank integer CHECK ((defense_touchdowns_per_game_rank IS NULL) = (games_played = 0) AND defense_touchdowns_per_game_rank >= 1),
    two_point_conversions_made_total integer NOT NULL,
    two_point_conversions_made_per_game double CHECK ((two_point_conversions_made_per_game IS NULL) = (games_played = 0)),
    two_point_conversions_made_total_rank integer NOT NULL CHECK (two_point_conversions_made_total_rank >= 1),
    two_point_conversions_made_per_game_rank integer CHECK ((two_point_conversions_made_per_game_rank IS NULL) = (games_played = 0) AND two_point_conversions_made_per_game_rank >= 1),
    field_goals_attempted_total integer NOT NULL,
    field_goals_attempted_per_game double CHECK ((field_goals_attempted_per_game IS NULL) = (games_played = 0)),
    field_goals_attempted_total_rank integer NOT NULL CHECK (field_goals_attempted_total_rank >= 1),
    field_goals_attempted_per_game_rank integer CHECK ((field_goals_attempted_per_game_rank IS NULL) = (games_played = 0) AND field_goals_attempted_per_game_rank >= 1),
    field_goals_made_total integer NOT NULL,
    field_goals_made_per_game double CHECK ((field_goals_made_per_game IS NULL) = (games_played = 0)),
    field_goals_made_total_rank integer NOT NULL CHECK (field_goals_made_total_rank >= 1),
    field_goals_made_per_game_rank integer CHECK ((field_goals_made_per_game_rank IS NULL) = (games_played = 0) AND field_goals_made_per_game_rank >= 1),
    PRIMARY KEY (league_id, season_id, week, team_id),
    FOREIGN KEY (league_id, season_id) REFERENCES dim_leagues (league_id, season_id)
);
-- END rank-metric-tables
