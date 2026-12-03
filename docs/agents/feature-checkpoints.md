# Feature checkpoints

Keep the current state of multi-step feature work in `.scratch/<feature-slug>/state.md`. Tickets own requirements and historical comments; the checkpoint owns the short recovery summary. Replace stale entries rather than accumulating a transcript.

## Starting or resuming

1. Read the feature checkpoint before exploring or asking the user to reconstruct prior work. Follow its pointers to the approved spec, tickets, and decisions as needed.
2. Verify the recorded branch, baseline, and outstanding working changes against the live workspace using the project's Git-command recording policy. Preserve unrelated user files. Reconcile differences before acting on old instructions or verification results.
3. Continue the next unblocked action. Carry forward explicit approvals and constraints; a context reset does not revoke them. A pending approval remains pending.

## Updating

Update the checkpoint after a ticket completes, an approved decision changes, verification runs, and before handing off or ending a turn on unfinished feature work. Keep it about one page; link to longer evidence and ticket history. Record:

- Scope and approved decisions, including exclusions that would otherwise be easy to reopen.
- Branch and baseline, plus significant uncommitted work or other pending changes sharing the workspace.
- Completed, in-progress, and remaining tickets, and the next unblocked action.
- Verification command, outcome, tested revision or working-tree state, and a stable report location when available. Label constructed fixtures, in-memory insertion, and seed-only rebuilding accurately.
- Outstanding questions and approvals. Distinguish implementation completion, review, commit approval, and commit/push completion.

When implementation inputs change after a check, mark that evidence stale for the changed inputs and run the affected checks before claiming verification. Report paths supplement the summary: essential facts and the next action must remain understandable if temporary files disappear.

## Template

```markdown
# <Feature> checkpoint
Updated: <date>

## Scope and approved decisions
<Goal, decisions, exclusions; pointers to requirements.>

## Working state
<Branch, baseline, significant uncommitted work, unrelated files to preserve.>

## Progress
<Completed, active, remaining tickets; blockers.>

## Verification
<Command, result, tested state, report location, environment; stale or pending checks.>

## Pending approvals
<Approved actions and outstanding questions or approvals; commit/push state.>

## Next action
<The next concrete unblocked step.>
```
