import { describe, it, expect } from 'vitest';
import { BlingRateLimiter, RateLimitExhaustedError } from '../../../src/http/rate-limiter.js';

describe('BlingRateLimiter', () => {
  it('should allow requests within the per-second limit', async () => {
    const limiter = new BlingRateLimiter(120_000);

    // 3 requests should all succeed
    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();

    const usage = limiter.getDailyUsage();
    expect(usage.used).toBe(3);
  });

  it('should enforce minimum time between requests (~334ms)', async () => {
    const limiter = new BlingRateLimiter(120_000);

    const start = Date.now();
    // 4 requests: first is immediate, then 3 x 334ms waits
    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();
    const elapsed = Date.now() - start;

    // 4 requests with minTime 334ms should take at least 3 * 334ms = ~1000ms
    // Allow some tolerance for scheduling
    expect(elapsed).toBeGreaterThanOrEqual(900);
    expect(limiter.getDailyUsage().used).toBe(4);
  });

  it('should throw RateLimitExhaustedError when daily budget is reached', async () => {
    const limiter = new BlingRateLimiter(3); // Very small budget for testing

    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();

    // 4th request should fail
    await expect(limiter.acquire()).rejects.toThrow(RateLimitExhaustedError);
    await expect(limiter.acquire()).rejects.toThrow('Daily request budget exhausted');
  });

  it('should include reset time in exhaustion error', async () => {
    const limiter = new BlingRateLimiter(1);
    await limiter.acquire();

    try {
      await limiter.acquire();
      expect.fail('Should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(RateLimitExhaustedError);
      const error = err as RateLimitExhaustedError;
      expect(error.used).toBe(1);
      expect(error.budget).toBe(1);
      expect(error.resetAt).toBeInstanceOf(Date);
      expect(error.resetAt.getTime()).toBeGreaterThan(Date.now());
    }
  });

  it('should track daily usage correctly', async () => {
    const limiter = new BlingRateLimiter(100);

    const before = limiter.getDailyUsage();
    expect(before.used).toBe(0);
    expect(before.remaining).toBe(100);
    expect(before.budget).toBe(100);

    await limiter.acquire();
    await limiter.acquire();

    const after = limiter.getDailyUsage();
    expect(after.used).toBe(2);
    expect(after.remaining).toBe(98);
  });

  it('should reset daily counter (via internal _setDailyUsed for testing)', async () => {
    const limiter = new BlingRateLimiter(5);

    limiter._setDailyUsed(5);
    await expect(limiter.acquire()).rejects.toThrow(RateLimitExhaustedError);

    // Simulate new day by resetting
    limiter._setDailyUsed(0);
    await limiter.acquire(); // Should succeed
    expect(limiter.getDailyUsage().used).toBe(1);
  });

  it('should handle concurrent acquire calls without exceeding limits', async () => {
    const limiter = new BlingRateLimiter(10);

    // Fire 5 concurrent acquires — bottleneck should serialize them
    const results = await Promise.all([
      limiter.acquire(),
      limiter.acquire(),
      limiter.acquire(),
      limiter.acquire(),
      limiter.acquire(),
    ]);

    expect(results).toHaveLength(5);
    expect(limiter.getDailyUsage().used).toBe(5);
  });
});
