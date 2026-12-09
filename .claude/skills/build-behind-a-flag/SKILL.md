---
name: build-behind-a-flag
description: Build a change behind a feature flag so it can be merged and deployed without changing anything for users. Decides which flag protects the change, builds behind it, and passes the flag coverage gate. Use for any change that alters behaviour, or when asked to build, wrap or put something behind a flag.
argument-hint: "[the change to make]"
---

Build this change behind a feature flag: $ARGUMENTS

If no change is described above, ask what to build and stop.

Names in bold (the **flag registry**, the **checks** and so on) are defined under "This project" in `.claude/rules/feature-flags.md`. Read that table first if it is not already in front of you.

## Steps

1. **Decide the flag before writing code.** The question is not "does this change get its own flag" but "is every change in behaviour protected by a flag". A feature split over several pull requests has one flag.
   - Behaviour is anything a caller can observe: responses, status codes, stored data, calls to other systems. If the change is only types, tests, docs or a refactor that leaves all of that as it is, the flag is `none`: go to step 3. If you are not sure, it alters behaviour.
   - Look for a flag that already covers the change: one named in the request, then the flags in the **flag registry**, then Unleash (`mcp__unleash__search` with `{ queries: [{ kind: "flags", project, query }] }`, where `project` is the **Unleash project**). A flag covers the change if the change is part of the feature that flag is for, or if the code to be changed is reachable only through a check of that flag.
   - Use an existing flag only if it can still protect new code: `mcp__unleash__inspect` with `{ queries: [{ kind: "flag", project, flag }] }` must show it is not archived and is off in the **production environment**. A flag that is on there protects nothing: code added behind it goes live with the next deploy.
2. **Create the flag only if none covers the change.** Name it after the feature, following the project's **flag names**. Create it with `mcp__unleash__manage_flag`: `{ operations: [{ action: "define", project, flag, type: "release", description }] }`. The description says what turning the flag on does, in one sentence. This creates the flag off in every environment; leave it off. Add the name to the **flag registry**.
3. **Build.** Read `build.md` in this skill's folder and do what it says: write the change behind the flag, test both paths, run the checks.
4. **Pass the gate.** Run the `check-flag-coverage` skill with the flag name, or `none`. It runs in a separate context and answers `RESULT: PASS` or `RESULT: FAIL` with findings. On FAIL, fix every finding, run the **checks** again and run the gate again. After two failed gates, stop and report the open findings. Do not argue with the gate.
5. Checkpoint: stop here. Do not merge, and do not turn the flag on anywhere.

If the change alters behaviour and the Unleash tools are unavailable, stop and say so. Do not build without knowing the flag.

## Result

End with this, and nothing after it:

```
FLAG: <name> | none
STATUS: new | existing | not needed
GATE: PASS | FAIL
CHECK AT: <file:line of the flag check that protects the change> | none
FILES: <files changed>
NEXT: merge and deploy as usual, which changes nothing for users. Then /release-a-flag <flag>
```

With the flag `none`, leave the release command out of NEXT.

## The step that is yours

Notes for whoever maintains this file. They are not steps to carry out.

Step 3 is in its own file, `build.md`, because it is the one part of this skill you already have: something that writes code. Steps 1, 2 and 4 are the Unleash part and stay as they are. To use your own builder, replace `build.md` with its instructions, or with one line that hands the work to your agent. The file says what any replacement has to keep.

## Checkpoints

Notes for whoever maintains this file. They are not steps to carry out.

| Checkpoint | Default | To change it |
|---|---|---|
| A person merges | On: step 5 | Replace step 5 with your own merge step. Keep the gate before it |
| A person confirms the flag before it is created | Off | Add to step 2: "Before creating the flag, show its name and description and wait for a yes." Or move `mcp__unleash__manage_flag` from `allow` to `ask` in `.claude/settings.json` |
| A person reviews the plan before any code | Off | Add after step 2: "Checkpoint: show the flag and where the check will go, and wait for a yes." |

## Slot it in

Notes for whoever maintains this file. They are not steps to carry out.

- **You already have an agent that implements changes.** Keep it. Either put it in `build.md`, or give it steps 1 and 2 before it starts and step 4 before it reports done. Step 3 is what your agent does today, with one rule added: new behaviour only behind a check of the flag, the flag-off path untouched.
- **You only want the guarantee.** Skip this skill and run `check-flag-coverage` on every pull request.
- **Your agent starts this skill itself.** That works as it is. To allow only people to start it, add `disable-model-invocation: true` to the header.
