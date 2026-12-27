# AI Connect B2B sales desk and CRM lead handoff

A standalone demo of a B2B catalog, a TensorPass AI Connect chat, and a signed CRM lead handoff. The visitor’s own AI account answers. The site pays nothing per answer and holds no model provider key.

This repository is a Solutions Engineer walkthrough of AI Connect Web Components, Streamable HTTP MCP, visitor tool approval, and an HMAC-signed, idempotent webhook into a mock CRM.

## What it shows

- A synthetic Aperture Systems catalog: six enterprise integration products with pricing, specs, and deployment notes.
- `<aiconnect-chat>` wired to a local MCP server at `/api/mcp`.
- Read-only tools `search_catalog` and `get_product_details`.
- `submit_sales_lead`, which writes only after the visitor approves the AI Connect card (`approval="ask"` plus an `ask` rule).
- An HMAC-SHA256 webhook (`X-Webhook-Signature`, `X-Webhook-Timestamp`, `Idempotency-Key`) into a mock CRM receiver.
- A live Mock CRM inbox with HMAC status, idempotency key, and delivery log.

The Salesforce adapter is optional, typed, and **not live-tested against a real Salesforce org**.

## Integration

```mermaid
sequenceDiagram
    participant Visitor
    participant Page as Storefront + aiconnect-chat
    participant Wallet as AI Wallet / web account
    participant MCP as Streamable HTTP MCP
    participant CRM as Mock CRM webhook

    Visitor->>Page: Ask about a product or request follow-up
    Page->>MCP: initialize, tools/list
    Page->>Wallet: chat(messages, tools)
    Wallet-->>Page: tool call search_catalog / get_product_details
    Page->>MCP: tools/call (read-only, no card)
    MCP-->>Page: catalog JSON
    Wallet-->>Page: tool call submit_sales_lead
    Page->>Visitor: approval card
    alt Visitor declines
        Page-->>Wallet: tool error, lead not submitted
    else Visitor approves
        Page->>MCP: tools/call submit_sales_lead
        MCP->>CRM: HMAC-SHA256 signed webhook
        CRM->>CRM: verify signature, timestamp, Idempotency-Key
        CRM-->>Page: accepted or deduplicated
        Page-->>Visitor: inbox updates over SSE
    end
```

AI Connect approval runs in the visitor’s page. A declined card never calls the MCP tool, so no webhook is sent. The MCP server still validates every argument, because a script can call `/api/mcp` directly.

## Quickstart

```bash
npm install
cp .env.example .env
npm test
npm run dev
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787).

Other scripts:

```bash
npm run typecheck
npm run build
npm start
```

`npm start` serves the compiled app from `dist/`.

## Environment

| Variable | Purpose |
| --- | --- |
| `PORT` / `HOST` | Bind address. Default `8787` / `127.0.0.1`. |
| `WEBHOOK_SECRET` | HMAC secret shared by the MCP tool and the CRM receiver. If unset, the process generates a local secret and warns. |
| `WEBHOOK_REPLAY_WINDOW_SECONDS` | Timestamp window. Default `300`. |
| `CRM_ADAPTER` | `mock` (default) or `salesforce`. |
| `CRM_WEBHOOK_URL` | Optional override. Defaults to this process’s `/api/crm/webhook`. |
| `ALLOWED_ORIGIN` | Comma-separated origins allowed to call `/api/mcp` from another site, or `*`. Empty when the page and MCP share an origin. |
| `TENSORPASS_SITE_KEY` | Optional public `tpk_...` key. Enables free answers and Sign in with TensorPass. Not a secret. |
| `SALESFORCE_INSTANCE_URL` | Salesforce instance URL for the optional adapter. |
| `SALESFORCE_ACCESS_TOKEN` | Salesforce access token. Never commit this. |
| `SALESFORCE_API_VERSION` | Default `v59.0`. |

Copy `.env.example` to `.env`. Do not put real tokens in git.

## AI Connect wiring

The page loads the published Web Components build and uses documented attributes only:

```html
<script src="https://cdn.jsdelivr.net/npm/@tensorpass/aiconnect-elements@0.1.27/dist/aiconnect-elements.js"
  data-site-key="" defer></script>
<aiconnect-chat variant="inline" mcp="/api/mcp" approval="ask"
  heading="Aperture sales assistant"
  tool-labels='{"search_catalog":"Searching the catalog","submit_sales_lead":"Submitting a sales lead"}'>
</aiconnect-chat>
```

A policy with rules is set on the element’s `approval` property, which is the documented way to pass `{ tool, effect }` rules:

```js
document.querySelector('#sales-chat').approval = {
  mode: 'ask',
  rules: [{ tool: 'submit_sales_lead', effect: 'ask' }],
};
```

`search_catalog` and `get_product_details` carry `annotations.readOnlyHint: true`, so Ask mode runs them without a card. `submit_sales_lead` is not read-only, so the visitor sees Approve / Decline.

The MCP server follows the official `examples/web-components` pattern:

- Stateless `StreamableHTTPServerTransport` (`sessionIdGenerator: undefined`)
- CORS preflight `204`, `Access-Control-Allow-Origin`, requested headers echoed, `mcp-session-id` exposed
- Foreign origins refused with `403` unless `ALLOWED_ORIGIN` names them
- Discovery at `/mcp/server-card` and `/.well-known/ai-catalog.json`, linked from the page with `<link rel="mcp">`

To try the live chat, install [AI Wallet](https://chromewebstore.google.com/detail/ai-wallet/gkmgamdkmlidbjfmheeghkcjdofdafge) or sign in to OpenRouter from the chat. A site key is optional for this local demo.

## CRM handoff

When `submit_sales_lead` runs, the MCP server POSTs JSON to the CRM webhook with:

- `X-Webhook-Signature: sha256=<hex>` over `` `${timestamp}.${body}` ``
- `X-Webhook-Timestamp` as Unix seconds
- `Idempotency-Key`

The receiver:

1. Verifies the signature with `crypto.timingSafeEqual`
2. Rejects a missing, bad, or stale timestamp with `401`
3. Returns `200` `{ "status": "deduplicated" }` for a repeated `Idempotency-Key` and does not create a second lead
4. Persists the lead in memory and pushes the inbox over `/api/crm/events`

`CrmAdapter` has two implementations:

- `MockCrmAdapter` — default, no external credentials
- `SalesforceSandboxAdapter` — opt-in via `CRM_ADAPTER=salesforce` and the Salesforce env vars. It POSTs a Lead to `/services/data/{version}/sobjects/Lead`. This path is **not live-tested** against a real Salesforce org.

## Five-minute Solutions Engineer demo

1. `npm install && npm run dev`, then open `http://127.0.0.1:8787` in a top-level tab.
2. Point at the catalog. Ask: “Which product fits a NetSuite invoice sync?” The chat should call `search_catalog` and `get_product_details` with no approval card.
3. Ask: “Have sales follow up. I am Priya Shah, priya@northwind.example, Northwind Traders, interested in Relay.” The chat should collect any missing fields, then show an approval card for `submit_sales_lead`.
4. Click **Decline**. The inbox stays empty. The delivery log stays empty.
5. Ask again and click **Approve**. The inbox shows the lead, HMAC verified, and the idempotency key.
6. Click **Replay last delivery**. The log records `deduplicated`. The lead count stays `1`.
7. Optional: `curl` a tampered webhook and show `401`. Optional talking point: swap `CRM_ADAPTER=salesforce` only with sandbox credentials; that adapter is untested here.

## Tests

`npm test` covers:

- MCP initialize, tool listing, and catalog lookup
- Declined approval: no webhook, zero CRM leads
- HMAC success, tampered body, bad signature, stale timestamp
- Idempotent duplicate delivery
- CORS headers for AI Connect browser requests

## License

Apache-2.0. See [LICENSE](LICENSE).

TensorPass, AI Connect, and AI Wallet are trademarks of TensorPass. This demo is an independent integration sample.
