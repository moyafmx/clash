# Clock transitions have their own Play records

The preceding football action can end before the Clock reaches a warning or Period boundary. Attach each transition to a separate Clock Play so that its elapsed time and Initial Game State remain explicit. An action that uses the last seconds keeps that Duration. The ensuing Period closure is instantaneous. Related milestones, such as End of Half followed by Halftime, share one Clock Play.

Clock Plays use ordinary Play identity and ordering. Like the separate enforcement in [ADR-0004](0004-penalty-and-turnover-record-boundaries.md), a Clock Play belongs to the current Drive when the offensive series continues. At Halftime, Game completion, or a score awaiting a free kick, its Drive fields are null.

The translator writes this format in place of the old record format. Legacy data can establish the sequence without establishing the precise end of a live action. Preserve the existing time allocation where evidence is ambiguous and report that choice in the translation log. Bulk regeneration waits for the finished Rulebook.
