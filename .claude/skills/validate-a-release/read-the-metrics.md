# Read the metrics

This step is yours. What tells you a change worked is in your own data, so replace or extend this file with where to read it: your observability tool, your analytics, an MCP server for either.

Whatever replaces it has to give readings the verdict can stand on: numbers with a label and where each came from, for the flag and the environment.

## What to do

Run each command listed under **release metrics**, with the flag and the environment. Keep the numbers and where each came from. A command that fails or returns nothing is "no data", not a good reading.

Out of the box that row holds one command, which reads Unleash: the release plan's safeguards and the impact metrics you name.
