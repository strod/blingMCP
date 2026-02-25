/**
 * Interface for providing access tokens to the BlingClient.
 * Implemented by OAuthManager (interactive flow) and ExternalTokenProvider (GCP/env var).
 */
export interface TokenProvider {
  getValidAccessToken(): Promise<string>;
}
