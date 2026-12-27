export interface CatalogProduct {
  id: string;
  name: string;
  family: string;
  tagline: string;
  summary: string;
  pricing: {
    model: string;
    startingAtUsd: number;
    billing: string;
    notes: string;
  };
  specs: string[];
  deployment: string[];
  idealFor: string[];
}

export const CATALOG: CatalogProduct[] = [
  {
    id: 'relay-ipaas',
    name: 'Aperture Relay',
    family: 'Integration platform',
    tagline: 'Governed iPaaS for ERP, CRM, and warehouse flows.',
    summary:
      'Relay is the integration backbone: visual and code-first pipelines, schema mapping, retries, and dead-letter queues across Salesforce, NetSuite, SAP, and custom APIs.',
    pricing: {
      model: 'platform subscription',
      startingAtUsd: 2400,
      billing: 'per month, billed annually',
      notes: 'Includes 2 production environments and 5 million task runs. Extra runs at $0.40 per thousand.',
    },
    specs: [
      '180+ managed connectors, including Salesforce, NetSuite, SAP S/4HANA, and Snowflake',
      'Exactly-once delivery with idempotency keys on every write step',
      'PrivateLink and static egress IPs on Enterprise',
      'SOC 2 Type II, ISO 27001, and customer-managed encryption keys',
    ],
    deployment: [
      'Multi-tenant cloud in us-east-1, eu-west-1, or ap-southeast-2',
      'Single-tenant VPC available with a 6-week onboarding',
      'Typical first production flow: 10 business days with a solutions engineer',
    ],
    idealFor: ['RevOps platforms', 'Order-to-cash modernization', 'Partner EDI replacement'],
  },
  {
    id: 'gate-api',
    name: 'Aperture Gate',
    family: 'API gateway',
    tagline: 'Policy, quota, and partner access in front of internal APIs.',
    summary:
      'Gate publishes internal services to customers and partners with OAuth clients, mTLS, request signing, and per-tenant rate limits, without rewriting the origin.',
    pricing: {
      model: 'gateway subscription',
      startingAtUsd: 1800,
      billing: 'per month, billed annually',
      notes: 'Includes 50 million requests. Burst capacity and WAF rules are Enterprise add-ons.',
    },
    specs: [
      'OAuth 2.1, mTLS, and HMAC request signing',
      'Per-tenant quotas, spike arrest, and payload size caps',
      'OpenAPI import with generated developer portal',
      'p99 added latency under 12 ms in-region',
    ],
    deployment: [
      'Edge PoPs in 11 regions, origin remains in the customer VPC',
      'Kubernetes sidecar or managed SaaS control plane',
      'Change windows supported for regulated industries',
    ],
    idealFor: ['Partner API programs', 'Mobile backends', 'Regulated data planes'],
  },
  {
    id: 'identity-cloud',
    name: 'Aperture Identity',
    family: 'Workforce and customer IAM',
    tagline: 'SSO, SCIM, and delegated admin for B2B tenants.',
    summary:
      'Identity gives each customer tenant its own IdP connection, SCIM directory, and admin roles, so a SaaS product can sell into enterprises without a six-month SSO project.',
    pricing: {
      model: 'per active enterprise connection',
      startingAtUsd: 120,
      billing: 'per connection per month',
      notes: 'SSO + SCIM bundle. Volume pricing starts at 40 connections. Workforce SSO is quoted separately.',
    },
    specs: [
      'SAML 2.0 and OIDC with per-tenant IdP metadata',
      'SCIM 2.0 users and groups, including nested group mapping',
      'Just-in-time provisioning and domain capture',
      'Audit log export to SIEM over signed webhooks',
    ],
    deployment: [
      'Hosted control plane; no customer-side agents',
      'Custom domain and branded login in one DNS change',
      'Sandbox tenant included for IdP certification',
    ],
    idealFor: ['B2B SaaS moving upmarket', 'Customer admin portals', 'MSP multi-tenant products'],
  },
  {
    id: 'ledger-sync',
    name: 'Aperture Ledger',
    family: 'ERP connectors',
    tagline: 'Bi-directional finance objects with reconciliation.',
    summary:
      'Ledger keeps invoices, payments, credit notes, and chart-of-accounts mappings aligned between the product ledger and NetSuite, Sage Intacct, or Dynamics 365 Finance.',
    pricing: {
      model: 'connector subscription',
      startingAtUsd: 3200,
      billing: 'per ERP instance per month',
      notes: 'Includes one sandbox and one production company file. Additional subsidiaries are $400 each.',
    },
    specs: [
      'Canonical invoice, payment, and customer objects',
      'Nightly reconciliation report with unmatched residuals',
      'Tax code and currency mapping tables',
      'Replay of failed postings without duplicate GL entries',
    ],
    deployment: [
      'SaaS connector with customer-provided ERP credentials in a vault',
      'Optional on-prem agent for air-gapped finance networks',
      'Finance UAT pack with 40 seeded scenarios',
    ],
    idealFor: ['Usage-based billing', 'Marketplace payouts', 'Multi-subsidiary finance teams'],
  },
  {
    id: 'watch-obs',
    name: 'Aperture Watch',
    family: 'Integration observability',
    tagline: 'Trace every sync, webhook, and partner call.',
    summary:
      'Watch correlates pipeline runs, webhook deliveries, and API gateway hops into one timeline, with payload redaction and replay for failed hops.',
    pricing: {
      model: 'observability subscription',
      startingAtUsd: 900,
      billing: 'per month, billed annually',
      notes: 'Includes 30-day retention and 20 million events. 13-month retention is an add-on.',
    },
    specs: [
      'OpenTelemetry ingest plus native Relay and Gate traces',
      'PII redaction rules evaluated before storage',
      'SLO burn alerts to Slack, PagerDuty, or email',
      'One-click replay of a failed webhook with the original idempotency key',
    ],
    deployment: [
      'SaaS with regional data residency',
      'Private ingest endpoint for VPC-only producers',
      'Read-only auditor role for customer security reviews',
    ],
    idealFor: ['Integration CoEs', 'On-call platform teams', 'Customer-facing status pages'],
  },
  {
    id: 'vault-sign',
    name: 'Aperture Vault',
    family: 'Secrets and signed webhooks',
    tagline: 'Rotate secrets and verify every outbound event.',
    summary:
      'Vault stores connector credentials, signs outbound webhooks with HMAC-SHA256, and enforces timestamp windows so a partner CRM can trust lead handoff events.',
    pricing: {
      model: 'security subscription',
      startingAtUsd: 650,
      billing: 'per month, billed annually',
      notes: 'Includes 50 secrets, 2 signing keys, and 1 million signed deliveries.',
    },
    specs: [
      'HMAC-SHA256 signatures with timestamp replay protection',
      'Automatic key rotation with dual-verify windows',
      'Envelope encryption backed by AWS KMS, GCP KMS, or Azure Key Vault',
      'Delivery receipts with idempotency keys and attempt history',
    ],
    deployment: [
      'SaaS control plane; signing can run in the customer VPC',
      'HSM-backed keys on Enterprise',
      'Break-glass recovery with dual control',
    ],
    idealFor: ['CRM lead handoff', 'Partner webhook programs', 'Credential sprawl clean-up'],
  },
];

export const PRODUCT_IDS = CATALOG.map((product) => product.id);

export function getProduct(id: string): CatalogProduct | undefined {
  return CATALOG.find((product) => product.id === id);
}

export function searchCatalog(query: {
  q?: string;
  family?: string;
  maxStartingPriceUsd?: number;
}): CatalogProduct[] {
  const needle = query.q?.trim().toLowerCase();
  const family = query.family?.trim().toLowerCase();
  return CATALOG.filter((product) => {
    if (family && product.family.toLowerCase() !== family) {
      return false;
    }
    if (
      query.maxStartingPriceUsd !== undefined &&
      product.pricing.startingAtUsd > query.maxStartingPriceUsd
    ) {
      return false;
    }
    if (!needle) {
      return true;
    }
    const haystack = [
      product.id,
      product.name,
      product.family,
      product.tagline,
      product.summary,
      ...product.specs,
      ...product.idealFor,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export function catalogFamilies(): string[] {
  return [...new Set(CATALOG.map((product) => product.family))].sort();
}
