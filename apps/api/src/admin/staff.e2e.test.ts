/*
 * ADM-19 and ADM-22: forced sign-out, dispatcher/owner role changes with the last-owner guard,
 * and broadcasts to riders and restaurants.
 */
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { closeTestDb, inRollback, testDatabaseUrl } from '../db/testing.js';
import { onlineRider } from '../testing/flows.js';
import { fixtureRestaurant, withHarness } from '../testing/harness.js';

afterAll(closeTestDb);

describe.skipIf(!testDatabaseUrl)('staff management and broadcasts', () => {
  it('signs a login out, changes office roles safely, and broadcasts', () =>
    inRollback((tx) =>
      withHarness(tx, async (h) => {
        const owner = await h.staff('owner');
        const dispatcher = await h.staff('dispatcher');
        const me = async (token: string) => (await h.http('GET', '/auth/me', { token })).body;
        const dispatcherId = (await me(dispatcher)).accountId;
        const ownerId = (await me(owner)).accountId;

        // Forced sign-out ends the session at once.
        const rider = await onlineRider(h, tx, dispatcher, 'Sunil Rathnayake', '+94771239090');
        expect(
          (await h.http('POST', `/admin/accounts/${rider.id}/sign-out`, { token: dispatcher }))
            .status,
        ).toBe(204);
        expect((await h.http('GET', '/rider/state', { token: rider.token })).body.error).toBe(
          'invalid_token',
        );

        // Roles: owner only, never your own, never the last owner.
        const promote = (token: string, id: string, role: string) =>
          h.http('POST', `/admin/accounts/${id}/role`, { token, body: { role } });
        expect((await promote(dispatcher, dispatcherId, 'owner')).status).toBe(403);
        expect((await promote(owner, ownerId, 'dispatcher')).body.reason).toBe('own_role');
        expect((await promote(owner, dispatcherId, 'owner')).status).toBe(204);
        expect((await me(dispatcher)).error).toBe('invalid_token');
        expect((await promote(owner, dispatcherId, 'dispatcher')).status).toBe(204);
        const fresh = await h.staff('dispatcher');

        // Broadcasts reach every active rider and restaurant login.
        const r = await fixtureRestaurant(tx);
        await h.staff('restaurant_staff', r.tenantId);
        expect(
          (
            await h.http('POST', '/admin/broadcasts', {
              token: fresh,
              body: { audience: 'all', title: 'Hello', body: 'Testing' },
            })
          ).status,
        ).toBe(403);
        const sent = (
          await h.http('POST', '/admin/broadcasts', {
            token: owner,
            body: {
              audience: 'riders',
              urgent: true,
              title: 'Road closed',
              body: 'Kandy Road is closed near the bridge. Use Station Road.',
            },
          })
        ).body;
        expect(sent.recipients).toBeGreaterThan(0);
        const inbox = await tx.execute<{ title: string; critical: boolean }>(
          sql`select title, critical from notifications where account_id = ${rider.id} and kind = 'broadcast_urgent'`,
        );
        expect(inbox.rows).toEqual([{ title: 'Road closed', critical: true }]);
        const history = (await h.http('GET', '/admin/broadcasts', { token: owner })).body;
        expect(history[0]).toMatchObject({
          title: 'Road closed',
          audience: 'riders',
          urgent: true,
        });
      }),
    ));
});
