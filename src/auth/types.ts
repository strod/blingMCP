export interface TokenSet {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // Unix timestamp in seconds
  scope: string;
}

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  apiBaseUrl: string;
  callbackPort: number;
}

export interface OAuthTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope: string;
}
