import type { TokenProvider } from './token-provider.js';

/**
 * Token provider that reads the access token from an environment variable.
 * Designed for cloud deployments (e.g. GCP Cloud Functions) where tokens
 * are rotated externally and injected via Secret Manager → env var.
 *
 * Re-reads process.env on every call so rotated tokens are picked up
 * without restarting the process.
 */
export class ExternalTokenProvider implements TokenProvider {
  constructor(private readonly envVarName: string = 'BLING_ACCESS_TOKEN') {}

  async getValidAccessToken(): Promise<string> {
    const token = process.env[this.envVarName];
    if (!token) {
      throw new ExternalTokenMissingError(this.envVarName);
    }
    return token;
  }
}

export class ExternalTokenMissingError extends Error {
  constructor(envVarName: string) {
    super(
      `Access token not found in environment variable "${envVarName}". ` +
      'Ensure the token is set and rotated by your infrastructure (e.g. GCP Secret Manager).',
    );
    this.name = 'ExternalTokenMissingError';
  }
}
