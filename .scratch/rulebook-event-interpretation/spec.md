# Shared Event interpretation for adjudication and record validation

Status: resolved

## Problem

The Rulebook and record validation both read the same football Events, but each currently interprets parts of their sequence. For example, both identify the ball carrier, movement and ending in a Rush. Two interpretations can disagree about a valid sequence, who gained possession, or which Play owns an Event. Interceptions, fumbles, and penalties will make those differences harder to detect.

## Decision

Use one shared module to interpret the ordered Events of a completed action. The Rulebook uses its findings to construct records and adjudicate the next Game State. Record validation uses the same findings to check existing records. The [regulation Rulebook spec](../rulebook/spec.md) still defines the approved behavior, the [Play Type catalogue](../../docs/design/PLAY-TYPES.md) defines the supported sequences, and the [record boundary decision](../../docs/adr/0004-penalty-and-turnover-record-boundaries.md) governs Play splits.

Keep the public Rulebook and record validation interfaces usable by their existing callers. Move the interpretation that they share into one module and remove the duplicate interpretation in the same change. Extend that module in each remaining Rulebook ticket as it delivers its branches.

## Responsibilities

| Owner | Responsibility |
| --- | --- |
| Event interpretation | Recognize the historical action sequence and its roles. Identify which results are effective, signed movement segments and their Teams, the terminal outcome, and effective possession and scoring facts. Determine the recorded Play classifications, Event groups, and summary facts each group can support. Describe which situational facts are needed when the sequence alone cannot establish a value. |
| Rulebook | Supply the starting action context and the completed Events. Use interpreted facts with the pre-Play Game State to determine legal field awards, Down, points, Clock, next Game State, and allowed next setups. Assign Play IDs and Event record order. Handle the pregame toss, regulation transitions, and generated boundary Events. |
| Record validation | Provide the recorded action context and check the persisted Play classification, grouping, participants, and summary against the interpretation. Validate roster membership, record identity, Clock continuity, and existing cross-record constraints. Retain the current requirement for recorded context where Events alone cannot establish an award. |

The interpreter is deterministic and carries no state between calls. It reads parsed Event facts in action order. It works before Play IDs exist, and it does not require a fabricated Play summary, a fabricated roster, a database connection, or the expected post-Play Game State. Callers may supply action context that Events alone cannot establish, such as whether the action is a Try. Existing roster and storage checks stay at their own seams.

The result must preserve enough evidence for both callers. Use named, typed variants for outcomes rather than asking callers to infer the outcome again from Event names or optional combinations. Return the classification and effective result for each action group along with its references to the original Events. Include signed movement or the facts needed to compute an award-dependent Yard Gain. An awarded spot and an action's recorded movement can differ. Do not treat Play Yard Gain as a universal sum of Event Yards.

### Same interpretation, two uses

| Ordered action | Shared interpretation | Rulebook use | Record validation use |
| --- | --- | --- | --- |
| Snap → handoff → run +8 → tackle inbounds | Rush, runner and handing-off QB, eight yards of movement, inbounds ending | Use the initial line to gain to determine the next Down and spot | Check the stored Rush summary and its eight-yard gain |
| Kickoff → first touch in the landing zone → touchback | Kickoff, receiving Team, landing-zone touchback | From an ordinary Kickoff origin, award the receiving Team its own 20 | Check the Kickoff summary and supported Event sequence under the existing stored-record rules |
| Pass intercepted → change of possession → return → lost fumble and recovery | The first effective turnover classifies the original Play as Interception. The later loss starts a continuation Fumble. Both possession changes are visible. | Allocate two Play IDs and return one state after the entire action | Check the boundary between the two persisted Plays and each Event's association and summary |
| Original action with a cancelled interception followed by accepted enforcement | Keep the interception in the historical sequence. Exclude its cancelled results from effective possession and scoring. Interpret the applicable enforcement group. | Apply the accepted disposition without awarding possession for the cancelled interception | Check the Penalty classification and the historical Event sequence |

### Recording compatibility

- Preserve the distinction between a historical Kickoff missing first-touch information and a recorded first touch whose detail is null. Historical record validation continues to accept an omitted Event. New Rulebook touchback adjudication still requires the Event. Missing information does not establish an award.
- The stored adapter uses existing Play relationships, including adjacent continuation and enforcement rows, to present the action and check its attachment. The new-action path has the full ordered action before Play IDs are allocated. Both use the same rules for identifying semantic groups and endings. Stored IDs can verify a grouping but cannot override the football interpretation.
- Cancelled Events remain in their historical positions and participate in historical sequence validation. Apply effective possession, scoring, and movement using their recorded status and the supported enforcement rules. Preserve the existing split boundaries and handling of copied Initial Game States.
- Generated lifecycle Events are bookkeeping. The shared interpretation must accept supported placements without treating those Events as a football movement, possession change, score, or terminal action. The Rulebook owns when to emit them. The record validator owns Event identity and the final Play End marker.
- Keep current Event and Play storage shapes, historical JSON, Game State sequencing, and Stats formulas. The shared module does not broaden record validation into a complete audit of adjudicated state.

## Delivery

Start with the branches implemented in Rulebook Tickets 01 and 02. Migrate Kickoff touchbacks and Rush and Pass branches without fumbles or turnovers from both callers. Keep the remaining branches covered by existing record validation until their own tickets migrate them. For each such migration, move the branch from its old validation path and add Rulebook adjudication in the same slice. A branch has one active grammar at every stage. Do not leave a second implementation as a fallback for a migrated branch.

The [foundation ticket](issues/01-share-kickoff-and-scrimmage-interpretation.md) gates Rulebook Tickets 03 and 04. Those gates flow through the remaining ticket dependencies. Ownership and acceptance criteria in each remaining ticket identify which shared interpretation it extends or verifies.

## Verification

- Exercise both public seams. For each migrated branch, adjudicate unassigned Events through the Rulebook and validate corresponding stored records through the existing record validation path. Assert the actual expected classification, summary, and football outcome independently of the shared module.
- Include a valid and invalid sequence in each migrated family. Prove both paths identify the same fault when the same sequence is invalid, while storage-specific checks retain their own errors. An agreement test alone can miss a rule both paths get wrong.
- Round-trip the opening Kickoff into the first scrimmage Play through complete-Game validation and real in-memory DuckDB. Include a legacy Kickoff without first touch in storage verification. As later tickets add branches, cover linked Play groups, cancelled outcomes, and generated boundary Events.
- Confirm the old grammar has been removed for every migrated family. Run the project check pipeline and the existing stored-record tests. The final coverage ticket verifies the entire catalogue across both seams.

## Out of scope

New football rules, Play Types, Event fields, persistence objects, migration of historical JSON, changes to the agreed regulation scope, and implementation of later tickets as part of the foundation. This spec also leaves the previously reviewed public type issues outside the refactor unless fixing one is necessary to represent the shared interpretation.
