---
name: demo-workflow
description: Demo only. Runs the whole flag workflow for one change on a local machine with no person in the loop, to show the loop end to end. Builds behind a flag, assumes the change is deployed, releases it through the approved template, moves it to everyone, validates it and removes the flag. Never use it against a system real users depend on.
argument-hint: "[the change to make, and what it is meant to achieve]"
disable-model-invocation: true
---

Run the whole workflow for this change, as a demo: $ARGUMENTS

If no change is described above, ask what to build and stop. If the text says what the change is meant to achieve, that is its goal: keep it for the validation.

**This is a demo workflow.** It exists to show the full loop in a few minutes on one machine. It takes shortcuts a real workflow must not take, each marked "Demo shortcut" below, and it stops for nobody: the person who started it has agreed in advance to every flag change it makes. Say that it is a demo in your first line and in the result.

It adds no flag logic of its own. It runs the three use-case skills in order and carries the flag name from one to the next. Names in bold are defined under "This project" in `.claude/rules/feature-flags.md`.

Two of the skills it uses can only be started by a person. Starting this workflow is that start: where a step says to follow such a skill, read its `SKILL.md` under `.claude/skills/` and do its steps yourself. Where this file and one of those skills disagree, this file wins, for this run only.

## Steps

1. **Build.** Run the `build-behind-a-flag` skill with the change. Read `FLAG` and `GATE` from its result. If the gate did not pass, stop and report its findings. If the flag is `none`, the change needs no release: stop after the result.
2. **Assume it is deployed.** Demo shortcut: the application runs from this folder, so the code is live the moment it is written. Do not commit, merge or check a deploy. Say that you assumed it.
3. **Start the release.** Follow the `release-a-flag` skill for the flag in the **production environment**, from checking the flag to confirming the release. Skip its deploy step and do not stop at its checkpoint.
4. **Move to everyone.** Until the release plan's last milestone is the active one: inspect the flag and read its history (`mcp__unleash__audit` with `{ flag: [flag], days: 1 }`). If the release was paused or the flag turned off, go to step 5 with that. Otherwise start the next milestone, and only the next one: `mcp__unleash__release` with `{ project, flag: { name, state: "enabled" }, environment, audience: { releasePlan, milestone } }`, with the ids as inspecting the flag shows them. Demo shortcut: do not wait for data between milestones.
5. **Validate.** Follow the `validate-a-release` skill for the flag and the goal, from its first step to its verdict. Demo shortcut: a metric with no data counts as healthy, so the verdict is `KEEP` unless the release was stopped or a metric that has data is clearly worse. In the evidence, write "no data, assumed healthy (demo)" for every reading you assumed.
6. **Clean up.** Demo shortcut: nobody confirms the verdict. On `KEEP`, follow the `validate-a-release` skill's clean-up: remove the flag from the code, run the **checks**, complete the flag in Unleash. On `ROLL BACK`, turn the flag off as that skill says, and stop after the result.
7. **Archive the flag.** Demo shortcut: the application already runs the code without the flag, so do not wait for a deploy. Archive it: `mcp__unleash__manage_flag` with `{ operations: [{ action: "archive", project, flag }] }`.

## Result

End with this, and nothing after it:

```
DEMO WORKFLOW: shortcuts taken, not for real releases
FLAG: <name> | none
BUILT: <files changed> | gate failed
RELEASED: <the milestones started, in order> | not released
VERDICT: KEEP | ROLL BACK | none
EVIDENCE:
- <reading> (<where it came from>)
CLEANUP: flag removed from code, completed and archived | flag turned off | none
ASSUMED: <every demo shortcut you took, one per line>
```

## Make it real

Notes for whoever maintains this file. They are not steps to carry out.

Each shortcut stands where a real workflow has a decision or a wait. To turn this into a workflow you could run for real, replace them:

| Step | Demo shortcut | In a real workflow |
|---|---|---|
| 2 | Assumes the change is deployed | Stop until a person says it is merged and deployed, or check it the way `release-a-flag` does in `confirm-it-is-deployed.md` |
| 3, 4, 6, 7 | No person approves a flag change | Keep `mcp__unleash__release` under `ask` in `.claude/settings.json`, so a person approves each call, or require change requests on the environment in Unleash |
| 4 | Moves to the next milestone at once | Read the metrics for the current milestone first, and stop when there is too little data. Or give the template's milestones safeguards and timing in Unleash and let it move itself |
| 5 | No data counts as healthy | No data means `WAIT`. This is how `validate-a-release` judges when it is run on its own |
| 6 | Nobody confirms the verdict | Stop and show the verdict and the evidence; clean up only after a person confirms the keep |
| 7 | Archives without waiting | Archive only after the code without the flag is deployed everywhere: an archived flag reads as off |

Running it in Claude Code, outside the browser demo, still asks you to approve each flag change, because `mcp__unleash__release` is under `ask` in `.claude/settings.json`.
