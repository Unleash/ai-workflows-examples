---
name: release-a-flag
description: Release a merged and deployed change by applying the approved Unleash release template to its feature flag, or roll it back by turning the flag off. Use when a person asks to release, roll out, enable, roll back or turn off a flag.
argument-hint: "[flag-name] [environment] [rollback]"
disable-model-invocation: true
---

Release the change behind this feature flag: $ARGUMENTS

The first word is the flag name, the second the environment. Without a second word, use the project's **production environment**. If the last word is `rollback`, do only the "Roll back" section. If no flag is named, ask which flag and stop.

Names in bold (the **flag registry**, the **checks** and so on) are defined under "This project" in `.claude/rules/feature-flags.md`. Read that table first if it is not already in front of you.

You start releases one way only: by applying the project's **release template**. You never set a percentage, never start a later milestone, and never change a template. The template holds the milestones and safeguards people have approved.

## Steps

1. **Confirm it is deployed.** Read `confirm-it-is-deployed.md` in this skill's folder and do what it says. Do not continue until the change is deployed to the environment.
2. **Check the flag.** `mcp__unleash__inspect` with `{ queries: [{ kind: "flag", project, flag }] }`, where `project` is the **Unleash project**. Stop if it does not exist, is archived, or is already on in this environment. On means the environment's `state` is `enabled`, nothing else. A release plan left on a disabled environment, even one with an active milestone, reaches nobody and does not count: say it is there and continue, because applying the template replaces it.
3. **Find the template by name.** `mcp__unleash__search` with `{ queries: [{ kind: "release_templates", project, query }] }`. If there is no template with exactly the name of the **release template**, stop and say so. Do not pick another one.
4. **Apply it.** `mcp__unleash__release` with
   `{ project, flag: { name, state: "enabled" }, environment, audience: { template: "<the template as search returned it>" } }`.
   The first milestone starts at once. Where the environment requires change requests, Unleash creates a change request instead; report that it is waiting for approval.
5. **Confirm.** Inspect the flag again and read the release plan and its active milestone.
6. Checkpoint: stop here. Moving to the next milestone is for a person or for Unleash's own automation.

## Roll back

1. Inspect the flag as in step 2. If it is already off in this environment, say so and stop.
2. Turn it off: `mcp__unleash__release` with `{ project, flag: { name, state: "disabled" }, environment }`.
3. Inspect again and confirm it is off. Change nothing else: no other environment, no code. The code stays deployed; the flag-off path is the old behaviour.

## Result

End with this, and nothing after it:

```
FLAG: <name>
ENVIRONMENT: <environment>
TEMPLATE: <template name> | none (rollback)
STATE: <active milestone and who it reaches> | off | waiting for change request approval
NEXT: /validate-a-release <flag> once the release has run for a while. /release-a-flag <flag> <environment> rollback turns it off without a deploy
```

## The step that is yours

Notes for whoever maintains this file. They are not steps to carry out.

Step 1 is in its own file, `confirm-it-is-deployed.md`, because only you know how a change reaches an environment. Steps 2 to 5 are the Unleash part and stay as they are. Replace the file with how you find out what is deployed.

## Checkpoints

Notes for whoever maintains this file. They are not steps to carry out.

| Checkpoint | Default | To change it |
|---|---|---|
| Only a person can start a release | On: `disable-model-invocation: true` in the header | Remove that line to let an agent start it |
| A person approves the call that turns the flag on or off | On: `mcp__unleash__release` is under `ask` in `.claude/settings.json` | Move it to `allow`. |
| A second person approves in Unleash | Off | Turn on change requests for the environment in Unleash. Nothing changes here: step 4 already reports the waiting change request |
| A person moves the release to the next milestone | On: step 6 | Let Unleash do it: give the template's milestones automatic progression and safeguards in Unleash |

## Slot it in

Notes for whoever maintains this file. They are not steps to carry out.

- **Step 1 is yours.** Replace `confirm-it-is-deployed.md` with how you know something is deployed: a deploy tool, a pipeline status, a version endpoint.
- **Keep the template.** The agent applies one named template and cannot set a percentage itself, so the rollout rules are decided once, in Unleash, by people.
- **In a pipeline.** Run it headless as a job that waits for approval, with `mcp__unleash__release` moved to `allow` for that job: a rule under `ask` blocks the call when nobody is there to answer.
- **From a release agent you already have.** Give it steps 2 to 5. They are the whole Unleash part.
