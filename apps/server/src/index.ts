import { buildApp } from './app.js';
import { config, ensureDirs } from './config.js';
import { openDb } from './db/index.js';
import { startScheduler } from './scheduler/index.js';
import { startTailscaleDetection } from './lib/tailscale.js';

ensureDirs();
const db = openDb(config.dbPath);
const { app, ctx } = await buildApp(db, { logDir: config.dataDir });
const stopScheduler = config.schedulerEnabled ? startScheduler(ctx) : () => {};
const stopTailscale = startTailscaleDetection(app.log);

// Without these a crash only reaches `docker logs`; hub.log (and the in-app log view) should say why.
process.on('unhandledRejection', (err) => app.log.error({ err }, 'unhandled promise rejection'));
process.on('uncaughtException', (err) => {
  app.log.fatal({ err }, 'uncaught exception, exiting');
  process.exit(1);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    stopScheduler();
    stopTailscale();
    await app.close();
    process.exit(0);
  });
}

await app.listen({ port: config.port, host: config.host });
if (config.authDisabled) app.log.warn('AUTH_DISABLED=true — the web UI is open to anyone on the network');
