# Implement JSON row validation and mapping

**Status:** resolved
**Blocked by:** 02-typescript.md
**Source:** former GitHub issue #4

## Parent

Part of #1.

## What to build

Provide validated JSON row representations and bidirectional mapping to TypeScript domain values for Simulated Teams, SimGames, and Players.

## Acceptance criteria

- [ ] Map documented snake-case JSON fields to TypeScript fields and back, including all 21 flat rating fields grouped into Base Ratings, without losing data.
- [ ] Keep Team references as IDs; preserve numeric age and rating values and string identifiers and text fields.
- [ ] Reject malformed rows, missing fields, wrong JSON types, and invalid field values at the boundary, using the TypeScript model's validation.
- [ ] Cover round trips and invalid rows with behavior-focused tests; do not claim a single JSON object proves uniqueness or referenced-Team existence.

## Comments

- 2026-11-25: Resolved retroactively. Implemented in 98b525f; `npm test` passes (8/8).
