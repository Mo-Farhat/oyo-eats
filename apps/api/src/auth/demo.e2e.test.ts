/*
 * Demo servers (DEMO_MODE=on): the sign-in code comes back to the app instead of by SMS, and the
 * demo.* accounts sign in with one tap. Off everywhere else.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { closeTestDb, inRollback, testDatabaseUrl } from '../db/testing.js';
import { withHarness } from '../testing/harness.js';

afterAll(closeTestDb);

describe.skipIf(!testDatabaseUrl)('demo mode', () => {
  it('returns the OTP and signs demo accounts in with one tap', () =>
    inRollback((tx) =>
      withHarness(
        tx,
        async (h) => {
          const phone = '+94770999101';
          const sent = await h.http('POST', '/auth/otp/request', { body: { phone } });
          expect(sent.status).toBe(202);
          expect(sent.body.demoCode).toMatch(/^\d{6}$/);
          const verified = await h.http('POST', '/auth/otp/verify', {
            body: { phone, code: sent.body.demoCode, acceptTerms: true },
          });
          expect(verified.status).toBe(200);

          const owner = await h.staff('owner');
          const made = await h.http('POST', '/admin/accounts', {
            token: owner,
            body: { role: 'dispatcher', displayName: 'Demo Test', username: 'demo.test.disp' },
          });
          expect(made.status).toBe(201);

          const list = await h.http('GET', '/auth/demo');
          expect(list.status).toBe(200);
          expect(list.body.logins).toContainEqual({
            username: 'demo.test.disp',
            role: 'dispatcher',
            displayName: 'Demo Test',
          });

          const signedIn = await h.http('POST', '/auth/demo', {
            body: { username: 'demo.test.disp', deviceId: 'demo-device-0001' },
          });
          expect(signedIn.status).toBe(200);
          expect(signedIn.body.account.role).toBe('dispatcher');

          // Only demo.* accounts.
          const notDemo = await h.http('POST', '/auth/demo', {
            body: { username: 'someone.else' },
          });
          expect(notDemo.status).toBe(404);
        },
        { config: { demo: true } },
      ),
    ));

  it('is off on a normal server', () =>
    inRollback((tx) =>
      withHarness(tx, async (h) => {
        const sent = await h.http('POST', '/auth/otp/request', { body: { phone: '+94770999102' } });
        expect(sent.status).toBe(202);
        expect(sent.body.demoCode).toBeUndefined();
        expect((await h.http('GET', '/auth/demo')).status).toBe(404);
        expect(
          (await h.http('POST', '/auth/demo', { body: { username: 'demo.owner' } })).status,
        ).toBe(404);
      }),
    ));
});
