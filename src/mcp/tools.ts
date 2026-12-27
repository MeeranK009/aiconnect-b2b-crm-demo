import { CATALOG, catalogFamilies, getProduct, searchCatalog, type CatalogProduct } from '../catalog.js';
import type { SalesLeadInput } from '../crm/types.js';

export const SEARCH_CATALOG = 'search_catalog';
export const GET_PRODUCT_DETAILS = 'get_product_details';
export const SUBMIT_SALES_LEAD = 'submit_sales_lead';
export const IDEMPOTENCY_KEY_META = 'app.tensorpass/idempotencyKey';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const SALES_TOOLS = [
  {
    name: SEARCH_CATALOG,
    title: 'Search catalog',
    description:
      'Find Aperture Systems products by keyword, family, or maximum starting price. With no arguments it lists every product.',
    inputSchema: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Words from a product name, family, spec, or use case. Leave out to list the catalog.',
        },
        family: {
          type: 'string',
          enum: catalogFamilies(),
          description: 'Exact product family. Leave out for any family.',
        },
        maxStartingPriceUsd: {
          type: 'number',
          description: 'Highest starting monthly price in USD. Leave out for any price.',
        },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: GET_PRODUCT_DETAILS,
    title: 'Get product details',
    description:
      'Return pricing, specs, and deployment notes for one catalog product. Pass the product id from search_catalog.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          enum: CATALOG.map((product) => product.id),
          description: 'Catalog product id, such as relay-ipaas.',
        },
      },
      required: ['id'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: SUBMIT_SALES_LEAD,
    title: 'Submit sales lead',
    description:
      'Submit a visitor-approved sales lead to the CRM. Collect name, work email, company, product interest, and notes first. This writes data and must not run until the visitor approves the card.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Visitor full name.' },
        email: { type: 'string', description: 'Visitor work email.' },
        company: { type: 'string', description: 'Visitor company.' },
        productInterest: {
          type: 'string',
          description: 'Product id or product name the visitor asked about.',
        },
        notes: { type: 'string', description: 'Short summary of the conversation and requirements.' },
        idempotencyKey: {
          type: 'string',
          description: 'Optional idempotency key. Reuse the same key only when retrying the same lead.',
        },
      },
      required: ['name', 'email', 'company', 'productInterest', 'notes'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined | { error: string } {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number === 'number' && Number.isFinite(number)) {
    return number;
  }
  return { error: `Expected a number, got ${JSON.stringify(value)}.` };
}

export function runSearchCatalog(args: Record<string, unknown>): { products: CatalogProduct[] } | { error: string } {
  const price = asNumber(args.maxStartingPriceUsd);
  if (price && typeof price === 'object') {
    return price;
  }
  return {
    products: searchCatalog({
      q: asString(args.q),
      family: asString(args.family),
      maxStartingPriceUsd: typeof price === 'number' ? price : undefined,
    }),
  };
}

export function runGetProductDetails(
  args: Record<string, unknown>,
): { product: CatalogProduct } | { error: string } {
  const id = asString(args.id)?.trim();
  if (!id) {
    return { error: 'id is required. Use a product id from search_catalog.' };
  }
  const product = getProduct(id) ?? CATALOG.find((item) => item.name.toLowerCase() === id.toLowerCase());
  if (!product) {
    return { error: `No product matches ${JSON.stringify(id)}.` };
  }
  return { product };
}

export function parseSalesLead(args: Record<string, unknown>): SalesLeadInput | { error: string } {
  const name = asString(args.name)?.trim() ?? '';
  const email = asString(args.email)?.trim() ?? '';
  const company = asString(args.company)?.trim() ?? '';
  const productInterest = asString(args.productInterest)?.trim() ?? '';
  const notes = asString(args.notes)?.trim() ?? '';
  const idempotencyKey = asString(args.idempotencyKey)?.trim();
  if (!name || !email || !company || !productInterest || !notes) {
    return { error: 'name, email, company, productInterest, and notes are required.' };
  }
  if (!EMAIL.test(email)) {
    return { error: 'email must be a valid address.' };
  }
  if (name.length > 120 || email.length > 200 || company.length > 160 || productInterest.length > 120 || notes.length > 2000) {
    return { error: 'One or more lead fields exceed the allowed length.' };
  }
  if (idempotencyKey && idempotencyKey.length > 120) {
    return { error: 'idempotencyKey is too long.' };
  }
  return {
    name,
    email,
    company,
    productInterest,
    notes,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  };
}

export function idempotencyKeyFromCall(
  args: Record<string, unknown>,
  meta: Record<string, unknown> | undefined,
): string | undefined {
  const fromArgs = asString(args.idempotencyKey)?.trim();
  if (fromArgs) {
    return fromArgs;
  }
  const fromMeta = meta?.[IDEMPOTENCY_KEY_META];
  return typeof fromMeta === 'string' && fromMeta.trim() ? fromMeta.trim() : undefined;
}
