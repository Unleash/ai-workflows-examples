import { createApp } from './app.ts';
import { createFlags } from './flags.ts';

const flags = createFlags({ baseUrl: process.env.UNLEASH_BASE_URL, sdkToken: process.env.UNLEASH_SDK_TOKEN });
const port = Number(process.env.PORT ?? 3000);

const server = createApp(flags).listen(port, () => {
  console.log(`checkout-service on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    flags.stop();
    process.exit(0);
  });
}
