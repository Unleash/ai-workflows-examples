# Feature flags (Unleash)

Every production change must be reversible without a deploy. That means:

1. **Every change in behaviour goes behind a feature flag.** Behaviour is anything a caller can observe: responses, status codes, what gets stored, calls to other systems. Types, tests, docs and refactors that change nothing observable need no flag.
2. **Flag off must behave exactly like the base branch.** The flag-off path is the old code, untouched.
3. **Decide the flag before writing the code.** One flag per feature, not per pull request: a change that belongs to a feature whose flag exists and is still off in production is built behind that flag. Create a flag only when none covers the change.
4. **One way to check flags.** Use the flag check below. Do not import the Unleash SDK anywhere else.
5. **Test both paths**: flag off and flag on.
6. **You do not turn flags on.** New flags are off in every environment. Turning one on, anywhere, is a person's decision.
7. **A flag is temporary.** Once the change is fully released and kept, remove the flag from the code and archive it.

Use the Unleash MCP tools (`mcp__unleash__*`) for anything that touches flags.

**Reading whether a flag is on.** A flag is on in an environment only when inspecting it shows that environment's `state` as `enabled`. A release plan does not make it on: a plan left on a disabled environment still shows a milestone as active, and reaches nobody. Read `state` first, and the release plan only when the state is `enabled`.

## This project

The flag skills are written without project details. Where one says "the flag registry" or "the checks", it means the value in this table. To use the skills in another repository, change this table and leave the skills as they are.

| Name | In this project |
|---|---|
| Flag registry | `FLAGS` in `app/src/flags.ts`. Every flag the code reads has an entry there |
| Flag check | `flags.isEnabled(FLAGS.<key>, { userId })` |
| Flags in tests | `flagsWith([...])` in `app/test/checkout.test.ts` builds the flags for a test |
| Checks | `npm test` and `npm run typecheck` |
| Base branch | `main` |
| Production environment | `production` |
| Flag names | `<area>-<what-it-does>` in kebab-case, for example `checkout-new-pricing` |
| Unleash project | the value of `UNLEASH_PROJECT` (`echo $UNLEASH_PROJECT`; `default` if empty) |
| Release template | `Guarded progressive release` |
| Release metrics | `node scripts/release-metrics.mjs <flag> <environment> checkout_errors_total checkout_requests_total` prints the release plan's safeguards and those impact metrics from Unleash |

## Skills

| Skill | When | Who starts it |
|---|---|---|
| `/build-behind-a-flag` | Make a change so that it ships dark | You or a person |
| `/check-flag-coverage` | The gate: is every change in behaviour behind a flag that is off in production. Run it before you report any change as done | You or a person |
| `/release-a-flag` | Turn a merged and deployed change on through the release template, or roll it back | A person only |
| `/validate-a-release` | Judge a release on its metrics, then remove the flag once the change is kept | A person only |
| `/demo-workflow` | Demo only: the three above in one run on a local machine, with no person in the loop. The person who starts it has agreed to its flag changes in advance. Never for a system real users depend on | A person only |
