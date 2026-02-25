import * as crypto from 'node:crypto';
import axios from 'axios';
import * as jwt from 'jsonwebtoken';
import type { OAuthConfig, OAuthTokenResponse, TokenSet } from './types.js';
import type { TokenProvider } from './token-provider.js';
import { TokenStore } from './token-store.js';
import { CallbackServer } from './callback-server.js';

const TOKEN_REFRESH_BUFFER_SECONDS = 300; // Refresh if token expires within 5 minutes
const TOKEN_ENDPOINT = 'https://api.bling.com.br/Api/v3/oauth/token';
const AUTHORIZE_ENDPOINT = 'https://bling.com.br/Api/v3/oauth/authorize';

export class OAuthManager implements TokenProvider {
  private refreshPromise: Promise<TokenSet> | null = null;
  private cachedTokens: TokenSet | null = null;
  private callbackServer: CallbackServer;

  constructor(
    private readonly config: OAuthConfig,
    private readonly tokenStore: TokenStore,
  ) {
    this.callbackServer = new CallbackServer(config.callbackPort);
  }

  /**
   * Generates the authorization URL and starts the callback server.
   * Returns the URL that the user must open in their browser.
   */
  async startAuthFlow(): Promise<{ url: string; state: string }> {
    const state = crypto.randomBytes(32).toString('hex');

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.clientId,
      state,
    });

    const url = `${AUTHORIZE_ENDPOINT}?${params.toString()}`;
    return { url, state };
  }

  /**
   * Waits for the OAuth callback and exchanges the code for tokens.
   * Call startAuthFlow() first, direct the user to the URL, then call this.
   */
  async waitForAuthorizationAndExchange(state: string): Promise<TokenSet> {
    const code = await this.callbackServer.waitForCallback(state);
    return this.exchangeCode(code);
  }

  /**
   * Exchanges an authorization code for access and refresh tokens.
   */
  async exchangeCode(code: string): Promise<TokenSet> {
    const response = await axios.post<OAuthTokenResponse>(
      TOKEN_ENDPOINT,
      new URLSearchParams({
        grant_type: 'authorization_code',
        code,
      }).toString(),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: '1.0',
          Authorization: `Basic ${this.getBasicAuth()}`,
          'enable-jwt': '1',
        },
        timeout: 15_000,
      },
    );

    const tokens = this.mapTokenResponse(response.data);
    await this.tokenStore.save(tokens);
    this.cachedTokens = tokens;
    return tokens;
  }

  /**
   * Returns a valid access token, refreshing if necessary.
   * This is the single call site used by BlingClient before every request.
   * Concurrent calls share the same refresh promise (mutex).
   */
  async getValidAccessToken(): Promise<string> {
    const tokens = await this.loadTokens();
    if (!tokens) {
      throw new OAuthNotAuthenticatedError();
    }

    if (this.isTokenExpiringSoon(tokens)) {
      const refreshed = await this.refreshTokens(tokens);
      return refreshed.accessToken;
    }

    return tokens.accessToken;
  }

  /**
   * Refreshes tokens using the refresh_token grant.
   * Serialized via promise mutex — concurrent calls wait for the same refresh.
   */
  private async refreshTokens(tokens: TokenSet): Promise<TokenSet> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = this.doRefresh(tokens.refreshToken).finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }

  private async doRefresh(refreshToken: string): Promise<TokenSet> {
    try {
      const response = await axios.post<OAuthTokenResponse>(
        TOKEN_ENDPOINT,
        new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        }).toString(),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: '1.0',
            Authorization: `Basic ${this.getBasicAuth()}`,
            'enable-jwt': '1',
          },
          timeout: 15_000,
        },
      );

      const tokens = this.mapTokenResponse(response.data);
      await this.tokenStore.save(tokens);
      this.cachedTokens = tokens;
      return tokens;
    } catch (err) {
      // If refresh fails, clear cached tokens so next call triggers re-auth
      this.cachedTokens = null;
      throw new OAuthRefreshError(
        err instanceof Error ? err.message : 'Unknown refresh error',
      );
    }
  }

  /**
   * Revokes all tokens and clears storage.
   */
  async revokeTokens(): Promise<void> {
    const tokens = await this.loadTokens();
    if (tokens) {
      try {
        await axios.post(
          'https://api.bling.com.br/oauth/revoke',
          new URLSearchParams({
            token: tokens.accessToken,
            token_type_hint: 'access_token',
            revoke_action: 'uninstall',
            revoke_target: 'user',
          }).toString(),
          {
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Authorization: `Basic ${this.getBasicAuth()}`,
            },
            timeout: 10_000,
          },
        );
      } catch {
        // Best effort — continue clearing local tokens even if revoke fails
      }
    }

    await this.tokenStore.clear();
    this.cachedTokens = null;
  }

  /**
   * Checks if the user is currently authenticated with valid tokens.
   */
  async isAuthenticated(): Promise<boolean> {
    const tokens = await this.loadTokens();
    if (!tokens) return false;

    // If token is already expired AND refresh token is likely expired (30 days),
    // consider not authenticated
    const now = Math.floor(Date.now() / 1000);
    if (tokens.expiresAt < now) {
      // Token expired, but refresh might still work (30 day lifetime)
      // We can't know refresh_token expiry without trying, so report as authenticated
      // with a caveat — the next API call will attempt refresh
      return true;
    }

    return true;
  }

  /**
   * Returns current token status info (for the bling_auth status action).
   */
  async getStatus(): Promise<{
    authenticated: boolean;
    expiresAt: number | null;
    scope: string | null;
  }> {
    const tokens = await this.loadTokens();
    if (!tokens) {
      return { authenticated: false, expiresAt: null, scope: null };
    }
    return {
      authenticated: true,
      expiresAt: tokens.expiresAt,
      scope: tokens.scope,
    };
  }

  get callbackUrl(): string {
    return this.callbackServer.callbackUrl;
  }

  private async loadTokens(): Promise<TokenSet | null> {
    if (this.cachedTokens) return this.cachedTokens;
    const tokens = await this.tokenStore.load();
    if (tokens) this.cachedTokens = tokens;
    return tokens;
  }

  private isTokenExpiringSoon(tokens: TokenSet): boolean {
    const now = Math.floor(Date.now() / 1000);
    return tokens.expiresAt - now < TOKEN_REFRESH_BUFFER_SECONDS;
  }

  private mapTokenResponse(response: OAuthTokenResponse): TokenSet {
    const now = Math.floor(Date.now() / 1000);
    return {
      accessToken: response.access_token,
      refreshToken: response.refresh_token,
      expiresAt: now + response.expires_in,
      scope: response.scope,
    };
  }

  private getBasicAuth(): string {
    return Buffer.from(
      `${this.config.clientId}:${this.config.clientSecret}`,
    ).toString('base64');
  }
}

export class OAuthNotAuthenticatedError extends Error {
  constructor() {
    super(
      'Not authenticated with Bling. Use the bling_auth tool with action "authorize" to authenticate.',
    );
    this.name = 'OAuthNotAuthenticatedError';
  }
}

export class OAuthRefreshError extends Error {
  constructor(reason: string) {
    super(
      `Failed to refresh Bling access token: ${reason}. You may need to re-authorize using the bling_auth tool.`,
    );
    this.name = 'OAuthRefreshError';
  }
}
