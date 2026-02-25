import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OAuthManager, OAuthNotAuthenticatedError, OAuthRefreshError } from '../../../src/auth/oauth-manager.js';
import { TokenStore } from '../../../src/auth/token-store.js';
import type { OAuthConfig, TokenSet } from '../../../src/auth/types.js';

// Mock axios
vi.mock('axios', () => ({
  default: {
    post: vi.fn(),
  },
}));

import axios from 'axios';
const mockedAxiosPost = vi.mocked(axios.post);

const TEST_CONFIG: OAuthConfig = {
  clientId: 'test-client-id',
  clientSecret: 'test-client-secret',
  apiBaseUrl: 'https://api.bling.com.br/Api/v3',
  callbackPort: 29876,
};

const TEST_KEY = 'test-encryption-key-32-chars-long!';

function makeTokens(expiresInSeconds: number): TokenSet {
  return {
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    expiresAt: Math.floor(Date.now() / 1000) + expiresInSeconds,
    scope: '98309 5862218180',
  };
}

describe('OAuthManager', () => {
  let tokenStore: TokenStore;
  let manager: OAuthManager;

  beforeEach(() => {
    vi.clearAllMocks();
    tokenStore = new TokenStore(TEST_KEY);
    manager = new OAuthManager(TEST_CONFIG, tokenStore);

    // Default: mock tokenStore methods
    vi.spyOn(tokenStore, 'load').mockResolvedValue(null);
    vi.spyOn(tokenStore, 'save').mockResolvedValue(undefined);
    vi.spyOn(tokenStore, 'clear').mockResolvedValue(undefined);
  });

  describe('startAuthFlow', () => {
    it('should generate a valid authorization URL with state', async () => {
      const { url, state } = await manager.startAuthFlow();

      expect(url).toContain('https://bling.com.br/Api/v3/oauth/authorize');
      expect(url).toContain('response_type=code');
      expect(url).toContain(`client_id=${TEST_CONFIG.clientId}`);
      expect(url).toContain(`state=${state}`);
      expect(state).toHaveLength(64); // 32 bytes hex
    });

    it('should generate unique state each time', async () => {
      const { state: state1 } = await manager.startAuthFlow();
      const { state: state2 } = await manager.startAuthFlow();
      expect(state1).not.toBe(state2);
    });
  });

  describe('exchangeCode', () => {
    it('should exchange code for tokens and store them', async () => {
      mockedAxiosPost.mockResolvedValueOnce({
        data: {
          access_token: 'new-access-token',
          refresh_token: 'new-refresh-token',
          expires_in: 21600,
          token_type: 'Bearer',
          scope: '98309',
        },
      });

      const tokens = await manager.exchangeCode('auth-code-123');

      expect(tokens.accessToken).toBe('new-access-token');
      expect(tokens.refreshToken).toBe('new-refresh-token');
      expect(tokens.scope).toBe('98309');
      expect(tokens.expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000));

      // Verify the POST call
      expect(mockedAxiosPost).toHaveBeenCalledWith(
        'https://api.bling.com.br/Api/v3/oauth/token',
        expect.stringContaining('grant_type=authorization_code'),
        expect.objectContaining({
          headers: expect.objectContaining({
            'enable-jwt': '1',
            Authorization: expect.stringContaining('Basic '),
          }),
        }),
      );

      // Verify tokens were saved
      expect(tokenStore.save).toHaveBeenCalledWith(tokens);
    });
  });

  describe('getValidAccessToken', () => {
    it('should throw OAuthNotAuthenticatedError when no tokens', async () => {
      vi.spyOn(tokenStore, 'load').mockResolvedValue(null);
      await expect(manager.getValidAccessToken()).rejects.toThrow(
        OAuthNotAuthenticatedError,
      );
    });

    it('should return access token when not expiring soon', async () => {
      const tokens = makeTokens(7200); // 2 hours left
      vi.spyOn(tokenStore, 'load').mockResolvedValue(tokens);

      const accessToken = await manager.getValidAccessToken();
      expect(accessToken).toBe('test-access-token');
      expect(mockedAxiosPost).not.toHaveBeenCalled(); // No refresh
    });

    it('should refresh token when expiring within 5 minutes', async () => {
      const tokens = makeTokens(200); // Only 200s left (< 300s buffer)
      vi.spyOn(tokenStore, 'load').mockResolvedValue(tokens);

      mockedAxiosPost.mockResolvedValueOnce({
        data: {
          access_token: 'refreshed-access-token',
          refresh_token: 'refreshed-refresh-token',
          expires_in: 21600,
          token_type: 'Bearer',
          scope: '98309',
        },
      });

      const accessToken = await manager.getValidAccessToken();
      expect(accessToken).toBe('refreshed-access-token');
      expect(mockedAxiosPost).toHaveBeenCalledWith(
        'https://api.bling.com.br/Api/v3/oauth/token',
        expect.stringContaining('grant_type=refresh_token'),
        expect.anything(),
      );
    });

    it('should serialize concurrent refresh calls (mutex)', async () => {
      const tokens = makeTokens(100); // Expiring soon
      vi.spyOn(tokenStore, 'load').mockResolvedValue(tokens);

      let callCount = 0;
      mockedAxiosPost.mockImplementation(async () => {
        callCount++;
        await new Promise((r) => setTimeout(r, 50)); // Simulate latency
        return {
          data: {
            access_token: `refreshed-${callCount}`,
            refresh_token: 'new-refresh',
            expires_in: 21600,
            token_type: 'Bearer',
            scope: '98309',
          },
        };
      });

      // Fire 3 concurrent token requests
      const [t1, t2, t3] = await Promise.all([
        manager.getValidAccessToken(),
        manager.getValidAccessToken(),
        manager.getValidAccessToken(),
      ]);

      // All should get the same token (only 1 refresh call)
      expect(t1).toBe(t2);
      expect(t2).toBe(t3);
      expect(callCount).toBe(1);
    });

    it('should throw OAuthRefreshError when refresh fails', async () => {
      const tokens = makeTokens(100);
      vi.spyOn(tokenStore, 'load').mockResolvedValue(tokens);

      mockedAxiosPost.mockRejectedValueOnce(new Error('Network error'));

      await expect(manager.getValidAccessToken()).rejects.toThrow(
        OAuthRefreshError,
      );
    });
  });

  describe('isAuthenticated', () => {
    it('should return false when no tokens', async () => {
      vi.spyOn(tokenStore, 'load').mockResolvedValue(null);
      expect(await manager.isAuthenticated()).toBe(false);
    });

    it('should return true when tokens exist', async () => {
      vi.spyOn(tokenStore, 'load').mockResolvedValue(makeTokens(7200));
      expect(await manager.isAuthenticated()).toBe(true);
    });
  });

  describe('getStatus', () => {
    it('should return unauthenticated status', async () => {
      vi.spyOn(tokenStore, 'load').mockResolvedValue(null);
      const status = await manager.getStatus();
      expect(status).toEqual({
        authenticated: false,
        expiresAt: null,
        scope: null,
      });
    });

    it('should return authenticated status with details', async () => {
      const tokens = makeTokens(7200);
      vi.spyOn(tokenStore, 'load').mockResolvedValue(tokens);
      const status = await manager.getStatus();
      expect(status).toEqual({
        authenticated: true,
        expiresAt: tokens.expiresAt,
        scope: tokens.scope,
      });
    });
  });

  describe('revokeTokens', () => {
    it('should call revoke endpoint and clear store', async () => {
      const tokens = makeTokens(7200);
      vi.spyOn(tokenStore, 'load').mockResolvedValue(tokens);
      mockedAxiosPost.mockResolvedValueOnce({ data: {} });

      await manager.revokeTokens();

      expect(mockedAxiosPost).toHaveBeenCalledWith(
        'https://api.bling.com.br/oauth/revoke',
        expect.stringContaining('token='),
        expect.anything(),
      );
      expect(tokenStore.clear).toHaveBeenCalled();
    });

    it('should clear store even if revoke API fails', async () => {
      const tokens = makeTokens(7200);
      vi.spyOn(tokenStore, 'load').mockResolvedValue(tokens);
      mockedAxiosPost.mockRejectedValueOnce(new Error('API down'));

      await manager.revokeTokens(); // Should not throw
      expect(tokenStore.clear).toHaveBeenCalled();
    });
  });
});
