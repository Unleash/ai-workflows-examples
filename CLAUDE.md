# Fernhill Coffee: a shop and its checkout service

The application is the `app/` folder. Express + TypeScript. `npm test`, `npm run typecheck`, `npm run dev`.

- `app/src/`: the service. It prices orders (`POST /checkout`) and serves the shop's page.
- `app/shop/`: the shop's page, plain HTML, CSS and JavaScript with no build step. It never reads feature flags. Anything on the page that depends on a flag gets its data from a route in `app/src/` that checks the flag, and the page shows what the route returns (when the flag is off the route answers as it did before, and the page shows nothing new).
- `app/test/`: the tests.

Everything outside `app/` is not the application: do not change it when building a feature.

The feature flag rules are in `.claude/rules/feature-flags.md`. The table under "This project" in that file is the only place with project details: the skills under `.claude/skills/` read it and name no file, command or branch themselves. Keep it that way when editing a skill.

Each use-case skill keeps one step in its own file beside `SKILL.md`: the step a reader replaces with their own (`build.md`, `confirm-it-is-deployed.md`, `read-the-metrics.md`). The Unleash steps stay in `SKILL.md`.
