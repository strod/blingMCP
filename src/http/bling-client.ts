import axios, { type AxiosInstance, type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { TokenProvider } from '../auth/token-provider.js';
import { BlingRateLimiter } from './rate-limiter.js';
import { BlingApiError, ErrorMapper } from './error-mapper.js';
import { createRetryInterceptor } from './retry.js';

export interface BlingRequestConfig {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  params?: Record<string, unknown>;
  data?: unknown;
}

export class BlingClient {
  private readonly axios: AxiosInstance;
  private readonly errorMapper: ErrorMapper;

  constructor(
    private readonly tokenProvider: TokenProvider,
    private readonly rateLimiter: BlingRateLimiter,
    apiBaseUrl: string,
  ) {
    this.errorMapper = new ErrorMapper();

    this.axios = axios.create({
      baseURL: apiBaseUrl,
      timeout: 30_000,
      headers: {
        'Content-Type': 'application/json',
        'enable-jwt': '1',
      },
    });

    this.setupInterceptors();
  }

  /**
   * Executes an HTTP request against the Bling API.
   * Auth, rate limiting, retries, and error mapping are handled automatically.
   */
  async request<T = unknown>(config: BlingRequestConfig): Promise<T> {
    const response = await this.axios.request<T>({
      method: config.method,
      url: config.url,
      params: config.params,
      data: config.data,
    });
    return response.data;
  }

  /**
   * Returns current rate limit usage info.
   */
  getRateLimitUsage() {
    return this.rateLimiter.getDailyUsage();
  }

  /**
   * Maps a BlingApiError to MCP error content for tool responses.
   */
  mapError(error: unknown) {
    if (error instanceof BlingApiError) {
      return this.errorMapper.toMcpError(error.statusCode, error.errorBody);
    }
    if (error instanceof Error) {
      return this.errorMapper.toMcpNetworkError(error.message);
    }
    return this.errorMapper.toMcpNetworkError('Unknown error');
  }

  private setupInterceptors(): void {
    // Request interceptor: Auth
    this.axios.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
      const token = await this.tokenProvider.getValidAccessToken();
      config.headers.set('Authorization', `Bearer ${token}`);
      return config;
    });

    // Request interceptor: Rate limiting
    this.axios.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
      await this.rateLimiter.acquire();
      return config;
    });

    // Response interceptor: Retry on 429/5xx
    const [onFulfilled, onRejected] = createRetryInterceptor(this.axios);
    this.axios.interceptors.response.use(onFulfilled, onRejected);

    // Response interceptor: Error mapping (runs after retry exhaustion)
    this.axios.interceptors.response.use(
      (response) => response,
      (error: AxiosError) => {
        if (error.response) {
          throw BlingApiError.fromResponse(
            error.response.status,
            error.response.data,
          );
        }
        // Network error — no response
        throw error;
      },
    );
  }
}
