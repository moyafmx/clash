# Penalties and turnovers determine stored Play boundaries

The Play Sheet selects a starting action, but the stored Play Type can become Interception, Fumble, or Penalty. A first effective turnover reclassifies the original action; a lost fumble during a return starts a continuation Play at the fumble Event. This makes possession changes visible at the Play level while retaining the ordered action history. Cancelled Events remain present with recorded status false, so cancelled turnovers do not create effective possession changes.

A standing turnover and its penalty enforcement use separate Plays. A run that stands with tack-on enforcement also uses separate Plays. Continuation Fumble and post-turnover enforcement rows have no Drive, extending [ADR-0003](0003-transition-plays-outside-drives.md); they do not invent an offensive series. A tack-on Penalty without turnover stays in the current Drive.

Each row keeps its own Initial Game State identity. For a Fumble following an Interception, the state copies the original values rather than requiring a mid-action snapshot. This deliberately trades precise continuation-state timing and position for simpler records; the continuation Play and its Events still record their actual Possession Team. Generation and Rulebook adjudication remain deferred.
