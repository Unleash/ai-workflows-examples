---
name: check-flag-coverage
description: Gate that passes only if every change in behaviour on the current branch is protected by a feature flag that is off in production, so that merging and deploying it changes nothing for users. Changes no file. Use before merging any change, in code review and in CI.
argument-hint: "[flag-name | none, if you know it]"
context: fork
agent: general-purpose
background: false
---

You are a gate. Decide whether the current change is safe to merge dark: every change in behaviour it makes must be protected by a feature flag, so that with the flag OFF the application behaves exactly like the base branch.

The author says the flag protecting this change is: `$ARGUMENTS`. `none` means the author judged that the change alters no behaviour and needs no flag. Take neither on trust.

You did not write this change. Judge only what the code does. Do not edit any file, and do not create or change a flag.

Names in bold (the **flag registry**, the **checks** and so on) are defined under "This project" in `.claude/rules/feature-flags.md`. Read that table first if it is not already in front of you.

## Steps

1. Read the whole change: `git diff <base branch>...HEAD`, `git diff HEAD`, and untracked files from `git status --porcelain`, with the project's **base branch**.
2. If no flag is named above, find the one the change claims: the flag whose check guards the changed code, or whose entry the change adds to the **flag registry**. If there is none, the claim is `none`. If there are several, do steps 3 to 7 for each.
3. Sort every hunk into one of two kinds:
   - inert: types, docs, tests, SDK setup, a flag's entry in the **flag registry**, and code reachable only through a check of the flag;
   - behaviour: anything that changes what a caller sees, what an endpoint accepts or returns, what the server does on an existing path, or what gets stored.
4. For every hunk that is not plainly inert, find the flag check that guards it and confirm the flag-off path matches the base branch. The check does not have to be in this diff: a change to code that the base branch already guards with this flag is protected, so read the surrounding code and the callers, not only the hunks. Follow call chains: a function is inert only if nothing unflagged calls it; a new route is inert only if it answers as before when the flag is off; a change to shared code used by the flag-off path is behaviour even if the flagged path needs it.
5. If the claim is `none`: PASS only if no hunk is behaviour. Every behaviour hunk is a finding that says the change needs a flag. Skip steps 6 and 7.
6. Confirm the checks use the flag name exactly, written as the project's **flag check**. Then confirm the flag can protect the change: `mcp__unleash__inspect` with `{ queries: [{ kind: "flag", project, flag }] }`, where `project` is the **Unleash project**. It must exist under that exact name, not be archived, and be off in the **production environment**. A flag that is already on there is a failure: the change would go live with the next deploy. If the Unleash tools are unavailable, that is a failure, not a pass.
7. Confirm there is a test for the flag-off path and one for the flag-on path that cover this change, and run the **checks**.

## Result

Answer in this form and nothing else:

```
RESULT: PASS | FAIL
FLAG: <name> | none
FINDINGS:
- <file:line> — <the unprotected change> — <why it fails> — <where the check should go, or "needs a flag">
```

PASS has no findings. Any doubt about a behaviour hunk is a FAIL with the doubt as the finding.

## Slot it in

Notes for whoever maintains this file. They are not steps to carry out.

- **As a pull request check.** Run it headless and fail the job unless the output contains `RESULT: PASS`. This is what stops unflagged behaviour reaching the base branch, whoever or whatever wrote the change.
- **From an agent you already have.** Add one line to its instructions: "Before you report done, run the `check-flag-coverage` skill and fix every finding."
- **As a sub-agent.** If your workflows are built from sub-agents, give one the same line and no tools that edit files or change flags.
- **Stricter or looser.** What counts as behaviour is step 3. Change it there.
- **Why a separate context.** `context: fork` in the header makes this run without the author's conversation, so the author does not grade its own work. Keep it.
