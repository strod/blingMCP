import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Config } from './config.js';
import type { TokenProvider } from './auth/token-provider.js';
import { OAuthManager } from './auth/oauth-manager.js';
import { ExternalTokenProvider } from './auth/external-token-provider.js';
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

  // 2. Wire auth based on mode
  let tokenProvider: TokenProvider;
  let oauthManager: OAuthManager | null = null;

  if (config.authMode === 'external') {
    tokenProvider = new ExternalTokenProvider(config.accessTokenEnvVar);
    console.error(`[bling-mcp] Auth mode: external (token from env var "${config.accessTokenEnvVar}")`);
  } else {
    const tokenStore = new TokenStore(config.encryptionKey!);
    oauthManager = new OAuthManager(
      {
        clientId: config.clientId!,
        clientSecret: config.clientSecret!,
        apiBaseUrl: config.apiBaseUrl,
        callbackPort: config.oauthCallbackPort,
      },
      tokenStore,
    );
    tokenProvider = oauthManager;
    console.error('[bling-mcp] Auth mode: oauth');
  }

  // 3. Wire HTTP client
  const rateLimiter = new BlingRateLimiter(config.dailyRequestBudget);
  const blingClient = new BlingClient(tokenProvider, rateLimiter, config.apiBaseUrl);

  // 4. Register all tools (18 domain + 1 auth)
  registerAllTools(server, blingClient, oauthManager);

  return server;
}
