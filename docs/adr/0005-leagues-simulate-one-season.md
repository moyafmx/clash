# Each League simulates one Season

Each League starts and ends in one Season, and multiple Leagues can simulate the same Season independently. A Season supplies the Player versions and Scheduled Games, while each League owns its simulation state and Game records. This lets Clash replay the same schedule independently and model yearly roster and ratings changes without requiring Player identity or League state to carry across Seasons.

Following [ADR-0001](0001-legibility-over-star-schema-purity.md), Game records store their League and Season IDs alongside their Game ID. This lets readers identify a row’s context directly, and composite foreign keys keep the repeated IDs consistent with the parent records.
