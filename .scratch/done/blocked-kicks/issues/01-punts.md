# 01: Simulate Blocked Punts

**What to build:** Generate blocked punts from the revised Formation and fatigue-adjusted matchup.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] 3 DL, 4 LB, 3 S and an excluded PR face 7 OL and 1 RB
- [x] Use League means, bounded multiplier and weighted eligible defenders
- [x] Verify sequence, Clock, goal-line limit, cancellation and defensive credit

## Comments

Implemented through the Action Generator and defensive Game Stats. Focused action and kicking tests passed, including the blocked branch and attribution.
