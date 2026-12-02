# Record Git commands

Follow the user's Git policy. Record each command before submitting it directly to the command tool:

```sh
npm run git:record -- <feature-slug> status --short
git status --short
```

The recorder appends a timestamp and the exact argument array as one JSON line to the feature's local Git command history. It records a command attempt, not its success. It accepts lowercase feature slugs separated by hyphens.

Submit the actual Git command separately. This preserves its command identity for approval matching. Keep shell quoting and argument boundaries intact in both calls. The recorder never executes Git, writes Git metadata, or grants permission for an operation.

When a direct Git operation requires elevated access, use the command tool's normal approval mechanism for that Git command and explain the access restriction. Existing approvals apply only to their configured commands. Commit and history-changing permissions still come from the user's Git policy.
