import Bottleneck from 'bottleneck';

const REQUESTS_PER_SECOND = 3;
const MIN_TIME_MS = Math.ceil(1000 / REQUESTS_PER_SECOND); // 334ms between requests

export class BlingRateLimiter {
  private readonly limiter: Bottleneck;
  private dailyUsed = 0;
  private dailyResetDate: string; // YYYY-MM-DD in BRT (UTC-3)
  private readonly dailyBudget: number;

  constructor(dailyBudget = 115_000) {
    this.dailyBudget = dailyBudget;
    this.dailyResetDate = this.getCurrentDateBRT();

    this.limiter = new Bottleneck({
      maxConcurrent: 1,
      minTime: MIN_TIME_MS,
    });
  }

  /**
   * Acquires a slot in the rate limiter. Blocks until a slot is available
   * (respecting 3 req/sec). Throws if daily budget is exhausted.
   */
  async acquire(): Promise<void> {
    this.checkDailyReset();

    if (this.dailyUsed >= this.dailyBudget) {
      throw new RateLimitExhaustedError(this.dailyUsed, this.dailyBudget, this.getResetAt());
    }

    await this.limiter.schedule(() => {
      this.dailyUsed++;
      return Promise.resolve();
    });
  }

  /**
   * Returns current daily usage stats.
   */
  getDailyUsage(): { used: number; remaining: number; budget: number; resetAt: Date } {
    this.checkDailyReset();
    return {
      used: this.dailyUsed,
      remaining: this.dailyBudget - this.dailyUsed,
      budget: this.dailyBudget,
      resetAt: this.getResetAt(),
    };
  }

  /**
   * Resets the daily counter if the date has changed (midnight BRT).
   */
  private checkDailyReset(): void {
    const today = this.getCurrentDateBRT();
    if (today !== this.dailyResetDate) {
      this.dailyUsed = 0;
      this.dailyResetDate = today;
    }
  }

  /**
   * Returns the current date string in BRT (UTC-3) timezone.
   */
  private getCurrentDateBRT(): string {
    const now = new Date();
    // BRT is UTC-3
    const brtOffset = -3 * 60;
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
    const brtMs = utcMs + brtOffset * 60_000;
    const brt = new Date(brtMs);
    return brt.toISOString().slice(0, 10);
  }

  /**
   * Returns the next midnight BRT as a Date object.
   */
  private getResetAt(): Date {
    const tomorrow = new Date(this.dailyResetDate);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    // Set to midnight BRT = 03:00 UTC
    tomorrow.setUTCHours(3, 0, 0, 0);
    return tomorrow;
  }

  // Exposed for testing
  _setDailyUsed(count: number): void {
    this.dailyUsed = count;
  }
}

export class RateLimitExhaustedError extends Error {
  constructor(
    public readonly used: number,
    public readonly budget: number,
    public readonly resetAt: Date,
  ) {
    super(
      `Daily request budget exhausted (${used}/${budget}). ` +
        `Resets at ${resetAt.toISOString()}. ` +
        `Reduce request volume or wait until reset.`,
    );
    this.name = 'RateLimitExhaustedError';
  }
}
