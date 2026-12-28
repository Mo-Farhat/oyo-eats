/*
 * Demo servers (DEMO_MODE=on): the sign-in code comes back to the app instead of by SMS, and the
 * demo.* accounts sign in with one tap, or by password on any phone without an authenticator.
 * Off everywhere else.
 */
import { like } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { accounts } from '../db/schema.js';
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

  it('lets demo accounts sign in by password on any phone, without an authenticator', () =>
    inRollback((tx) =>
      withHarness(
        tx,
        async (h) => {
          // A dispatcher with TOTP enrolled, renamed into the demo.* namespace.
          const disp = await h.staffLogin('dispatcher');
          const [dispAccount] = await tx
            .update(accounts)
            .set({ username: 'demo.test.pw.disp' })
            .where(like(accounts.username, 'test.dispatcher.%'))
            .returning();
          expect(dispAccount?.totpSecretCiphertext).toBeTruthy();
          const noCode = await h.http('POST', '/auth/login', {
            body: { username: 'demo.test.pw.disp', password: disp.password },
          });
          expect(noCode.status).toBe(200);
          expect(noCode.body.setup).toEqual([]);

          // A rider already bound to one phone still signs in on another.
          const rider = await h.staffLogin('rider');
          await tx
            .update(accounts)
            .set({ username: 'demo.test.pw.rider' })
            .where(like(accounts.username, 'test.rider.%'));
          for (const deviceId of ['demo-phone-aaaa-0001', 'demo-phone-bbbb-0002']) {
            const res = await h.http('POST', '/auth/login', {
              body: { username: 'demo.test.pw.rider', password: rider.password, deviceId },
            });
            expect(res.status).toBe(200);
          }

          // Wrong passwords still fail.
          const wrong = await h.http('POST', '/auth/login', {
            body: { username: 'demo.test.pw.rider', password: 'not-the-password' },
          });
          expect(wrong.status).toBe(401);

          // Other accounts keep the normal rules on a demo server.
          const other = await h.staffLogin('rider');
          const [otherAccount] = await tx
            .select()
            .from(accounts)
            .where(like(accounts.username, 'test.rider.%'));
          const pending = await h.http('POST', '/auth/login', {
            body: {
              username: otherAccount!.username!,
              password: other.password,
              deviceId: 'demo-phone-cccc-0003',
            },
          });
          expect(pending.body.error).toBe('device_pending_approval');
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
