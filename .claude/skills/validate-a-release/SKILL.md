---
name: validate-a-release
description: Look at a released feature flag and its metrics, give a verdict of keep, wait or roll back, and after a person confirms a keep, remove the flag from the code and complete it in Unleash. Use when a person asks whether a release worked, whether to keep a change, or to clean up or remove a flag.
argument-hint: "[flag-name] [what the change was meant to do]"
disable-model-invocation: true
---

Validate the release of this feature flag: $ARGUMENTS

The first word is the flag name. The rest, if any, is what the change was meant to do. If no flag is named, ask which flag and stop.

Names in bold (the **flag registry**, the **checks** and so on) are defined under "This project" in `.claude/rules/feature-flags.md`. Read that table first if it is not already in front of you.

## Steps

1. **Read the release.** `mcp__unleash__inspect` with these two queries, where `project` is the **Unleash project** and `environment` the **production environment**:
   `{ queries: [{ kind: "flag", project, flag }, { kind: "flag_exposure_metrics", project, flag, environment }] }`.
   Note whether the flag is on (the environment's `state` is `enabled`; an active milestone on a disabled environment reaches nobody), the release plan and its active milestone, and how many evaluations got the flag (`enabled` out of `requests`).
2. **Read what happened to it.** `mcp__unleash__audit` with `{ flag: [flag], days: 14 }`. Look for the flag being turned off, a milestone paused, or a safeguard acting. A release that Unleash stopped by itself is evidence.
3. **Read the metrics.** Read `read-the-metrics.md` in this skill's folder and do what it says. Keep the numbers and where each came from.
4. **Give a verdict.** One of:
   - `KEEP`: the flag is on for everyone, nothing stopped the release, and the metrics are healthy and show what the change was meant to do.
   - `WAIT`: the release is still at an earlier milestone, or there is too little data to tell. Say what is missing and when to look again.
   - `ROLL BACK`: a safeguard acted, or a metric is clearly worse with the flag on.
   Give the readings behind the verdict. Do not round a doubt up to `KEEP`.
5. Checkpoint: stop and show the verdict and the evidence. Change nothing until a person answers. `WAIT` ends here.
6. **Clean up after a confirmed KEEP.** Remove the flag from the code:
   - Find every reference: the flag name and its entry in the **flag registry**, across code and tests.
   - At each check, keep the flag-on branch and delete the flag-off branch. Remove the condition entirely. Delete code only the old path used.
   - Remove the flag's entry from the **flag registry**. Keep the registry itself and the SDK setup.
   - Remove the flag-off tests; keep the flag-on tests as the plain tests of the behaviour.
   - Run the **checks**. Change nothing unrelated to this flag.
   - Record the outcome: `mcp__unleash__manage_flag` with `{ operations: [{ action: "complete", project, flag, outcome: { kind: "kept" } }] }`.
7. Checkpoint: stop. Do not archive yet. Archiving makes SDKs read the flag as off, so it must wait until the clean-up is merged and deployed everywhere. When a person confirms that, archive it: `mcp__unleash__manage_flag` with `{ operations: [{ action: "archive", project, flag }] }`.
8. **Roll back after a confirmed ROLL BACK.** Turn the flag off: `mcp__unleash__release` with `{ project, flag: { name, state: "disabled" }, environment }`. Leave the code as it is. Record the outcome as discarded (`outcome: { kind: "discarded" }`) only if the person says the change is abandoned.

## Result

End with this, and nothing after it:

```
FLAG: <name>
VERDICT: KEEP | WAIT | ROLL BACK
EVIDENCE:
- <reading> (<where it came from>)
CLEANUP: not started | flag removed from code, completed in Unleash, archive after deploy | archived | flag turned off
NEXT: <what the person does next>
```

## The step that is yours

Notes for whoever maintains this file. They are not steps to carry out.

Step 3 is in its own file, `read-the-metrics.md`, because what tells you a change worked is in your own data. The other steps are the Unleash part and stay as they are.

Out of the box the file runs what is listed under "Release metrics" in the project table: one command that reads the release plan's safeguards and the impact metrics you name from Unleash. To judge a release on data from somewhere else, add a command or a tool to that row, or rewrite the file. A command fits if it takes the flag name and the environment, prints numbers with a label, and exits non-zero when it has no data.

## Checkpoints

Notes for whoever maintains this file. They are not steps to carry out.

| Checkpoint | Default | To change it |
|---|---|---|
| Only a person can start a validation | On: `disable-model-invocation: true` in the header | Remove that line, for example to run it on a schedule |
| A person confirms the verdict before anything changes | On: step 5 | To let a clear `KEEP` go straight to clean-up, replace step 5 with "On KEEP continue to step 6. On WAIT or ROLL BACK stop and show the verdict." |
| A person confirms the clean-up is deployed before the flag is archived | On: step 7 | Replace "When a person confirms that" with how you know it is deployed |
| A person approves turning the flag off | On: `mcp__unleash__release` is under `ask` in `.claude/settings.json` | Move it to `allow` |

## Slot it in

Notes for whoever maintains this file. They are not steps to carry out.

- **You only want the verdict.** Stop after step 5. Steps 1 to 4 change nothing, so they can run on a schedule or from another agent.
- **You only want the clean-up.** Start at step 6 with a flag a person has already decided to keep.
- **Your clean-up goes through a pull request.** Put your branch and pull request steps around step 6. Step 7 already waits for the deploy.
