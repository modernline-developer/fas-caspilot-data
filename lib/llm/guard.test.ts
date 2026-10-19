import { afterEach, describe, expect, it, vi } from 'vitest';
import { cooldownMs, limitsFromEnv } from './guard';

// Pure helpers only. The guard is dead code since D-003 (2026-10-18, Gemini only) and is deleted in the next PR of the train.
afterEach(() => vi.unstubAllEnvs());

describe('OpenRouter free-tier guard (F-508a1)', () => {
  it('works out cooldowns from either header, defaulting to 60 s', () => {
    const t = Date.parse('2026-10-15T12:00:00Z');
    expect(cooldownMs({ retryAfter: '5', rateLimitReset: null }, t)).toBe(5_000);
    expect(cooldownMs({ retryAfter: 'Thu, 15 Oct 2026 12:00:10 GMT', rateLimitReset: null }, t)).toBe(10_000);
    expect(cooldownMs({ retryAfter: null, rateLimitReset: String(t / 1000 + 20) }, t)).toBe(20_000);
    expect(cooldownMs(undefined, t)).toBe(60_000);
    expect(cooldownMs({ retryAfter: 'soon', rateLimitReset: 'later' }, t)).toBe(60_000);
  });

  it('defaults the caps to 18/min and 45/day and reads env overrides', () => {
    expect(limitsFromEnv()).toEqual({ rpm: 18, daily: 45 });
    vi.stubEnv('OPENROUTER_RPM_LIMIT', '5');
    vi.stubEnv('OPENROUTER_DAILY_LIMIT', '10');
    expect(limitsFromEnv()).toEqual({ rpm: 5, daily: 10 });
    vi.stubEnv('OPENROUTER_RPM_LIMIT', 'lots');
    expect(limitsFromEnv().rpm).toBe(18);
  });
});
