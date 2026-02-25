import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Config } from './config.js';
import { OAuthManager } from './auth/oauth-manager.js';
import { TokenStore } from './auth/token-store.js';
import { BlingClient } from './http/bling-client.js';
import { BlingRateLimiter } from './http/rate-limiter.js';
import { registerAllTools } from './tools/tool-registry.js';

/**
 * Bootstraps the complete MCP server with all components wired together.
 * Returns the McpServer instance ready to be connected to a transport.
 */
export function createServer(config: Config): McpServer {
  // 1. Create MCP server
  const server = new McpServer(
    {
      name: 'bling-mcp',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  // 2. Wire auth
  const tokenStore = new TokenStore(config.encryptionKey);
  const oauthManager = new OAuthManager(
    {
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      apiBaseUrl: config.apiBaseUrl,
      callbackPort: config.oauthCallbackPort,
    },
    tokenStore,
  );

  // 3. Wire HTTP client
  const rateLimiter = new BlingRateLimiter(config.dailyRequestBudget);
  const blingClient = new BlingClient(oauthManager, rateLimiter, config.apiBaseUrl);

  // 4. Register all tools (18 domain + 1 auth)
  registerAllTools(server, blingClient, oauthManager);

  return server;
}
