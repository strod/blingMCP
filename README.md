# bling-mcp

MCP server for the [Bling ERP](https://www.bling.com.br/) API v3 with full coverage of all **254 endpoints**, consolidated into **18 LLM-friendly tools**.

Built on the [Model Context Protocol](https://modelcontextprotocol.io/) (MCP) so AI assistants like Claude can manage your entire Bling ERP — orders, products, invoices, inventory, finances, and more — through natural language.

## Features

- **Full API coverage** — All 254 Bling v3 endpoints auto-generated from the OpenAPI spec
- **18 domain tools** — Endpoints grouped by business domain (not 254 individual tools)
- **Dual auth** — Interactive OAuth 2.0 or external token provider (for cloud deployments)
- **Smart rate limiting** — 3 req/sec token bucket + configurable daily budget (default 115K)
- **Auto-retry** — Exponential backoff with jitter for 429/5xx errors
- **Auto-pagination** — Fetch all pages with a single `autoPage: true` flag
- **Dual transport** — Stdio (Claude Desktop) or HTTP/SSE (remote deployments)
- **Webhooks** — HMAC-SHA256 validated receiver for Bling push events (HTTP mode)
- **Type-safe** — Strict TypeScript, Zod validation, full test coverage (90%+)

## Tools

| Tool | Bling Resources | Actions |
|------|-----------------|---------|
| `bling_produtos` | Produtos, Estruturas, Fornecedores, Lojas, Lotes, Variacoes | 44 |
| `bling_financeiro` | Contas a Pagar/Receber, Caixas e Bancos, Borderos | 23 |
| `bling_logistica` | Logisticas, Etiquetas, Objetos, Remessas, Servicos | 20 |
| `bling_categorias` | Categorias (Lojas, Produtos, Receitas/Despesas) | 16 |
| `bling_pedidos_vendas` | Pedidos de Venda | 14 |
| `bling_fiscal` | Naturezas de Operacoes, Situacoes, Transicoes | 14 |
| `bling_producao` | Ordens de Producao, Grupos de Produtos | 13 |
| `bling_config` | Campos Customizados, Homologacao | 13 |
| `bling_anuncios` | Anuncios, Categorias de Anuncios, Canais de Venda | 12 |
| `bling_propostas` | Propostas Comerciais, Contratos | 12 |
| `bling_contatos` | Contatos, Tipos de Contato | 11 |
| `bling_nfe` | Notas Fiscais Eletronicas | 11 |
| `bling_nfce` | Notas Fiscais de Consumidor | 10 |
| `bling_pedidos_compras` | Pedidos de Compra | 10 |
| `bling_empresa` | Empresas, Usuarios, Vendedores, Notificacoes | 9 |
| `bling_nfse` | Notas Fiscais de Servico | 8 |
| `bling_estoque` | Estoques, Depositos | 7 |
| `bling_pagamentos` | Formas de Pagamento | 7 |
| `bling_auth` | Auth management (OAuth: authorize/status/revoke, External: status) | 1–3 |

Each tool accepts an `action` enum plus optional path/query params and a `body` for write operations.

## Prerequisites

- Node.js >= 20
- A [Bling developer application](https://developer.bling.com.br/) with OAuth 2.0 credentials (for OAuth mode)
- `http://localhost:9876/callback` registered as an OAuth redirect URI (for OAuth mode)

## Quick Start

### 1. Install and build

```bash
git clone https://github.com/strod/blingMCP.git
cd blingMCP
npm install
npm run build
```

### 2. Configure

```bash
cp .env.example .env
```

#### OAuth mode (default — interactive flow)

Edit `.env` with your credentials:

```bash
BLING_AUTH_MODE=oauth
BLING_CLIENT_ID=your_client_id
BLING_CLIENT_SECRET=your_client_secret
BLING_TOKEN_ENCRYPTION_KEY=$(openssl rand -hex 16)  # 32+ chars
```

#### External mode (cloud deployments)

For environments where token rotation is handled externally (e.g., GCP Secret Manager, AWS Secrets Manager):

```bash
BLING_AUTH_MODE=external
BLING_ACCESS_TOKEN=eyJ0eXAiOiJKV1Q...
```

In external mode, the server reads the access token from an environment variable on every API call — no OAuth flow, no local token storage. When your infrastructure rotates the token, the server picks it up automatically.

You can customize the env var name:

```bash
BLING_ACCESS_TOKEN_ENV_VAR=MY_CUSTOM_TOKEN_VAR
MY_CUSTOM_TOKEN_VAR=eyJ0eXAiOiJKV1Q...
```

### 3. Run with Claude Desktop

Add to your Claude Desktop config (`~/Library/Application Support/Claude/claude_desktop_config.json`):

**OAuth mode:**

```json
{
  "mcpServers": {
    "bling": {
      "command": "node",
      "args": ["/absolute/path/to/blingMCP/dist/index.js"],
      "env": {
        "BLING_CLIENT_ID": "your_client_id",
        "BLING_CLIENT_SECRET": "your_client_secret",
        "BLING_TOKEN_ENCRYPTION_KEY": "your_32_char_key"
      }
    }
  }
}
```

**External mode:**

```json
{
  "mcpServers": {
    "bling": {
      "command": "node",
      "args": ["/absolute/path/to/blingMCP/dist/index.js"],
      "env": {
        "BLING_AUTH_MODE": "external",
        "BLING_ACCESS_TOKEN": "your_current_access_token"
      }
    }
  }
}
```

### 4. Authenticate

**OAuth mode:** Ask Claude to authenticate:

> "Use the bling_auth tool to authorize with Bling"

This opens a browser for the OAuth flow. Tokens are stored encrypted at `~/.bling-mcp/tokens.enc`.

**External mode:** No authentication step needed — the server uses the token from the environment variable immediately.

## HTTP Mode (Remote Deployment)

For multi-session or server deployments:

```bash
BLING_MCP_TRANSPORT=http PORT=3000 node dist/index.js
```

Endpoints:
- `POST/GET/DELETE /mcp` — MCP Streamable HTTP transport
- `GET /health` — Health check
- `POST /webhooks/bling` — Webhook receiver (requires `BLING_WEBHOOK_SECRET`)

## Configuration

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `BLING_AUTH_MODE` | No | `oauth` | Auth mode: `oauth` (interactive) or `external` (env var token) |
| `BLING_CLIENT_ID` | OAuth | — | OAuth client ID |
| `BLING_CLIENT_SECRET` | OAuth | — | OAuth client secret |
| `BLING_TOKEN_ENCRYPTION_KEY` | OAuth | — | Encryption key for token storage (min 32 chars) |
| `BLING_ACCESS_TOKEN_ENV_VAR` | No | `BLING_ACCESS_TOKEN` | Name of the env var holding the token (external mode) |
| `BLING_ACCESS_TOKEN` | External | — | The actual access token (external mode) |
| `BLING_MCP_TRANSPORT` | No | `stdio` | Transport mode: `stdio` or `http` |
| `PORT` | No | `3000` | HTTP server port (http mode only) |
| `BLING_OAUTH_CALLBACK_PORT` | No | `9876` | OAuth callback server port |
| `BLING_WEBHOOK_SECRET` | No | — | HMAC secret for webhook signature validation |
| `BLING_API_BASE_URL` | No | `https://api.bling.com.br/Api/v3` | API base URL |
| `BLING_DAILY_REQUEST_BUDGET` | No | `115000` | Daily request limit (max 120K) |
| `LOG_LEVEL` | No | `info` | Log level: `debug`, `info`, `warn`, `error` |

## Usage Examples

Once authenticated, you can ask Claude things like:

- "List all products with stock below 10 units"
- "Create a sales order for customer ID 12345"
- "Show me all unpaid invoices from this month"
- "Generate an NFe for order 67890"
- "What's the current inventory for product 42 across all warehouses?"

The AI selects the appropriate tool and action automatically.

## Development

```bash
# Run tests
npm test

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage

# Type check
npm run lint

# Regenerate tool definitions from OpenAPI spec
npm run generate

# Build for production
npm run build
```

## Architecture

```
Request Flow:
  AI → MCP SDK → ToolDispatcher → BlingClient.request()
    → [AuthInterceptor] → Bearer token (auto-refresh)
    → [RateLimitInterceptor] → 3 req/sec + daily budget
    → Axios → HTTPS → Bling API

Response Flow:
  Bling API → Axios
    → [RetryInterceptor] → backoff on 429/5xx
    → [ErrorMapper] → structured error messages
    → ToolDispatcher → MCP SDK → AI
```

Tool definitions are **generated at build time** from `docs/bling-openapi.json` and committed. Runtime execution uses a single generic dispatcher — no hand-coded handlers for 254 endpoints.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full architecture blueprint.

## Project Structure

```
src/
  index.ts              # Entry point (stdio or HTTP)
  server.ts             # MCP server bootstrap
  config.ts             # Env var loading + Zod validation
  auth/                 # OAuth 2.0 flow, external token provider, encrypted store
  http/                 # Axios client, rate limiter, retry, error mapper
  openapi/              # OpenAPI spec loader + schema resolver
  tools/
    dispatcher.ts       # Generic tool → HTTP request mapper
    pagination.ts       # Auto-pagination helper
    tool-registry.ts    # Registers 19 tools with MCP server
    generated/          # Auto-generated tool definitions (254 actions)
  transport/            # Stdio + HTTP/SSE transports
  webhooks/             # HMAC-SHA256 webhook receiver
```

## Author

**Rodrigo Teixeira** — [rodrigo@rodtex.dev](mailto:rodrigo@rodtex.dev)

## License

MIT
