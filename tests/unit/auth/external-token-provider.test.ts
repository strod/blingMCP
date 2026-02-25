import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ExternalTokenProvider, ExternalTokenMissingError } from '../../../src/auth/external-token-provider.js';

describe('ExternalTokenProvider', () => {
  const ENV_VAR = 'TEST_BLING_TOKEN';
  let originalValue: string | undefined;

  beforeEach(() => {
    originalValue = process.env[ENV_VAR];
  });

  afterEach(() => {
    if (originalValue === undefined) {
      delete process.env[ENV_VAR];
    } else {
      process.env[ENV_VAR] = originalValue;
    }
  });

  it('should return the token from the environment variable', async () => {
    process.env[ENV_VAR] = 'test-access-token-123';
    const provider = new ExternalTokenProvider(ENV_VAR);

    const token = await provider.getValidAccessToken();
    expect(token).toBe('test-access-token-123');
  });

  it('should throw ExternalTokenMissingError when env var is not set', async () => {
    delete process.env[ENV_VAR];
    const provider = new ExternalTokenProvider(ENV_VAR);

    await expect(provider.getValidAccessToken()).rejects.toThrow(ExternalTokenMissingError);
    await expect(provider.getValidAccessToken()).rejects.toThrow(ENV_VAR);
  });

  it('should throw when env var is empty string', async () => {
    process.env[ENV_VAR] = '';
    const provider = new ExternalTokenProvider(ENV_VAR);

    await expect(provider.getValidAccessToken()).rejects.toThrow(ExternalTokenMissingError);
  });

  it('should pick up rotated tokens on subsequent calls', async () => {
    process.env[ENV_VAR] = 'token-v1';
    const provider = new ExternalTokenProvider(ENV_VAR);

    expect(await provider.getValidAccessToken()).toBe('token-v1');

    // Simulate token rotation
    process.env[ENV_VAR] = 'token-v2';
    expect(await provider.getValidAccessToken()).toBe('token-v2');
  });

  it('should default to BLING_ACCESS_TOKEN env var name', async () => {
    const original = process.env.BLING_ACCESS_TOKEN;
    process.env.BLING_ACCESS_TOKEN = 'default-env-token';

    try {
      const provider = new ExternalTokenProvider();
      expect(await provider.getValidAccessToken()).toBe('default-env-token');
    } finally {
      if (original === undefined) {
        delete process.env.BLING_ACCESS_TOKEN;
      } else {
        process.env.BLING_ACCESS_TOKEN = original;
      }
    }
  });
});
