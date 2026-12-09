// Runs the application (the checkout service and its shop page) from a workspace directory, so the
// demo always shows the code Claude is working on.
// Started by demo/server.mjs with: node --import tsx app-runner.mjs <workspace> <port>
//
// Flags: the real Unleash SDK decides when UNLEASH_SDK_TOKEN is set, otherwise every flag is off.
// The demo can preview a flag as on; the preview arrives as a message from demo/server.mjs.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [workspace, port] = process.argv.slice(2);
const load = (file) => import(pathToFileURL(path.join(workspace, file)).href);

const { createApp } = await load('app/src/app.ts');
const { createFlags, FLAGS } = await load('app/src/flags.ts');

const real = createFlags({ baseUrl: process.env.UNLEASH_BASE_URL, sdkToken: process.env.UNLEASH_SDK_TOKEN });
let preview = {};

const flags = {
  isEnabled: (flag, context) => (typeof preview[flag] === 'boolean' ? preview[flag] : real.isEnabled(flag, context)),
  stop: () => real.stop(),
};

process.on('message', (message) => {
  if (message?.preview) preview = message.preview;
});

const server = createApp(flags).listen(Number(port), '127.0.0.1', () => {
  process.send?.({ ready: true, flags: Object.values(FLAGS), liveFromUnleash: Boolean(process.env.UNLEASH_SDK_TOKEN) });
});

process.on('SIGTERM', () => {
  server.close();
  flags.stop();
  process.exit(0);
});
