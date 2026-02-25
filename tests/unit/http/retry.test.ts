import { describe, it, expect } from 'vitest';
import type { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { shouldRetry, getRetryDelay } from '../../../src/http/retry.js';

function makeAxiosError(
  status: number | undefined,
  retryCount = 0,
  headers: Record<string, string> = {},
  code?: string,
): AxiosError {
  return {
    config: { _retryCount: retryCount } as unknown as InternalAxiosRequestConfig,
    response: status
      ? {
          status,
          headers,
          data: {},
          statusText: '',
          config: {} as InternalAxiosRequestConfig,
        }
      : undefined,
    isAxiosError: true,
    name: 'AxiosError',
    message: 'test error',
    toJSON: () => ({}),
    code,
  } as AxiosError;
}

describe('shouldRetry', () => {
  it('should retry on 429', () => {
    expect(shouldRetry(makeAxiosError(429))).toBe(true);
  });

  it('should retry on 500', () => {
    expect(shouldRetry(makeAxiosError(500))).toBe(true);
  });

  it('should retry on 502', () => {
    expect(shouldRetry(makeAxiosError(502))).toBe(true);
  });

  it('should retry on 503', () => {
    expect(shouldRetry(makeAxiosError(503))).toBe(true);
  });

  it('should NOT retry on 400', () => {
    expect(shouldRetry(makeAxiosError(400))).toBe(false);
  });

  it('should NOT retry on 401', () => {
    expect(shouldRetry(makeAxiosError(401))).toBe(false);
  });

  it('should NOT retry on 403', () => {
    expect(shouldRetry(makeAxiosError(403))).toBe(false);
  });

  it('should NOT retry on 404', () => {
    expect(shouldRetry(makeAxiosError(404))).toBe(false);
  });

  it('should retry on network error (no response)', () => {
    expect(shouldRetry(makeAxiosError(undefined))).toBe(true);
  });

  it('should NOT retry canceled requests', () => {
    expect(shouldRetry(makeAxiosError(undefined, 0, {}, 'ERR_CANCELED'))).toBe(false);
  });

  it('should NOT retry after max retries (3)', () => {
    expect(shouldRetry(makeAxiosError(429, 3))).toBe(false);
  });

  it('should retry on 1st and 2nd attempts', () => {
    expect(shouldRetry(makeAxiosError(500, 0))).toBe(true);
    expect(shouldRetry(makeAxiosError(500, 1))).toBe(true);
    expect(shouldRetry(makeAxiosError(500, 2))).toBe(true);
    expect(shouldRetry(makeAxiosError(500, 3))).toBe(false);
  });

  it('should NOT retry without config', () => {
    const error = {
      response: { status: 500 },
      isAxiosError: true,
    } as AxiosError;
    expect(shouldRetry(error)).toBe(false);
  });
});

describe('getRetryDelay', () => {
  it('should use Retry-After header for 429', () => {
    const error = makeAxiosError(429, 0, { 'retry-after': '2' });
    expect(getRetryDelay(error, 0)).toBe(2000);
  });

  it('should default to 1s for 429 without Retry-After', () => {
    const error = makeAxiosError(429, 0);
    expect(getRetryDelay(error, 0)).toBe(1000);
  });

  it('should cap Retry-After at max delay', () => {
    const error = makeAxiosError(429, 0, { 'retry-after': '60' });
    expect(getRetryDelay(error, 0)).toBeLessThanOrEqual(8000);
  });

  it('should use exponential backoff for 5xx', () => {
    const error = makeAxiosError(500, 0);
    const delay0 = getRetryDelay(error, 0); // ~1000 + jitter
    const delay1 = getRetryDelay(error, 1); // ~2000 + jitter
    const delay2 = getRetryDelay(error, 2); // ~4000 + jitter

    expect(delay0).toBeGreaterThanOrEqual(1000);
    expect(delay0).toBeLessThanOrEqual(1500);
    expect(delay1).toBeGreaterThanOrEqual(2000);
    expect(delay1).toBeLessThanOrEqual(2500);
    expect(delay2).toBeGreaterThanOrEqual(4000);
    expect(delay2).toBeLessThanOrEqual(4500);
  });

  it('should cap exponential backoff at max delay', () => {
    const error = makeAxiosError(500, 0);
    const delay = getRetryDelay(error, 10); // 2^10 * 1000 = 1024000, should cap
    expect(delay).toBeLessThanOrEqual(8000);
  });
});
