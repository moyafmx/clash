# Transition Plays belong to no Drive

Kickoff and Onside Kick belong to no Drive, and the following scrimmage Play starts a Drive for the Team with possession. Conversions after transition-play touchdowns or defending-Team return touchdowns also stay outside Drives, while a conversion after a touchdown by the Drive's Team stays in that Drive. This avoids assigning kicks or an opponent's conversion to a Team's Drive solely to preserve universal grouping; transition records use paired null Drive fields while global Play identity and ordering remain intact.

[ADR-0004](0004-penalty-and-turnover-record-boundaries.md) extends the same paired-null grouping to continuation Fumble and post-turnover enforcement Plays.
