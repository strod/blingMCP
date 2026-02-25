import type { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { BlingApiError } from './error-mapper.js';

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 8000;

interface RetryConfig extends InternalAxiosRequestConfig {
  _retryCount?: number;
}

/**
 * Determines if a failed request should be retried.
 */
export function shouldRetry(error: AxiosError): boolean {
  const config = error.config as RetryConfig | undefined;
  if (!config) return false;

  const retryCount = config._retryCount ?? 0;
  if (retryCount >= MAX_RETRIES) return false;

  // Retry on 429 (rate limit) and 5xx (server errors)
  const status = error.response?.status;
  if (status === 429) return true;
  if (status && status >= 500) return true;

  // Retry on network errors (no response)
  if (!error.response && error.code !== 'ERR_CANCELED') return true;

  return false;
}

/**
 * Calculates the delay before the next retry attempt.
 */
export function getRetryDelay(error: AxiosError, retryCount: number): number {
  // For 429, respect Retry-After header if present
  if (error.response?.status === 429) {
    const retryAfter = error.response.headers['retry-after'];
    if (retryAfter) {
      const seconds = parseInt(retryAfter, 10);
      if (!isNaN(seconds) && seconds > 0) {
        return Math.min(seconds * 1000, MAX_DELAY_MS);
      }
    }
    // Default 1s for rate limit
    return BASE_DELAY_MS;
  }

  // Exponential backoff with jitter for 5xx and network errors
  const exponentialDelay = BASE_DELAY_MS * Math.pow(2, retryCount);
  const jitter = Math.random() * BASE_DELAY_MS * 0.5;
  return Math.min(exponentialDelay + jitter, MAX_DELAY_MS);
}

/**
 * Creates an Axios response interceptor that handles retries.
 * Returns a tuple of [onFulfilled, onRejected] for use with axios.interceptors.response.use().
 */
export function createRetryInterceptor(axiosInstance: {
  request: (config: InternalAxiosRequestConfig) => Promise<AxiosResponse>;
}): [
  (response: AxiosResponse) => AxiosResponse,
  (error: AxiosError) => Promise<AxiosResponse>,
] {
  const onFulfilled = (response: AxiosResponse) => response;

  const onRejected = async (error: AxiosError): Promise<AxiosResponse> => {
    if (!shouldRetry(error)) {
      throw error;
    }

    const config = error.config as RetryConfig;
    config._retryCount = (config._retryCount ?? 0) + 1;

    const delay = getRetryDelay(error, config._retryCount - 1);
    await sleep(delay);

    return axiosInstance.request(config);
  };

  return [onFulfilled, onRejected];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
