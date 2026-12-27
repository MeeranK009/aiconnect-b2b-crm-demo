import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeApp, createApp, listenApp } from './app.js';
import { loadConfig } from './config.js';

function resolvePublicDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const beside = join(here, 'public');
  if (existsSync(beside)) {
    return beside;
  }
  return join(here, '..', 'public');
}

const config = loadConfig();
const runtime = createApp({ config, publicDir: resolvePublicDir() });
await listenApp(runtime);

if (config.generatedWebhookSecret) {
  console.warn(
    'WEBHOOK_SECRET was unset. Generated a process-local secret for this demo run. Set WEBHOOK_SECRET in .env for a stable value.',
  );
}

console.log(`Aperture Systems demo on ${runtime.url}`);
console.log(`MCP Streamable HTTP: ${runtime.url}/api/mcp`);
console.log(`Mock CRM webhook:    ${runtime.url}/api/crm/webhook`);
console.log(`CRM adapter:         ${config.crmAdapter}`);

const shutdown = async () => {
  await closeApp(runtime);
  process.exit(0);
};
process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
