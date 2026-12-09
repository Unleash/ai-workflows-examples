# Unleash in a Claude Code agent workflow: three use cases

This repository shows how to slot Unleash feature flags into agent workflows you already have. It is not a workflow to adopt whole. It holds three use cases as Claude Code skills, and one gate, each with notes on putting it into an existing agent, with a person in the loop where you want one.

| Use case | Skill | What the agent does |
|---|---|---|
| 1. Build | `/build-behind-a-flag` | Decides which flag protects the change, builds behind it, and passes the gate |
| 2. Release | `/release-a-flag` | Applies one predefined release template to the flag through the Unleash MCP server |
| 3. Validate | `/validate-a-release` | Reads the release and its metrics, gives a verdict, and after a keep removes the flag from the code and from Unleash |
| The gate | `/check-flag-coverage` | Passes only if every change in behaviour is behind a flag that is off in production |
| Demo of all of it | `/demo-workflow` | Demo only: runs the three in order for one change with nobody asked, taking marked shortcuts |

Each skill is a folder under `.claude/skills/`. Its `SKILL.md` has the same sections: the steps, the result in a fixed form, the checkpoints where a person decides, and how to slot it into something you already run. The one step you bring yourself, such as the builder, is a separate file in the folder: see "The steps that are yours" below.

## What is in this repository

| Folder | What it is | Do you need it? |
|---|---|---|
| `.claude/` | The five skills, the flag rules and the permissions. `.mcp.json` beside it connects Claude Code to Unleash | Yes. This is what you copy into your own repository |
| `scripts/` | One script the validate skill uses to read release metrics from Unleash | Yes, copy it with the skills |
| `app/` | A sample application to try the skills on: a small coffee shop and its checkout service | No. It stands in for your own code |
| `demo/` | A browser page that runs the skills on the sample application and shows the result | No. It is only for seeing it work |

## See it in the browser

```bash
npm install
cp .env.example .env        # instance URL, a personal access token, the project
npm run demo                # then open http://localhost:4400
```

The left side is the application itself: the sample application in `app/`, a small coffee shop and its checkout service, running from Claude's copy of the code. Whatever Claude builds, on the page or in the service, is what you see there. Beside it is a Claude panel that runs the skills the way Claude Code does: with a slash command.

The panel opens on one card per skill, showing its command, its steps and a few examples. Pick an example, or type `/` in the box at the bottom to choose a skill, then press Enter.

- **`/build-behind-a-flag`:** the panel shows what Claude does: the Unleash calls, the files it edits, the gate. A track at the top shows which step of the skill Claude is on. When it finishes, the shop reloads with the new code. Each flag in the code gets a switch in the bar above the shop, so you can see the same shop with the flag off and on.
- **`/release-a-flag`:** Claude finds the release template and asks to turn the flag on. The request appears in the panel as a card with Approve and Deny, and Claude waits. This is the human-in-the-loop checkpoint, live.
- **`/validate-a-release`:** Claude gives its verdict and stops. Type a reply in the same box ("Confirmed, keep it") and it removes the flag from the code.

What to know about it:

- **Claude works on a copy.** The demo clones this repository into `demo/.workspace` and Claude changes that, never your checkout. It clones what is committed. "Start over" replaces the copy.
- **Flags are real.** Flags Claude creates, releases or archives are in your Unleash project and stay there after "Start over".
- **The switches are a preview.** They change what the demo's shop gets, not what Unleash serves. With `UNLEASH_SDK_TOKEN` set, a flag without a switch on is decided by Unleash, for the environment that token belongs to.
- **You approve flag changes.** Turning a flag on or off and archiving one ask you in the panel. Everything else Claude needs runs freely, and shell commands that could write are refused. The rules are in `demo/server.mjs`.
- **It runs on your machine only.** The server listens on localhost and uses your Claude Code login, through the Claude Agent SDK. It reads `.env` itself.

## 1. Build behind a flag

```
/build-behind-a-flag add an optional tip to checkout
```

The agent decides the flag before writing code. There are three outcomes:

- **No flag:** the change alters nothing a caller can observe (types, tests, docs, a refactor).
- **An existing flag:** the change belongs to a feature whose flag exists and is still off in production. A feature split over several pull requests has one flag.
- **A new flag:** created off in every environment.

It then builds the change so that flag off behaves exactly like the base branch, tests both paths, and runs the gate. It stops before merging and never turns the flag on.

### The gate: nothing unflagged reaches production

`/check-flag-coverage` is what enforces the rule. It runs in a separate context, so the agent that wrote the change does not grade its own work. It reads the diff, sorts each part into "changes behaviour" or "does not", and fails any change in behaviour that no flag check protects. It also fails a flag that is already on in production, because code added behind it would go live with the next deploy. It answers `RESULT: PASS` or `RESULT: FAIL` with a file and line per finding, and edits nothing.

Run it as a required check on every pull request and it holds for all changes, whoever or whatever wrote them. This is the command it was tested with locally; it has not been run in a real pipeline:

```bash
claude -p "/check-flag-coverage" --mcp-config .mcp.json \
  --allowedTools "Read,Glob,Grep,Skill,Agent,Bash(git diff *),Bash(git status *),Bash(npm test),Bash(npm run typecheck),mcp__unleash__search,mcp__unleash__inspect" \
  --disallowedTools "Edit,Write,mcp__unleash__manage_flag,mcp__unleash__release" \
  | tee gate.txt
grep -q "RESULT: PASS" gate.txt
```

## 2. Release through a template

```
/release-a-flag checkout-tip
```

The agent checks the flag, finds the project's approved release template by name, and applies it with the MCP server's `release` tool. The template holds the milestones and safeguards, so the rollout rules are decided once, in Unleash, by people. The agent cannot set a percentage, start a later milestone or change a template.

`/release-a-flag checkout-tip production rollback` turns the flag off again without a deploy.

## 3. Validate, then clean up

```
/validate-a-release checkout-tip an optional tip, meant to raise order value without raising checkout errors
```

The agent reads the flag's state, its release plan and exposure from the MCP server, the flag's history from the audit log, and the release metrics. It gives a verdict with the readings behind it:

- **KEEP:** on for everyone, nothing stopped the release, metrics healthy.
- **WAIT:** still at an earlier milestone, or too little data.
- **ROLL BACK:** a safeguard acted, or a metric is clearly worse with the flag on.

Then it stops. After a person confirms a keep, it removes the flag from the code (keeping the flag-on path), runs the checks and marks the flag completed in Unleash. It archives the flag only after a person confirms the clean-up is deployed, because an archived flag reads as off.

### Metrics from other sources

Out of the box the metrics come from Unleash: `scripts/release-metrics.mjs` prints the release plan's safeguards and the impact metrics you name. The skill's metrics step, `read-the-metrics.md`, runs whatever the "Release metrics" row of the project table lists, so adding your observability tool means adding a command or an MCP tool to that row.

## The whole loop, as a demo

```
/demo-workflow add an optional tip to checkout. Goal: raise order value without raising checkout errors
```

`/demo-workflow` is a demo, not a workflow to run for real. It shows the three use cases joined into one run that finishes in a few minutes on one machine, with nobody asked along the way. It has no flag logic of its own: it runs the skills above in order and carries the flag name from one to the next.

To get there it takes shortcuts, and the skill marks each one:

| Step | What happens | Demo shortcut | In a real workflow |
|---|---|---|---|
| 1. Build | The build skill: decide the flag, build behind it, pass the gate | None | The same |
| 2. Deploy | Nothing | Assumes the change is deployed, because the application runs from the folder | A person merges and deploys, or the agent checks the deploy |
| 3. Start the release | The release skill applies the release template | Nobody approves the call | A person approves, or a change request |
| 4. Move to everyone | Starts each next milestone with the MCP server's `release` tool | Does not wait for data between milestones | Read the metrics per milestone, wait when there is too little data |
| 5. Validate | The validate skill gives a verdict against the goal | A metric with no data counts as healthy | No data means wait |
| 6. Clean up | Removes the flag from the code and completes it in Unleash | Nobody confirms the verdict | A person confirms the keep |
| 7. Archive | Archives the flag | Does not wait for a deploy | Archive only once the code without the flag is deployed |

The flag changes are real: the flag is created, turned on in the production environment of the Unleash project you configured, and archived. Use a project that no real users depend on.

In the browser demo the workflow's flag changes are approved automatically, and each still appears in the panel as a card. In Claude Code you are asked for each one, because `mcp__unleash__release` is under `ask` in `.claude/settings.json`.

## The steps that are yours

Most of each skill is the Unleash part, and you use it as it is. One step in each is something you already have your own way of doing, so it sits in its own file beside `SKILL.md`. Replace the file and the rest of the skill is untouched.

| Skill | The step that is yours | File | Replace it with |
|---|---|---|---|
| `/build-behind-a-flag` | Build: write the change, test it, run the checks | `build.md` | Your own builder: your agent, your conventions, your review steps |
| `/release-a-flag` | Confirm it is deployed | `confirm-it-is-deployed.md` | How you know what is running: a deploy tool, a pipeline status, a version endpoint |
| `/validate-a-release` | Read the metrics | `read-the-metrics.md` | Where your own data is: your observability tool, your analytics |

Each file says what any replacement has to keep. For the builder that is three things, which the gate checks straight after: new behaviour only behind the flag, the flag-off path untouched, a test for each path.

## Where a person decides

Every checkpoint can be switched on or off without rewriting a workflow. Each skill lists its own under "Checkpoints", with the exact line to change.

| Decision | Default | How it is enforced |
|---|---|---|
| Merge the change | Person | The build skill stops before merging |
| Create a flag | Agent | The flag is off everywhere, so nothing changes for users. To ask first: move `mcp__unleash__manage_flag` to `ask` in `.claude/settings.json` |
| Start a release | Person | Only a person can start `/release-a-flag` (`disable-model-invocation` in the skill header) |
| Turn a flag on or off | Person approves each call | `mcp__unleash__release` is under `ask` in `.claude/settings.json` |
| Who a release reaches | Nobody at run time | The agent applies one named template and nothing else |
| Move to the next milestone | Person, or Unleash automation | The release skill stops after the first milestone |
| Keep or roll back | Person | The validate skill stops at the verdict |
| Archive the flag | Person | The validate skill waits for confirmation that the clean-up is deployed |
| Any production flag change | Optional second approval | Change requests on the environment in Unleash. They apply whatever the agent or its settings do |

## Slot it into your agents

You do not need to adopt the skills as they are. Each skill ends with a "Slot it in" section; these are the smallest changes:

| You have | Add |
|---|---|
| An agent that implements changes | Two sentences in its instructions: "Before writing code, follow steps 1 and 2 of the build-behind-a-flag skill." and "Before you report done, run the check-flag-coverage skill and fix every finding." |
| An agent that reviews code | One sentence: "Run the check-flag-coverage skill and post each finding at the file and line it names." |
| A CI pipeline | The gate as a required pull request check, with the command under "The gate" above |
| Your own builder | Its instructions in `.claude/skills/build-behind-a-flag/build.md`, in place of the build step |
| Your own metrics | A command or tool in the "Release metrics" row of the project table |

## Use it in your repository

1. Copy `.claude/skills/`, `.claude/rules/feature-flags.md`, `.claude/settings.json`, `.mcp.json` and `scripts/release-metrics.mjs` into your repository.
2. Set `UNLEASH_BASE_URL` (the instance URL without `/api`), `UNLEASH_PAT` and `UNLEASH_PROJECT` in the environment Claude Code starts in. `.mcp.json` reads them; no secret is in a file.
3. Edit the table under "This project" in `.claude/rules/feature-flags.md`: how your code checks a flag, your check commands, your base branch, your production environment, your flag naming, your release template. The skills name none of these themselves, so the table is the only thing to change.
4. In `.claude/settings.json`, replace the check commands under `allow` with yours, and add `"Bash(node scripts/release-metrics.mjs *)"` so the validate skill can read the metrics without asking.

## Try it in Claude Code

Requires Node.js 22.13 or later.

```bash
npm install
cp .env.example .env        # instance URL, a personal access token, the project
set -a; source .env; set +a
claude
```

Three changes that take the three paths through the flag decision:

```
/build-behind-a-flag add an optional tip to checkout: an order may carry a tip amount, which is added to the receipt total and returned as a tip field
/build-behind-a-flag add a second volume discount tier: 20% off any line of ten or more
/build-behind-a-flag rename the round helper in checkout to roundToCents and add a doc comment to it
```

The first creates a flag. The second creates nothing, because that code is already behind `checkout-new-pricing`. The third needs no flag. `npm test` passes with no Unleash at all: every flag reads as off.

## Links

- [Unleash MCP server](https://docs.getunleash.io/integrate/mcp)
- [Unleash with Claude Code](https://docs.getunleash.io/integrate/claude-code)
- [Release templates](https://docs.getunleash.io/concepts/release-templates)
- [Impact metrics and safeguards](https://docs.getunleash.io/concepts/impact-metrics)
- [Change requests](https://docs.getunleash.io/concepts/change-requests)
