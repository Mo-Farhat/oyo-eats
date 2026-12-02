/* The global request budget is wired in: a rider over the location budget gets 429 (SEC-26). */
import { afterAll, describe, expect, it } from 'vitest';
import { closeTestDb, inRollback, testDatabaseUrl } from '../db/testing.js';
import { onlineRider } from '../testing/flows.js';
import { withHarness } from '../testing/harness.js';
import { RATE_LIMITS } from './rate-limit.js';

afterAll(closeTestDb, 60_000);

describe.skipIf(!testDatabaseUrl)('rate limits', () => {
  // 60 round trips to Neon: slower than the usual 30 s.
  it(
    'stops a rider sending more location check-ins than the budget allows',
    { timeout: 180_000 },
    () =>
      inRollback((tx) =>
        withHarness(tx, async (h) => {
          const dispatcher = await h.staff('dispatcher');
          const rider = await onlineRider(h, tx, dispatcher, 'Ruwan Silva', '+94771239001');
          const post = () =>
            h.http('POST', '/rider/location', {
              token: rider.token,
              body: { lat: 9.662, lng: 80.0255 },
            });
          for (let i = 0; i < RATE_LIMITS.location.perMinute; i++)
            expect((await post()).status).toBe(200);
          const over = await post();
          expect(over.status).toBe(429);
          expect(over.body).toMatchObject({
            error: 'rate_limited',
            retryAfterSeconds: expect.any(Number),
          });
          // Other routes have their own budget.
          expect((await h.http('GET', '/rider/state', { token: rider.token })).status).toBe(200);
        }),
      ),
  );
});
