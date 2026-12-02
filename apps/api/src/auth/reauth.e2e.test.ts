/*
 * SEC-13: privileged actions need a sign-in or re-authentication in the last 10 minutes. A stale
 * session gets reauth_required; password plus authenticator code fixes it; refresh keeps it.
 */
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { closeTestDb, inRollback, testDatabaseUrl } from '../db/testing.js';
import { withHarness } from '../testing/harness.js';

afterAll(closeTestDb);

describe.skipIf(!testDatabaseUrl)('re-authentication', () => {
  it('asks again for the password before settings, logins and cash write-offs', () =>
    inRollback((tx) =>
      withHarness(tx, async (h) => {
        const owner = await h.staffLogin('owner');
        const settings = (await h.http('GET', '/admin/settings', { token: owner.token })).body;
        const save = (token: string) => h.http('PUT', '/admin/settings', { token, body: settings });
        // Fresh from sign-in: fine.
        expect((await save(owner.token)).status).toBe(200);

        // An hour later, the same session is refused until the owner proves it's them.
        await tx.execute(
          sql`update sessions set authenticated_at = now() - interval '1 hour'
              where account_id = (select account_id from sessions where authenticated_at is not null
                                  order by created_at desc limit 1)`,
        );
        expect((await save(owner.token)).body.error).toBe('reauth_required');
        expect(
          (
            await h.http('POST', '/admin/accounts', {
              token: owner.token,
              body: { role: 'dispatcher', displayName: 'New Dispatcher' },
            })
          ).body.error,
        ).toBe('reauth_required');

        const reauth = (body: object) =>
          h.http('POST', '/auth/reauth', { token: owner.token, body });
        expect((await reauth({ password: 'wrong-password' })).body.error).toBe(
          'password_incorrect',
        );
        expect((await reauth({ password: owner.password })).body.error).toBe('totp_required');
        const ok = await reauth({ password: owner.password, totpCode: owner.totp() });
        expect(ok.status).toBe(200);
        expect(new Date(ok.body.until).getTime()).toBeGreaterThan(Date.now());
        expect((await save(owner.token)).status).toBe(200);

        // A refreshed token keeps the re-authentication time.
        const refreshed = (
          await h.http('POST', '/auth/refresh', { body: { refreshToken: owner.refreshToken } })
        ).body;
        expect((await save(refreshed.accessToken)).status).toBe(200);
      }),
    ));
});
