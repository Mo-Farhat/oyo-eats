import { describe, expect, it } from 'vitest';
import { RateCounter } from './rate-limit.js';

describe('RateCounter', () => {
  it('allows the limit per minute, then says how long to wait', () => {
    let now = 1_000_000;
    const c = new RateCounter(() => now);
    for (let i = 0; i < 3; i++) expect(c.hit('a', 3)).toBe(0);
    now += 20_000;
    expect(c.hit('a', 3)).toBe(40);
    expect(c.hit('b', 3)).toBe(0); // someone else has their own budget
    now += 40_000;
    expect(c.hit('a', 3)).toBe(0); // a new window
  });
});
