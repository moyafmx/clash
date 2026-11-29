# **A data-first approach to domain modeling**

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.1         | Draft  | 2026/11/28   |

Define the structure for storage and representation first: what the recorded data means, how it is represented, and which combinations are valid. The processes that generate that data can be designed and implemented later. Explicitly deferred generation rules do not block the data model.

For example, a Play can record its participating Players before the simulation defines how to select them. Formation helps determine which Players participate, but the stored Play does not record Formation. Concepts needed to generate a record do not automatically become attributes of that record.

1. ## **Conceptual model (ERD)**

   ### Event

   ### Play

   ### Play Type

   ### Drive

   ### Game

   ### Game State

   ### Player

   Identify entities, attributes, relationships, cardinalities, and identities.

2. ## **Logical data model**

   Define the structure and types of the data. For Nonstop, this might include TypeScript interfaces and JSON representations.

3. ## **Data constraints and invariants**

   Define which combinations of values are valid. This is your first introduction to behavioral rules, but it's still primarily data-oriented.

4. ## **State transitions**

   Describe how the data changes in response to events. You can think of this as modeling transformations between valid states.

5. ## **Processes and algorithms**

   Finally, describe how the simulation produces those transitions, including randomness, decision logic, and internal mechanisms.

## Appendix: Revision History

| Version | Date       | Summary of Changes |
| ------- | ---------- | ------------------ |
| 0.1     | 2026/11/28 | Record the preference to define stored data and constraints before generation processes, using Play participants and Formation as an example. |
