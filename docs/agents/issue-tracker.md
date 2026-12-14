# Issue tracker: Local Markdown

Issues and specs for this repo live as markdown files in `.scratch/`.

## Conventions

- One feature per directory: `.scratch/<feature-slug>/`
- The spec is `.scratch/<feature-slug>/spec.md`
- Implementation issues are one file per ticket at `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`, never a single combined tickets file
- Triage state is recorded as a `Status:` line near the top of each issue file (see `triage-labels.md` for the role strings)
- Comments and conversation history append to the bottom of the file under a `## Comments` heading

## When a skill says "publish to the issue tracker"

Create a new file under `.scratch/<feature-slug>/` (creating the directory if needed).

## When a skill says "fetch the relevant ticket"

Read the file at the referenced path. The user will normally pass the path or the issue number directly.

## When a skill finishes a ticket

Before committing the work that completes a ticket:

1. Set its `Status:` line to `resolved`.
2. Append an entry under `## Comments` saying what was done and how it was verified (e.g. `npm test` passing).
3. Include the ticket file in the same commit as the code, so the status and the work land together.

A spec is resolved when every ticket under its `issues/` is resolved. Set the spec's `Status:` line to `resolved` in the commit that resolves its last ticket. A spec with no tickets is resolved like a ticket.

In that same commit, move the finished feature folder to `.scratch/done/<feature-slug>/` and update any links to it. `npm run check:docs` fails while a folder whose spec and tickets are all `resolved` or `wontfix` stays at the top level, or while a link points to a missing `.scratch/` file. Open work is everything at the top level of `.scratch/`; `.scratch/done/` is history.

Move a feature's folder to `.scratch/done/` as soon as its work is finished, including folders with no spec or tickets, such as one holding only a gitignored `git-commands.log`. `npm run check:docs` also fails on a top-level folder with no Markdown file.

Never delete finished folders: `.scratch/done/` shows the engineering work done on this project.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a file with one **child** file per ticket.

- **Map**: `.scratch/<effort>/map.md` (the Notes / Decisions-so-far / Fog body).
- **Child ticket**: `.scratch/<effort>/issues/NN-<slug>.md`, numbered from `01`, with the question in the body. A `Type:` line records the ticket type (`research`/`prototype`/`grilling`/`task`); a `Status:` line records `claimed`/`resolved`.
- **Blocking**: a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every file it lists is `resolved`.
- **Frontier**: scan `.scratch/<effort>/issues/` for files that are open, unblocked, and unclaimed; first by number wins.
- **Claim**: set `Status: claimed` and save before any work.
- **Resolve**: append the answer under an `## Answer` heading, set `Status: resolved`, then append a context pointer (gist + link) to the map's Decisions-so-far in `map.md`.
