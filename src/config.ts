import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type CrmAdapterName = 'mock' | 'salesforce';

export interface SalesforceConfig {
  instanceUrl: string;
  accessToken: string;
  apiVersion: string;
}

export interface AppConfig {
  port: number;
  host: string;
  webhookSecret: string;
  webhookReplayWindowSeconds: number;
  crmAdapter: CrmAdapterName;
  crmWebhookUrl: string | undefined;
  allowedOrigin: string;
  tensorpassSiteKey: string | undefined;
  salesforce: SalesforceConfig | undefined;
  generatedWebhookSecret: boolean;
}

function readDotEnv(path: string): void {
  if (!existsSync(path)) {
    return;
  }
  const text = readFileSync(path, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eq = line.indexOf('=');
    if (eq <= 0) {
      continue;
    }
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function requiredForSalesforce(): SalesforceConfig | undefined {
  const instanceUrl = optional('SALESFORCE_INSTANCE_URL');
  const accessToken = optional('SALESFORCE_ACCESS_TOKEN');
  if (!instanceUrl && !accessToken) {
    return undefined;
  }
  if (!instanceUrl || !accessToken) {
    throw new Error(
      'Salesforce adapter needs both SALESFORCE_INSTANCE_URL and SALESFORCE_ACCESS_TOKEN.',
    );
  }
  return {
    instanceUrl: instanceUrl.replace(/\/$/, ''),
    accessToken,
    apiVersion: optional('SALESFORCE_API_VERSION') ?? 'v59.0',
  };
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  readDotEnv(resolve(process.cwd(), '.env'));

  const adapterRaw = (overrides.crmAdapter ?? optional('CRM_ADAPTER') ?? 'mock').toLowerCase();
  if (adapterRaw !== 'mock' && adapterRaw !== 'salesforce') {
    throw new Error(`CRM_ADAPTER must be "mock" or "salesforce", not ${adapterRaw}.`);
  }

  const salesforce = overrides.salesforce ?? requiredForSalesforce();
  if (adapterRaw === 'salesforce' && !salesforce) {
    throw new Error(
      'CRM_ADAPTER=salesforce requires SALESFORCE_INSTANCE_URL and SALESFORCE_ACCESS_TOKEN.',
    );
  }

  let webhookSecret = overrides.webhookSecret ?? optional('WEBHOOK_SECRET') ?? '';
  let generatedWebhookSecret = false;
  if (!webhookSecret) {
    webhookSecret = randomBytes(32).toString('hex');
    generatedWebhookSecret = true;
  }

  const port = overrides.port ?? Number(optional('PORT') ?? '8787');
  if (!Number.isInteger(port) || port < 0) {
    throw new Error(`PORT must be a non-negative integer, not ${String(process.env.PORT)}.`);
  }

  return {
    port,
    host: overrides.host ?? optional('HOST') ?? '127.0.0.1',
    webhookSecret,
    webhookReplayWindowSeconds:
      overrides.webhookReplayWindowSeconds ??
      Number(optional('WEBHOOK_REPLAY_WINDOW_SECONDS') ?? '300'),
    crmAdapter: adapterRaw,
    crmWebhookUrl: overrides.crmWebhookUrl ?? optional('CRM_WEBHOOK_URL'),
    allowedOrigin: overrides.allowedOrigin ?? optional('ALLOWED_ORIGIN') ?? '',
    tensorpassSiteKey: overrides.tensorpassSiteKey ?? optional('TENSORPASS_SITE_KEY'),
    salesforce,
    generatedWebhookSecret: overrides.generatedWebhookSecret ?? generatedWebhookSecret,
  };
}
