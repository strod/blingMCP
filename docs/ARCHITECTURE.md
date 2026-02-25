# Bling MCP Server — Architecture Blueprint

## 1. High-Level Decisions

### Build-Time Generation + Runtime Dispatch (Hybrid)

Tool **schemas** (names, descriptions, Zod input schemas, action registries) are generated from the OpenAPI spec at build time by `scripts/generate-tools.ts` and committed. Actual **HTTP execution** is handled by a single generic dispatcher that reads the action registry at runtime.

Why: auditable tool definitions in version control, single execution path, no 254 hand-coded handler functions, fast startup.

### 18 Domain-Consolidated Tools (not 254 individual tools)

254 tools overwhelms an LLM context window. 47 is still noisy. We consolidate into **18 business-domain tools** where each accepts an `action` enum + parameters.

| Tool Name | Bling Resource Groups Covered | ~Endpoints |
|-----------|-------------------------------|------------|
| `bling_produtos` | Produtos, Estruturas, Fornecedores, Lojas, Lotes, Lancamentos, Variacoes | 52 |
| `bling_pedidos_vendas` | Pedidos - Vendas | 14 |
| `bling_pedidos_compras` | Pedidos - Compras | 10 |
| `bling_contatos` | Contatos, Contatos-Tipos | 11 |
| `bling_financeiro` | Contas a Pagar, Contas a Receber, Caixas e Bancos, Borderos, Contas Contabeis | 23 |
| `bling_nfe` | Notas Fiscais Eletronicas | 11 |
| `bling_nfce` | Notas Fiscais de Consumidor | 10 |
| `bling_nfse` | Notas Fiscais de Servico | 8 |
| `bling_estoque` | Estoques, Depositos | 7 |
| `bling_logistica` | Logisticas, Etiquetas, Objetos, Remessas, Servicos | 20 |
| `bling_anuncios` | Anuncios, Anuncios-Categorias, Canais de Venda | 12 |
| `bling_categorias` | Categorias-Lojas, Categorias-Produtos, Categorias-ReceitasDespesas | 16 |
| `bling_producao` | Ordens de Producao, Grupos de Produtos | 13 |
| `bling_fiscal` | Naturezas de Operacoes, Situacoes, Situacoes-Modulos, Situacoes-Transicoes | 14 |
| `bling_pagamentos` | Formas de Pagamentos | 7 |
| `bling_propostas` | Propostas Comerciais, Contratos | 12 |
| `bling_empresa` | Empresas, Usuarios, Vendedores, Notificacoes | 9 |
| `bling_config` | Campos Customizados, Homologacao | 13 |
| `bling_auth` | OAuth flow management (MCP-specific, not an API group) | — |

Each tool's input is:
```
action: enum of available actions (e.g. "list", "get", "create", "update", "delete", ...)
+ path params (idProduto, idPedidoVenda, etc.) — optional, required per action
+ query params (pagina, limite, pesquisa, dates, etc.) — optional
+ body: Record<string, unknown> — for create/update actions
+ autoPage: boolean — fetch all pages automatically
```

### Out-of-Band OAuth with Local Callback Server

The `bling_auth` tool spawns a temporary HTTP server on `localhost:9876` for the OAuth callback. Tokens are stored encrypted on disk at `~/.bling-mcp/tokens.enc`.

---

## 2. Project Structure

```
blingMCP/
├── docs/
│   ├── bling-openapi.json            # Bling API v3 OpenAPI 3.0 spec (source of truth)
│   ├── BLING_API_CONTEXT.md          # Complete API context documentation
│   └── ARCHITECTURE.md               # This file
│
├── scripts/
│   └── generate-tools.ts             # Build-time: OpenAPI → tool definitions + action registry
│
├── src/
│   ├── index.ts                      # Entry point: picks stdio or HTTP transport
│   ├── server.ts                     # McpServer bootstrap, wires all components
│   ├── config.ts                     # Env var loading + Zod validation
│   │
│   ├── auth/
│   │   ├── oauth-manager.ts          # OAuth flow, token lifecycle, refresh
│   │   ├── token-store.ts            # AES-256-GCM encrypted token persistence
│   │   ├── callback-server.ts        # Temporary localhost HTTP server for OAuth callback
│   │   └── types.ts                  # TokenSet, OAuthConfig interfaces
│   │
│   ├── http/
│   │   ├── bling-client.ts           # Axios-based HTTP client with interceptor chain
│   │   ├── rate-limiter.ts           # Token bucket (3 req/sec) + daily counter (120K/day)
│   │   ├── retry.ts                  # Exponential backoff with jitter for 429/5xx
│   │   └── error-mapper.ts           # Bling error → MCP error content translation
│   │
│   ├── openapi/
│   │   ├── spec-loader.ts            # Loads + dereferences bling-openapi.json (once at startup)
│   │   ├── schema-resolver.ts        # Resolves $ref chains and allOf compositions
│   │   └── types.ts                  # Typed OpenAPI 3.0 interfaces
│   │
│   ├── tools/
│   │   ├── generated/
│   │   │   └── tool-definitions.ts   # AUTO-GENERATED — action registries + Zod schemas
│   │   ├── dispatcher.ts             # Generic tool call → HTTP request mapper
│   │   ├── pagination.ts             # Auto-pagination helper
│   │   └── tool-registry.ts          # Registers all 19 tools with McpServer
│   │
│   ├── transport/
│   │   ├── stdio.ts                  # StdioServerTransport setup
│   │   └── http-sse.ts              # StreamableHTTPServerTransport + Express setup
│   │
│   └── webhooks/
│       ├── webhook-server.ts         # Express webhook receiver (HTTP mode only)
│       └── signature-validator.ts    # HMAC-SHA256 validation middleware
│
├── tests/
│   ├── unit/
│   │   ├── auth/
│   │   │   ├── oauth-manager.test.ts
│   │   │   └── token-store.test.ts
│   │   ├── http/
│   │   │   ├── rate-limiter.test.ts
│   │   │   └── error-mapper.test.ts
│   │   └── tools/
│   │       └── dispatcher.test.ts
│   ├── integration/
│   │   ├── tools-produtos.test.ts
│   │   ├── tools-pedidos.test.ts
│   │   └── tools-financeiro.test.ts
│   └── fixtures/
│       ├── mock-token.json
│       └── mock-responses/
│
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## 3. Technology Stack

| Package | Version | Role |
|---------|---------|------|
| `@modelcontextprotocol/sdk` | ^1.5 | MCP server, transports (stdio + HTTP/SSE) |
| `typescript` | ^5.5 | Language, strict mode |
| `axios` | ^1.7 | HTTP client with interceptor support |
| `express` | ^4.19 | HTTP/SSE transport host + webhook receiver |
| `bottleneck` | ^2.19 | Token bucket rate limiter (3 req/sec) |
| `node-cache` | ^5.1 | In-process daily request counter |
| `jsonwebtoken` | ^9.0 | JWT decode for expiry check |
| `@apidevtools/json-schema-ref-parser` | ^11 | Dereference $ref chains in OpenAPI spec |
| `zod` | ^3.23 | Runtime input validation |
| `zod-to-json-schema` | ^3.23 | Zod → JSON Schema for MCP tool definitions |
| `node-forge` | ^1.3 | AES-256-GCM encryption for token storage |
| `openapi-types` | ^12.1 | TypeScript types for OpenAPI 3.0 |
| `tsup` | ^8 | Bundler for production builds |
| `tsx` | ^4 | Run TypeScript for dev + scripts |
| `vitest` | ^2 | Test runner (ESM-native) |
| `msw` | ^2 | HTTP-level integration test mocks |

---

## 4. Core Architecture: Interceptor Chain

```
Request Flow:
  ToolDispatcher → BlingClient.request()
    → [AuthInterceptor] → OAuthManager.getValidAccessToken() → set Bearer header
    → [RateLimitInterceptor] → BlingRateLimiter.acquire() → blocks until slot available
    → Axios → HTTPS → Bling API

Response Flow:
  Bling API → HTTPS → Axios
    → [RetryInterceptor] → 429/5xx: exponential backoff, retry up to 3x
    → [ErrorMapperInterceptor] → Bling error body → BlingApiError
    → BlingClient → ToolDispatcher → MCP SDK → Client
```

---

## 5. Auth Module Design

### OAuthManager (`src/auth/oauth-manager.ts`)

```typescript
class OAuthManager {
  async startAuthFlow(): Promise<{ url: string; state: string }>
  async exchangeCode(code: string, state: string): Promise<TokenSet>
  async getValidAccessToken(): Promise<string>   // Called before every API request
  async revokeTokens(): Promise<void>
  async isAuthenticated(): Promise<boolean>
}
```

- `getValidAccessToken()` is the single call site — loads from store, checks JWT `exp`, refreshes if `exp - now < 300s`
- Token refresh is serialized (Promise mutex) — concurrent tool calls share one refresh
- All `/oauth/token` requests include `enable-jwt: 1` header
- Separate rate limiter for `/oauth/token`: max 1 call per 3 seconds

### TokenStore (`src/auth/token-store.ts`)

- Path: `~/.bling-mcp/tokens.enc`
- Encryption: AES-256-GCM, key derived via PBKDF2 from `BLING_TOKEN_ENCRYPTION_KEY`
- File permissions: `0600` (owner read/write only)
- Stores: `{ access_token, refresh_token, expires_at, scope }`

### CallbackServer (`src/auth/callback-server.ts`)

- Temporary HTTP server on `localhost:{BLING_OAUTH_CALLBACK_PORT}` (default 9876)
- Listens for one callback at `/oauth/callback`, extracts `code` and `state`
- Auto-closes after receiving callback or 5-minute timeout

---

## 6. HTTP Client Design

### Rate Limiter (`src/http/rate-limiter.ts`)

```typescript
class BlingRateLimiter {
  // Bottleneck: minTime=334ms, maxConcurrent=1 → max 3 req/sec
  // DailyCounter: resets at midnight BRT, rejects at BLING_DAILY_REQUEST_BUDGET
  async acquire(): Promise<void>
  getDailyUsage(): { used: number; remaining: number; resetAt: Date }
}
```

Under concurrent MCP tool calls, requests queue up rather than burst. This is intentional — slow and reliable beats fast and IP-blocked for 10 minutes.

### Retry Logic (`src/http/retry.ts`)

| Condition | Strategy |
|-----------|----------|
| HTTP 429 | Wait `Retry-After` header (default 1s), retry up to 3x |
| HTTP 5xx | Exponential backoff: 1s, 2s, 4s with jitter, up to 3x |
| Network error | Same as 5xx |
| HTTP 4xx (not 429) | No retry, map to error immediately |

### Error Mapper (`src/http/error-mapper.ts`)

Translates Bling's error JSON into user-friendly MCP tool content:

```typescript
// Input: { error: { type: "VALIDATION_ERROR", message: "...", description: "..." } }
// Output: { isError: true, content: [{ type: "text", text: "Error: ... \nHint: ..." }] }
```

Each error type gets an actionable hint:
- `invalid_token` → "Run bling_auth with action 'authorize' to re-authenticate."
- `TOO_MANY_REQUESTS` → "Rate limit hit. The server retries automatically."
- `VALIDATION_ERROR` → "Check field values and types in the request body."

---

## 7. OpenAPI-to-MCP Mapping Strategy

### Build-Time Generator (`scripts/generate-tools.ts`)

1. **Load** `docs/bling-openapi.json` and dereference all `$ref`s
2. **Flatten** all 254 endpoints: `{ path, method, tags, summary, parameters, requestBody, x-api-resource, x-api-action }`
3. **Group** by domain (static mapping: `x-api-resource` tag → domain tool name)
4. **Derive action keys** from `x-api-action`:

| `x-api-action` | Action Key |
|----------------|------------|
| `ObterMultiplos` | `list` |
| `Obter` | `get` |
| `Criar` | `create` |
| `Alterar` | `update` |
| `Remover` | `delete` |
| `AlterarSituacao` | `patch_status` |
| `Publicar` | `publish` |
| `Pausar` | `pause` |
| `LancarEstoque` | `post_stock` |
| `EstornarEstoque` | `reverse_stock` |
| `LancarContas` | `post_accounts` |
| `EstornarContas` | `reverse_accounts` |
| `Enviar` | `submit` |
| `Cancelar` | `cancel` |
| `Baixar` | `record_payment` |
| `GerarNFe` | `generate_nfe` |
| `GerarNFCe` | `generate_nfce` |

5. **Generate** `ActionDefinition` for each:
```typescript
interface ActionDefinition {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  pathTemplate: string;       // e.g. '/produtos/{idProduto}'
  pathParams: string[];       // e.g. ['idProduto']
  queryParams: string[];      // e.g. ['pagina', 'limite', 'pesquisa']
  hasBody: boolean;
  paginates: boolean;
  summary: string;
}
```

6. **Generate Zod schemas** per domain — union of all params across all actions in that domain
7. **Output** `src/tools/generated/tool-definitions.ts` (committed to repo)

### The `body` Parameter

Rather than generating 398 Zod schemas for request bodies, the `body` parameter accepts `Record<string, unknown>`. The tool description includes key field names for each action. This keeps tool definitions concise while remaining fully functional — the LLM has the API context doc for full body schemas.

---

## 8. Tool Dispatcher (`src/tools/dispatcher.ts`)

```typescript
class ToolDispatcher {
  async dispatch(domainTool: string, args: Record<string, unknown>): Promise<CallToolResult> {
    // 1. Look up ActionDefinition from generated registry
    // 2. Build URL path (substitute {param} placeholders)
    // 3. Separate path params, query params, body
    // 4. If autoPage=true, fetch all pages sequentially
    // 5. Execute via BlingClient
    // 6. Return JSON as MCP text content
  }
}
```

Auto-pagination: fetches pages sequentially (respecting rate limits), concatenates `data` arrays, stops when `data.length < limite`.

---

## 9. Transport Layer

### Stdio (default — Claude Desktop, CLI)

```json
// claude_desktop_config.json
{
  "mcpServers": {
    "bling": {
      "command": "node",
      "args": ["/path/to/blingMCP/dist/index.js"],
      "env": {
        "BLING_CLIENT_ID": "...",
        "BLING_CLIENT_SECRET": "...",
        "BLING_TOKEN_ENCRYPTION_KEY": "...",
        "BLING_MCP_TRANSPORT": "stdio"
      }
    }
  }
}
```

### HTTP/SSE (remote use, multi-session)

`BLING_MCP_TRANSPORT=http` starts an Express server with:
- `/mcp` — StreamableHTTPServerTransport (session-scoped)
- `/webhooks/bling` — Webhook receiver (only if `BLING_WEBHOOK_SECRET` is set)

---

## 10. Webhook Support (HTTP mode only)

- Express route at `/webhooks/bling`
- HMAC-SHA256 signature validation via `X-Bling-Signature-256` header
- Uses `crypto.timingSafeEqual` for constant-time comparison
- Must respond 2xx within 5 seconds
- Phase 1: log events. Phase 2: emit as MCP notifications

---

## 11. Configuration

```bash
# .env.example

# Required
BLING_CLIENT_ID=your_client_id
BLING_CLIENT_SECRET=your_client_secret
BLING_TOKEN_ENCRYPTION_KEY=random_32_char_key_minimum

# Transport: 'stdio' (default) or 'http'
BLING_MCP_TRANSPORT=stdio

# HTTP mode settings
PORT=3000
BLING_OAUTH_CALLBACK_PORT=9876
BLING_WEBHOOK_SECRET=your_webhook_secret

# Optional overrides
BLING_API_BASE_URL=https://api.bling.com.br/Api/v3
BLING_DAILY_REQUEST_BUDGET=115000
LOG_LEVEL=info
```

All config validated at startup via Zod schema — fails fast with clear error messages.

---

## 12. Testing Strategy

| Layer | Tool | Coverage Target |
|-------|------|----------------|
| Unit | vitest | Rate limiter, error mapper, token store, dispatcher path building |
| Integration | vitest + msw | Full tool calls against mock HTTP, auth flow |
| E2E | Manual | Real Bling account: create product → create order → check stock |

Key test cases:
- Rate limiter enforces 3 req/sec under concurrent load
- Token refresh fires when JWT expires within 5 minutes
- Encrypted token round-trip (save → load → decrypt)
- Dispatcher builds correct URLs for multi-param paths
- Auto-pagination stops when last page has < 100 items
- Error mapper produces actionable messages for each Bling error type

---

## 13. Build Sequence (Implementation Order)

| Phase | Deliverable | Components |
|-------|-------------|------------|
| **1. Foundation** | Project init + auth | package.json, tsconfig, config.ts, token-store, callback-server, oauth-manager |
| **2. HTTP Client** | API communication | rate-limiter, error-mapper, retry, bling-client |
| **3. Code Generation** | Tool definitions | spec-loader, schema-resolver, generate-tools.ts, generated/tool-definitions.ts |
| **4. Tool Dispatcher** | Tool execution | dispatcher, pagination, tool-registry |
| **5. MCP Server** | Working server | server.ts, index.ts, stdio transport, http-sse transport |
| **6. Webhooks** | Event receiver | signature-validator, webhook-server |
| **7. Polish** | Production-ready | Tests, README, .env.example, final build verification |

---

## 14. Security Checklist

- [ ] `client_secret` only transmitted to Bling's `/oauth/token` endpoint via Basic auth over HTTPS
- [ ] Token file permissions `0600` (owner only)
- [ ] Encryption key never logged, never transmitted
- [ ] OAuth `state` parameter exact-match validated
- [ ] Webhook signatures validated with `crypto.timingSafeEqual`
- [ ] All user inputs pass Zod validation before use
- [ ] No secrets in generated code or git history

---

## 15. Request Lifecycle (Example)

```
AI calls bling_pedidos_vendas { action: "list", pagina: 1, limite: 10 }

1. MCP SDK → server.tool callback → Zod validates input
2. ToolDispatcher.dispatch('bling_pedidos_vendas', { action: 'list', ... })
3. ActionRegistry lookup → GET /pedidos/vendas, queryParams: [pagina, limite, ...]
4. BlingClient.request({ method: 'GET', url: '/pedidos/vendas', params: { pagina: 1, limite: 10 } })
5. [AuthInterceptor] → getValidAccessToken() → decrypt tokens → check JWT exp → (refresh if needed) → set Bearer header
6. [RateLimitInterceptor] → acquire() → Bottleneck queues if < 334ms since last request
7. Axios → GET https://api.bling.com.br/Api/v3/pedidos/vendas?pagina=1&limite=10
8. HTTP 200 → { data: [...orders] }
9. ToolDispatcher wraps → { content: [{ type: 'text', text: '{"data":[...]}' }] }
10. MCP SDK → AI
```
