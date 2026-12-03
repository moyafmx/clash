# Retain only reachable unassigned Team statistics

Status: resolved

## Problem Statement

Team Game Stats currently exposes 69 unassigned metric properties. Under the current validated Event grammar and calculation rules, only three can receive credit: unassigned penalties, unassigned penalty yards, and unassigned safeties. The other 66 properties add columns, interfaces, formulas, JSON fields, and test expectations without representing reachable statistics. Consumers must navigate unnecessary data and documentation.

## Solution

Remove the 66 unreachable unassigned properties from every current representation. Keep exactly `unassigned_penalties`, `unassigned_penalty_yards`, and `unassigned_safeties` in `fact_team_game_stats`, with corresponding TypeScript properties `unassignedPenalties`, `unassignedPenaltyYards`, and `unassignedSafeties`.

Retain the existing Player and full Team statistics and their calculation rules. Keep the three unassigned metrics in the existing Team table and result object. Propagate the narrower contract through Markdown documentation, TypeScript, SQL, JSON, generated artifacts, storage validation, and tests.

## User Stories

1. As a statistics consumer, I want Team Game Stats to expose only reachable unassigned properties, so that every stored field has a supported meaning.
2. As a statistics consumer, I want unnamed accepted fouls counted in unassigned penalties, so that Team penalties remain complete.
3. As a statistics consumer, I want the enforced yards of unnamed accepted fouls retained, so that Team penalty yards remain complete.
4. As a statistics consumer, I want a zero-yard unnamed accepted foul to count as a penalty, so that zero enforcement does not erase the foul.
5. As a statistics consumer, I want safeties without a named responsible final tackler retained as unassigned Team credit, so that scoring outcomes remain accounted for.
6. As a statistics consumer, I want named fouls and named-defender safeties credited to their Players, so that assigned credit is not counted again as unassigned.
7. As a statistics consumer, I want the full Team totals preserved, so that removing unused fields does not change football results.
8. As a statistics consumer, I want Player Game Stats preserved, so that this Team representation change does not change Player production or participation.
9. As a database consumer, I want exactly three unassigned columns in the existing Team statistics table, so that I can inspect the data without 66 unused columns.
10. As a database consumer, I want the existing Team identity and relationships preserved, so that summaries still identify one Team in one completed Game.
11. As a TypeScript consumer, I want interfaces and calculated results to contain only the retained unassigned properties, so that the public contract matches storage.
12. As a TypeScript consumer, I want parsers and row mappings to work without removed properties, so that valid records do not depend on obsolete fields.
13. As a JSON consumer, I want serialized Team records and examples to omit the removed properties, so that the published representation matches TypeScript and SQL.
14. As a SQL consumer, I want executable calculations to return the revised Team shape, so that calculation output can be stored and parsed directly.
15. As a maintainer, I want the authoritative metric catalog and generator to model unassigned support explicitly, so that regeneration cannot restore the removed properties.
16. As a maintainer, I want current metric formulas and the property inventory to describe the narrower contract, so that documentation does not promise unreachable values.
17. As a maintainer, I want recovery documentation to reflect mandatory named recoverers, so that the reference agrees with validation.
18. As a maintainer, I want retained additive metrics to reconcile assigned plus unassigned credit, so that no contribution is discarded or duplicated.
19. As a maintainer, I want unchanged longest values verified after nullable unassigned longest fields are removed, so that unused roster rows cannot erase negative maxima.
20. As a maintainer, I want TypeScript and independent SQL calculations compared through completed-Game results and real storage, so that the reduced contract remains consistent across implementations.
21. As a maintainer, I want reproducible generated artifacts and a passing project test suite, so that the change is complete across every layer.
22. As a reviewer, I want this change limited to unassigned-property pruning, so that separate SQL-view and architectural proposals are not bundled into it.

## Implementation Decisions

- This is a representation reduction under existing Event rules. Remove exactly 66 of the current 69 stored unassigned properties; retain only the three named in the solution. The removal inventory in Further Notes fixes the scope independently of future catalog additions.
- Keep the retained properties in `fact_team_game_stats` and Team Game Stats. They are nonnegative, nonnull integer values, defaulting to zero when no corresponding unassigned credit exists. Add no table, entity, relationship, nested public object, or replacement property.
- Preserve Team identity, opponent and Week metadata, row coverage, full Team totals, Player metric properties, Player rows, provisional games played, and nullable snaps.
- Preserve the reconciliation rule for penalties, penalty yards, and safeties: full Team total equals summed Player totals plus its retained unassigned value. For other shared additive metrics, valid current records supply assigned credit only, and full Team totals equal summed Player totals. Derived Team metrics continue to use their existing full-total formulas.
- Preserve the final-named-tackler safety rule, accepted-foul attribution rules, and unnamed Team-foul treatment. An assistant receives no additional safety; playerless bookkeeping tackles create no tackle credit; an unnamed fumble forcer creates no inferred forced-fumble credit.
- Remove all nine nullable unassigned longest properties. Preserve the existing Player and Team longest calculations, including zero-yard qualifying actions, negative maxima, and ignoring Players with no qualifying action. No reachable unassigned longest candidate exists under the current Event grammar.
- Make the authoritative metric catalog express which metrics support stored unassigned credit. Update the structural generator and regenerate its TypeScript, SQL, JSON-example, and documentation outputs. Shared Player/Team status must no longer automatically imply an unassigned counterpart.
- Update Team interfaces, runtime parsers, empty/default structures where present, calculated results, row mappings, storage auditing, and callers to the reduced shape. Removed properties must no longer be required, read, mapped, or emitted. This does not introduce a new global policy of rejecting unknown input keys.
- Update the SQL table definition, generated projections, and calculation dependencies as necessary to produce the reduced Team contract. Preserve independently executable SQL calculations and their existing metric semantics. Remove obsolete unassigned projections rather than retaining aliases or placeholder columns.
- Remove the 66 properties from JSON serialization, complete examples, fixtures, and expected results. Keep SQL/JSON snake-case names aligned with TypeScript camel-case names.
- Update current Markdown documentation, including the logical model, Metric Reference, generated property inventory, and operative feature descriptions. Replace blanket claims that every shared metric has an explicit unassigned property with the three-property contract. Correct the statement that a playerless fumble recovery can receive credit: current validation requires a named recoverer.
- Respect domain-document responsibilities: meanings belong in the glossary, identity and relationships in the conceptual model, structures in the logical model, and formulas in the Metric Reference. Propagate changed meaning upward only where affected; bump edited versioned documents and their revision histories. Preserve frozen historical documents and the historical record of earlier decisions; identify superseded requirements where needed.
- Rebuild and validate the local database after schema changes using the existing project workflow. Distinguish seed-only rebuilding from insertion of generated completed-Game examples in delivery evidence.
- Keep source control, commit approval, and local ticket-resolution requirements in force. The user subsequently authorized implementation with the implement skill. Commit creation remains subject to approval of the proposed message under the user’s Git policy.

## Testing Decisions

- Reuse the previously approved highest-level seam: the public completed-Game statistics result contract, exercised with the existing shared fixture builders that validate Plays, Events, Game States, and Clock continuity. No new public test seam is needed.
- Test observable values and representation shape rather than internal helper decomposition. Use the existing completed-Game, penalty, defensive, longest, and mixed-integration tests as prior art.
- Verify that Team results, TypeScript row mappings, SQL query output, JSON round trips, and the SQL table schema expose exactly the three retained unassigned names and none of the 66 removed names. Verify that parsers accept the new records without requiring removed fields.
- Verify independently expected retained credit for unnamed offensive and defensive accepted fouls, zero-yard accepted fouls, named fouls, declined and offsetting outcomes, an unnamed special-teams safety, and a safety credited to a named final tackler. Confirm assigned-plus-unassigned reconciliation for all three retained metrics.
- Preserve expectations for full Team and Player totals, exactly two Team rows, full roster coverage, deterministic recomputation, participation placeholders, passing/receiving reconciliation, and isolation between Games.
- Preserve qualifying longest maxima, including negative-only and zero-yard action cases. Removing unassigned longest storage must not change a Player or Team longest value.
- Exercise independent SQL and TypeScript calculations over the same validated completed records in real in-memory DuckDB. Compare expected results, serialize and parse JSON, materialize revised summaries, and run the stored-database audit through the existing round-trip workflow.
- Keep guards against unsupported interpretations: playerless bookkeeping endings add no tackles; absent fumble forcers add no forced fumbles; recovery credit requires a named recoverer. Establish these through existing validation and public behavior rather than bypassing validation to manufacture unassigned values.
- Run the complete project checks, including source, generated-artifact reproducibility, lint, type, documentation, and the full test suite. Rebuild and validate the persistent database after the schema change. Report the verification environment accurately.

## Out of Scope

- Removing persistent SQL views, converting them into standalone calculation queries, or creating individual metric SQL examples. The selected SQL options remain a separate request.
- Creating a separate unassigned statistics table or changing the existing statistics entity relationships.
- Changing Player metrics, full Team metric definitions, Event grammar, participant requirements, attribution rules, or football conventions.
- Adding unassigned targets or receiving properties, or adding other speculative unassigned metrics.
- Implementing Players on Field, accurate snaps or participation, historical rosters, simulation generation, or new Rulebook behavior.
- A new migration framework, unrelated refactoring, or changes to frozen historical briefs.

## Further Notes

The user explicitly withdrew the proposed separate-table decision and chose to retain the three reachable unassigned properties in the existing Team table. This supersedes the earlier requirement to store an unassigned counterpart for every shared metric.

The audit combined attribution/validation review with 162 constructed, validated completed-Game fixtures, covering 209 Plays and 987 Events. TypeScript and independent SQL agreed on 324 Team rows. Five fixtures had nonzero stored unassigned credit: three unnamed accepted fouls and two unnamed-defender safeties. These are targeted test fixtures, not a representative simulation sample; observed percentages do not predict gameplay frequency. The implementation must retain the reachability reasoning and regression evidence without depending on temporary audit files.

One additional fixture had an incompletion with no named target, producing an internal unnamed target contribution. Targets are Player-only and have no Team or unassigned storage; this does not expand the three-column contract.

### Removal inventory

The following 66 SQL/JSON properties are removed, together with their corresponding camel-case TypeScript properties. Existing full metric properties remain.

| SQL / JSON property | TypeScript property |
| --- | --- |
| `unassigned_pass_attempts` | `unassignedPassAttempts` |
| `unassigned_pass_completions` | `unassignedPassCompletions` |
| `unassigned_pass_yards` | `unassignedPassYards` |
| `unassigned_pass_touchdowns` | `unassignedPassTouchdowns` |
| `unassigned_interceptions_thrown` | `unassignedInterceptionsThrown` |
| `unassigned_pass_long` | `unassignedPassLong` |
| `unassigned_sacked` | `unassignedSacked` |
| `unassigned_sacked_yards` | `unassignedSackedYards` |
| `unassigned_rush_attempts` | `unassignedRushAttempts` |
| `unassigned_rush_yards` | `unassignedRushYards` |
| `unassigned_rush_touchdowns` | `unassignedRushTouchdowns` |
| `unassigned_rush_long` | `unassignedRushLong` |
| `unassigned_fumbles` | `unassignedFumbles` |
| `unassigned_fumbles_lost` | `unassignedFumblesLost` |
| `unassigned_kick_returns` | `unassignedKickReturns` |
| `unassigned_kick_return_yards` | `unassignedKickReturnYards` |
| `unassigned_kick_return_touchdowns` | `unassignedKickReturnTouchdowns` |
| `unassigned_kick_return_long` | `unassignedKickReturnLong` |
| `unassigned_punt_returns` | `unassignedPuntReturns` |
| `unassigned_punt_return_yards` | `unassignedPuntReturnYards` |
| `unassigned_punt_return_touchdowns` | `unassignedPuntReturnTouchdowns` |
| `unassigned_punt_return_long` | `unassignedPuntReturnLong` |
| `unassigned_interception_return_yards` | `unassignedInterceptionReturnYards` |
| `unassigned_interception_return_touchdowns` | `unassignedInterceptionReturnTouchdowns` |
| `unassigned_interception_return_long` | `unassignedInterceptionReturnLong` |
| `unassigned_fumble_returns` | `unassignedFumbleReturns` |
| `unassigned_fumble_return_yards` | `unassignedFumbleReturnYards` |
| `unassigned_fumble_return_touchdowns` | `unassignedFumbleReturnTouchdowns` |
| `unassigned_fumble_return_long` | `unassignedFumbleReturnLong` |
| `unassigned_field_goal_returns` | `unassignedFieldGoalReturns` |
| `unassigned_field_goal_return_yards` | `unassignedFieldGoalReturnYards` |
| `unassigned_field_goal_return_touchdowns` | `unassignedFieldGoalReturnTouchdowns` |
| `unassigned_field_goal_return_long` | `unassignedFieldGoalReturnLong` |
| `unassigned_fg_attempts_0_19` | `unassignedFgAttempts0To19` |
| `unassigned_fg_made_0_19` | `unassignedFgMade0To19` |
| `unassigned_fg_attempts_20_29` | `unassignedFgAttempts20To29` |
| `unassigned_fg_made_20_29` | `unassignedFgMade20To29` |
| `unassigned_fg_attempts_30_39` | `unassignedFgAttempts30To39` |
| `unassigned_fg_made_30_39` | `unassignedFgMade30To39` |
| `unassigned_fg_attempts_40_49` | `unassignedFgAttempts40To49` |
| `unassigned_fg_made_40_49` | `unassignedFgMade40To49` |
| `unassigned_fg_attempts_50_plus` | `unassignedFgAttempts50Plus` |
| `unassigned_fg_made_50_plus` | `unassignedFgMade50Plus` |
| `unassigned_fg_blocked` | `unassignedFgBlocked` |
| `unassigned_fg_long` | `unassignedFgLong` |
| `unassigned_xp_attempts` | `unassignedXpAttempts` |
| `unassigned_xp_made` | `unassignedXpMade` |
| `unassigned_kickoffs` | `unassignedKickoffs` |
| `unassigned_kickoff_yards` | `unassignedKickoffYards` |
| `unassigned_kickoff_touchbacks` | `unassignedKickoffTouchbacks` |
| `unassigned_onside_kicks` | `unassignedOnsideKicks` |
| `unassigned_onside_kicks_recovered` | `unassignedOnsideKicksRecovered` |
| `unassigned_punts` | `unassignedPunts` |
| `unassigned_punt_yards` | `unassignedPuntYards` |
| `unassigned_punt_long` | `unassignedPuntLong` |
| `unassigned_punts_inside_20` | `unassignedPuntsInside20` |
| `unassigned_punt_touchbacks` | `unassignedPuntTouchbacks` |
| `unassigned_punts_blocked` | `unassignedPuntsBlocked` |
| `unassigned_fair_catches` | `unassignedFairCatches` |
| `unassigned_tackles_solo` | `unassignedTacklesSolo` |
| `unassigned_tackles_assisted` | `unassignedTacklesAssisted` |
| `unassigned_tackles_for_loss` | `unassignedTacklesForLoss` |
| `unassigned_sacks` | `unassignedSacks` |
| `unassigned_interceptions` | `unassignedInterceptions` |
| `unassigned_forced_fumbles` | `unassignedForcedFumbles` |
| `unassigned_fumble_recoveries` | `unassignedFumbleRecoveries` |

Of these, 57 currently always contain zero and 9 nullable longest properties always contain null. Keep exactly the three retained properties stated above; removing an unreachable unassigned property never removes its full Team total.

## Comments

- 2026-12-03: Implementation complete. Removed all 66 unreachable unassigned properties from the generated Team interfaces and parsers, row mappings, SQL schema and projection, JSON examples, current Markdown documentation, and tests. Retained only unassigned penalties, penalty yards, and safeties in the existing Team result and table; no new table or entity was added. The separate SQL-view request remains out of scope.
- Verification: the new completed-Game contract test first failed against the old shape, then passed against the reduced shape. Targeted tests passed. `npm run check` passed all 206 tests, including source, generated-artifact reproducibility, lint, TypeScript, and documentation checks. Full-run evidence is in `tmp/test-results/2026-12-02_211435_coverage.txt` and its JUnit XML companion.
- Additional regression evidence: a temporary replay compared 162 validated completed-Game fixtures with the pre-change calculator at commit `dd5c279`. Every Player result and every retained Team property matched, and independent SQL matched all 324 revised Team rows. The permanent public tests preserve the shape and representative behavior without depending on temporary audit files.
- Database verification: rebuilt the persistent database from seeds (32 Teams, 1,664 Players, 272 Games) and passed `db:validate`. A direct schema query confirmed exactly `unassigned_penalties`, `unassigned_penalty_yards`, and `unassigned_safeties`. Generated statistics were inserted and audited in in-memory DuckDB tests; the persistent rebuild is seed-only.
- Code review: independent Standards and Spec reviews returned zero findings. The completed spec and its resolution are prepared for the same approved implementation commit. The original implementation and historical alignment records remain preserved.
