import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';
import { registerAllTools } from '../../../src/tools/tool-registry.js';
import { TOOL_REGISTRY } from '../../../src/tools/generated/tool-definitions.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { OAuthManager } from '../../../src/auth/oauth-manager.js';
import type { BlingClient } from '../../../src/http/bling-client.js';

function createMockServer(): McpServer & { _registeredTools: Map<string, unknown> } {
  const registeredTools = new Map<string, unknown>();

  return {
    _registeredTools: registeredTools,
    tool: vi.fn((...toolArgs: unknown[]) => {
      // tool(name, description, schema, callback)
      const name = toolArgs[0] as string;
      registeredTools.set(name, {
        name,
        description: toolArgs[1],
        schema: toolArgs[2],
        callback: toolArgs[3],
      });
    }),
  } as unknown as McpServer & { _registeredTools: Map<string, unknown> };
}

function createMockOAuth(): OAuthManager {
  return {
    getValidAccessToken: vi.fn().mockResolvedValue('mock-token'),
    startAuthFlow: vi.fn().mockResolvedValue({ url: 'https://auth.bling.com/authorize?...', state: 'abc' }),
    waitForAuthorizationAndExchange: vi.fn().mockResolvedValue(undefined),
    exchangeCode: vi.fn(),
    revokeTokens: vi.fn(),
    isAuthenticated: vi.fn().mockResolvedValue(true),
    getStatus: vi.fn(),
    callbackUrl: 'http://localhost:9876/oauth/callback',
  } as unknown as OAuthManager;
}

function createMockClient(): BlingClient {
  return {
    request: vi.fn().mockResolvedValue({ data: [] }),
    mapError: vi.fn().mockReturnValue({
      isError: true,
      content: [{ type: 'text', text: 'Error' }],
    }),
    getRateLimitUsage: vi.fn().mockReturnValue({
      used: 10,
      remaining: 114990,
      budget: 115000,
      resetAt: new Date(),
    }),
  } as unknown as BlingClient;
}

describe('registerAllTools', () => {
  let mockServer: ReturnType<typeof createMockServer>;
  let mockOAuth: OAuthManager;
  let mockClient: BlingClient;

  beforeEach(() => {
    mockServer = createMockServer();
    mockOAuth = createMockOAuth();
    mockClient = createMockClient();
  });

  it('should register 19 tools (18 domain + 1 auth)', () => {
    registerAllTools(mockServer, mockClient, mockOAuth);
    expect(mockServer.tool).toHaveBeenCalledTimes(19);
  });

  it('should register all 18 domain tools from TOOL_REGISTRY', () => {
    registerAllTools(mockServer, mockClient, mockOAuth);

    for (const toolName of Object.keys(TOOL_REGISTRY)) {
      expect(mockServer._registeredTools.has(toolName)).toBe(true);
    }
  });

  it('should register bling_auth tool', () => {
    registerAllTools(mockServer, mockClient, mockOAuth);
    expect(mockServer._registeredTools.has('bling_auth')).toBe(true);
  });

  it('should pass description and schema for each domain tool', () => {
    registerAllTools(mockServer, mockClient, mockOAuth);

    const produtosTool = mockServer._registeredTools.get('bling_produtos') as {
      description: string;
      schema: Record<string, z.ZodTypeAny>;
    };

    expect(produtosTool.description).toContain('Manage products');
    expect(produtosTool.schema).toHaveProperty('action');
    expect(produtosTool.schema).toHaveProperty('autoPage');
    expect(produtosTool.schema).toHaveProperty('body');
  });

  it('should include action enum with correct values for a domain tool', () => {
    registerAllTools(mockServer, mockClient, mockOAuth);

    const vendasTool = mockServer._registeredTools.get('bling_pedidos_vendas') as {
      schema: Record<string, z.ZodTypeAny>;
    };

    // Parse a valid action
    const actionSchema = vendasTool.schema['action']!;
    const parsed = actionSchema.safeParse('list');
    expect(parsed.success).toBe(true);

    // Reject invalid action
    const invalid = actionSchema.safeParse('nonexistent');
    expect(invalid.success).toBe(false);
  });

  it('should include path params as optional fields in schema', () => {
    registerAllTools(mockServer, mockClient, mockOAuth);

    const vendasTool = mockServer._registeredTools.get('bling_pedidos_vendas') as {
      schema: Record<string, z.ZodTypeAny>;
    };

    // idPedidoVenda should exist as optional
    expect(vendasTool.schema).toHaveProperty('idPedidoVenda');
    const parsed = vendasTool.schema['idPedidoVenda']!.safeParse(undefined);
    expect(parsed.success).toBe(true);
  });

  it('should include query params as optional fields in schema', () => {
    registerAllTools(mockServer, mockClient, mockOAuth);

    const vendasTool = mockServer._registeredTools.get('bling_pedidos_vendas') as {
      schema: Record<string, z.ZodTypeAny>;
    };

    expect(vendasTool.schema).toHaveProperty('pagina');
    expect(vendasTool.schema).toHaveProperty('limite');
  });
});

describe('bling_auth tool', () => {
  let mockServer: ReturnType<typeof createMockServer>;
  let mockOAuth: OAuthManager;
  let mockClient: BlingClient;

  beforeEach(() => {
    mockServer = createMockServer();
    mockOAuth = createMockOAuth();
    mockClient = createMockClient();
    registerAllTools(mockServer, mockClient, mockOAuth);
  });

  it('should return auth URL for authorize action', async () => {
    const tool = mockServer._registeredTools.get('bling_auth') as { callback: Function };
    const result = await tool.callback({ action: 'authorize' });

    expect(result.content[0].text).toContain('OAuth authorization required');
    expect(result.content[0].text).toContain('https://auth.bling.com');
    expect(mockOAuth.startAuthFlow).toHaveBeenCalled();
  });

  it('should return auth status for status action', async () => {
    const tool = mockServer._registeredTools.get('bling_auth') as { callback: Function };
    const result = await tool.callback({ action: 'status' });

    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.authenticated).toBe(true);
    expect(parsed.rateLimitUsage).toBeDefined();
  });

  it('should revoke tokens for revoke action', async () => {
    const tool = mockServer._registeredTools.get('bling_auth') as { callback: Function };
    const result = await tool.callback({ action: 'revoke' });

    expect(result.content[0].text).toContain('Tokens revoked');
    expect(mockOAuth.revokeTokens).toHaveBeenCalled();
  });
});
