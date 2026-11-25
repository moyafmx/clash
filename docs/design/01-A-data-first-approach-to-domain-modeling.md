# **A data-first approach to domain modeling**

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