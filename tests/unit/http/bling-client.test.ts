import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import { BlingClient } from '../../../src/http/bling-client.js';
import { BlingRateLimiter } from '../../../src/http/rate-limiter.js';
import { BlingApiError } from '../../../src/http/error-mapper.js';
import type { OAuthManager } from '../../../src/auth/oauth-manager.js';

// Mock axios.create to return a controllable instance
vi.mock('axios', async () => {
  const actual = await vi.importActual<typeof import('axios')>('axios');

  const mockInterceptors = {
    request: { use: vi.fn() },
    response: { use: vi.fn() },
  };

  const mockInstance = {
    request: vi.fn(),
    interceptors: mockInterceptors,
    defaults: { headers: { common: {} } },
  };

  return {
    ...actual,
    default: {
      ...actual.default,
      create: vi.fn(() => mockInstance),
    },
  };
});

function createMockOAuthManager(): OAuthManager {
  return {
    getValidAccessToken: vi.fn().mockResolvedValue('mock-access-token'),
    startAuthFlow: vi.fn(),
    waitForAuthorizationAndExchange: vi.fn(),
    exchangeCode: vi.fn(),
    revokeTokens: vi.fn(),
    isAuthenticated: vi.fn().mockResolvedValue(true),
    getStatus: vi.fn(),
    callbackUrl: 'http://localhost:9876/oauth/callback',
  } as unknown as OAuthManager;
}

describe('BlingClient', () => {
  let client: BlingClient;
  let mockOAuth: OAuthManager;
  let rateLimiter: BlingRateLimiter;

  beforeEach(() => {
    vi.clearAllMocks();
    mockOAuth = createMockOAuthManager();
    rateLimiter = new BlingRateLimiter(120_000);
    vi.spyOn(rateLimiter, 'acquire').mockResolvedValue(undefined);

    client = new BlingClient(mockOAuth, rateLimiter, 'https://api.bling.com.br/Api/v3');
  });

  it('should be created with correct base URL', () => {
    expect(axios.create).toHaveBeenCalledWith(
      expect.objectContaining({
        baseURL: 'https://api.bling.com.br/Api/v3',
        timeout: 30_000,
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'enable-jwt': '1',
        }),
      }),
    );
  });

  it('should register auth, rate-limit, retry, and error-mapping interceptors', () => {
    const mockAxiosInstance = (axios.create as ReturnType<typeof vi.fn>).mock.results[0]!.value;
    // 2 request interceptors: auth + rate-limit
    expect(mockAxiosInstance.interceptors.request.use).toHaveBeenCalledTimes(2);
    // 2 response interceptors: retry + error-mapping
    expect(mockAxiosInstance.interceptors.response.use).toHaveBeenCalledTimes(2);
  });

  it('should expose rate limit usage', () => {
    const usage = client.getRateLimitUsage();
    expect(usage).toHaveProperty('used');
    expect(usage).toHaveProperty('remaining');
    expect(usage).toHaveProperty('budget');
    expect(usage).toHaveProperty('resetAt');
  });

  it('should map BlingApiError to MCP error content', () => {
    const error = new BlingApiError(
      404,
      'RESOURCE_NOT_FOUND',
      'Recurso não encontrado',
      'O recurso requisitado não foi encontrado.',
      {
        error: {
          type: 'RESOURCE_NOT_FOUND',
          message: 'Recurso não encontrado',
          description: 'O recurso requisitado não foi encontrado.',
        },
      },
    );

    const mcpError = client.mapError(error);
    expect(mcpError.isError).toBe(true);
    expect(mcpError.content[0]!.text).toContain('RESOURCE_NOT_FOUND');
    expect(mcpError.content[0]!.text).toContain('Verify the ID');
  });

  it('should map generic Error to network error content', () => {
    const error = new Error('ECONNREFUSED');
    const mcpError = client.mapError(error);
    expect(mcpError.isError).toBe(true);
    expect(mcpError.content[0]!.text).toContain('Network error');
    expect(mcpError.content[0]!.text).toContain('ECONNREFUSED');
  });
});
