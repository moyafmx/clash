# Game statistics alignment history

Chronological interview decisions. Later answers supersede earlier answers; the current requirements are in [spec.md](spec.md).

## Alignment record

- 2026-12-02: Treat the original formulas as proposals. Prefer familiar football statistics and correct inaccuracies.
- 2026-12-02: Retain provisional `games_played`, using any nonzero counted statistic. This is a statistical-contribution proxy and can miss participation without a stat.
- 2026-12-02: Conversion action contributes exclusively to kicking and team two-point columns. Accepted penalties during conversions also count.

- 2026-12-02: Existing Event simplifications are intentional. NFL conventions are guidance, not a compliance target. Discuss each discrepancy separately before changing supporting records or Event semantics.
- 2026-12-02: Add separate own and opponent fumble-recovery yardage and touchdown columns. Exact attribution remains open.
- 2026-12-02: Implement and verify a deterministic calculator alongside the entities and storage formats. This is the first spec to include computation.


- 2026-12-02: Create a stat line for the full Team Roster, including unavailable and nonparticipating Players. Defer Players on Field to later work.

- 2026-12-02: Use current Team Rosters and assume they remain unchanged throughout a Season. Historical roster records are out of scope.

- 2026-12-02: Attribute `fumbleRecovered` movement exclusively to own-recovery yards and `fumbleReturn` movement exclusively to opponent-recovery yards. Preserve signs and exclude conversions. Do not apply situational NFL yardage exceptions. Own-recovery movement continuing rushing or passing before any possession change also contributes to Team `total_yards`. Recovery movement during returns and blocked kicks does not.

- 2026-12-02: Team `total_yards` includes own-recovery movement continuing the Team's rushing or passing action before any possession change. Exclude recovery movement during kick returns, interception returns, and blocked kicks, and all opponent-recovery yards.

- 2026-12-02: Use passing, rushing, receiving, and returns as the four movement-statistic families. Fold recovery and miscellaneous movement into these families. Reopen Q5, Q9, and the dependent Q10 formula. Q11 remains unanswered. Prior recovery-column proposals are not final requirements.

- 2026-12-02: Q12 supersedes Q9's separate recovery-yardage classification. Own-Team recovery movement before any opponent possession continues the original rushing or passing/receiving family, for both self- and teammate recoveries. Credit movement to its carrier without an extra attempt or reception. For passing action, credit the same movement to the original passer. Q10's offensive-total intent is retained through these family totals, without adding recovery movement twice.

- 2026-12-02: Own-Team recovery movement during kickoff, punt, or interception returns retains that return category until opponent possession. Credit the carrier's movement without an additional return attempt, including self-recoveries.

- 2026-12-02: Add `fumble_return_yards`, `fumble_return_touchdowns`, and `fumble_return_long` within the returns family. Opponent recovery movement begins that category, and subsequent own-Team recovery movement retains it. Exclude these yards from offensive `total_yards`.

- 2026-12-02: Q15 replaces the unanswered Q11 proposal. After own-Team recovery, touchdowns retain the original rushing, receiving, or return family and belong to the scorer. Receiving-family touchdowns also credit the original passer. No extra attempt, reception, or return is awarded. The rule applies equally to self- and teammate recoveries.

- 2026-12-02: Each longest statistic is defined across the completed Game. Candidate distances combine the Player's signed movement within one continuing action, including own-Team recoveries. Passing candidates include the full credited passing distance. Use 0 only when no qualifying action exists.

- 2026-12-02: Q17 classifies blocked-kick recovery movement by the kicking Team as rushing, without a rushing attempt. Opponent movement is punt returns for blocked punts and field goal returns for blocked field goals. Touchdowns and longest follow the family, including subsequent own-Team recoveries.

- 2026-12-02: Q18 supersedes Q10's blocked-kick exclusion. Kicking-Team advances after blocked kicks count in both rushing yards and Team `total_yards`. Keep `total_yards = net_pass_yards + rush_yards`, with Team rushing equal to summed Player rushing. Opponent return yards remain excluded.

- 2026-12-02: Q19 includes elapsed running Clock between Plays in `time_of_possession`, in addition to Play Duration. A 5-second Play followed by 30 seconds of running Clock contributes 35 seconds. Count each elapsed interval once and exclude stopped-Clock time.

- 2026-12-02: Q20 attributes the entire elapsed turnover action to its starting Team, including opponent returns and any separate continuation Plays. The opponent begins accruing possession time after that complete action ends.

- 2026-12-02: Q21 always attributes Kickoff and Onside Kick action time to the receiving Team, including continuation Plays, regardless of recoveries or possession. Prefer simple calculation rules over NFL situational exceptions.

- 2026-12-02: Q22 counts every rushing or passing touchdown as a first down in its originating family, regardless of distance to the line to gain. Include continuing own-Team recoveries. Return touchdowns add no first down.

- 2026-12-02: Q23 credits a rushing or passing first down when the action reaches the line to gain as the Period ends without losing possession. A subsequent Play is not required.

- 2026-12-02: Q24 follows the NFL down-efficiency convention. Attempts require credited rushing attempts, passing attempts, or sacks. Conversions require rushing or passing first downs, including qualifying touchdowns. Penalty-only first downs are excluded. Preserve action-earned conversions when subsequent enforcement retains the action. Align any NFL exception that cannot be established from simplified records separately.

- 2026-12-02: Q25 permits both an action-earned rushing or passing first down and an independently awarded first down from subsequent defensive penalty enforcement. Count each in its own category when the records establish both.

- 2026-12-02: Q26 attributes tackles for loss to the action causing the loss. Credit a named sacker directly even when the sack leads to a fumble without a tackle Event. For negative rushing action, credit its terminating tackle's named and assisting defenders. Later recovery or return tackles do not inherit the loss.

- 2026-12-02: Q27 calculates Team safeties from Recorded safety outcomes benefiting the Team, including outcomes without a named responsible defender. Player safeties remain limited to named responsible defenders. Team safeties may exceed summed Player safeties.

- 2026-12-02: Q28 retains the first matching flag in Event order when accepted-foul attribution is ambiguous between named Players. Credit that Player with the penalty and enforcement yards, keeping named-foul Team and Player totals reconciled. Q29 confirms unnamed accepted Team fouls as the sole reconciliation exception.

- 2026-12-02: Q29 keeps unnamed accepted fouls Team-only. They are the sole exception to Team penalties and penalty yards matching summed Player totals. Ambiguous named fouls remain attributed through the first-match rule.

- 2026-12-02: Q30 adds `fumble_returns` and `field_goal_returns`, and counts opponent blocked-punt return actions in `punt_returns`. Credit one return to the Player starting a recorded return action, including zero-yard returns. Recoveries without return action and subsequent own-Team recovery movement add no return count.

- 2026-12-02: Q31 excludes Players with no qualifying action from Team longest calculations. Preserve a negative maximum when all qualifying actions lose yards, and use 0 only when no qualifying action exists.

- 2026-12-02: Q32 credits the named sacker with a solo tackle when the sack leads directly to a fumble without a tackle Event. Avoid double counting a tackle already crediting the same sack. A later recovery tackle remains separate.

- 2026-12-02: Q33 establishes the general additive rule `Team total = Player totals + unassigned Team credit`. It replaces exception-based treatment of unnamed statistics, penalties, and safeties. Count all qualifying Recorded Team action even without a named Player. Longest includes unassigned qualifying actions using maximum rather than addition. Q34 requires explicit unassigned columns and properties in TeamGameStats.

- 2026-12-02: Q34 stores unassigned credit explicitly as separate TeamGameStats columns and properties across the logical model, TypeScript, SQL, and JSON. For shared additive statistic `x`, use `unassigned_x` where unassigned credit is supported. Keep `x` as the full Team total. Longest representation remains to be settled.

- 2026-12-02: Q35 adds applicable `unassigned_*_long` columns and properties. Null means no unassigned qualifying action. Otherwise preserve the maximum credited distance, including zero and negatives. Full Team longest includes assigned and unassigned qualifying actions.

- 2026-12-02: Q36 classifies own-Team recovery movement after a sack as rushing, without a rushing attempt, and any continuing touchdown as rushing. Retain the sack and sack yards. Opponent recovery instead begins a fumble return.

- 2026-12-02: Q37 includes unblocked missed field goal returns alongside blocked field goal returns. Recorded `fieldGoalReturn` actions share return count, yardage, touchdown, longest, and own-Team recovery rules regardless of blocking.

- 2026-12-02: Q38 uses actual recorded successful field-goal distance from Play `yardGain`. Estimate missed and blocked attempt distance as Initial Game State `yards_to_goal + 17`. Apply the resulting distance consistently to attempt bands, made bands, and longest made field goal.

- 2026-12-02: Q39 treats direct dropback fumbles without a sack Event as rushing: credit the quarterback with one attempt and the fumble's signed movement. Own-Team recovery continues rushing without another attempt. Do not invent a sack.

- 2026-12-02: Q40 combines punt and kickoff fair catches in `fair_catches`. A fair catch adds no return attempt.

- 2026-12-02: Q41 measures `punts_inside_20` from the receiving Team's final awarded position after the complete action, including returns, recoveries, and penalty enforcement. Require receiving-Team possession inside its own 20; exclude touchbacks, blocked punts, and kicking-Team possession.

## Earlier work list

- Verify recorded return-action boundaries for the agreed return counts, including blocked kicks and zero-yard returns.
- Roster timing is settled: use current Team membership and assume Team Rosters remain unchanged throughout a Season. Historical roster records are out of scope.
- Verify time-of-possession interval grouping across continuation Plays without double counting under the settled attribution rules.
- Audit first downs, down efficiency, punt placement, touchdown attribution, defensive credit, and penalty attribution against the reference guide and available records.
- Propagate settled changes to affected domain documents after alignment.


- 2026-12-02: Q42 excludes a third- or fourth-down attempt and conversion whenever accepted offensive enforcement causes the same Team to replay the same down, regardless of enforcement spot. Preserve credited Player yards.

- 2026-12-02: User confirms required deliverables include a separate Metric Reference with formulas for every Player and Team metric and documented exceptions; data structures in TypeScript, SQL, and JSON; calculation implementations in TypeScript and SQL queries; a passing test suite; and all deliverables under source control.
