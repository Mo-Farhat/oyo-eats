/* NOT-05: the owner rewords a notification; the next one uses it, placeholders filled in. */
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { closeTestDb, inRollback, testDatabaseUrl } from '../db/testing.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { fixtureRestaurant, withHarness } from '../testing/harness.js';

afterAll(closeTestDb);

describe.skipIf(!testDatabaseUrl)('message templates', () => {
  it('sends the owner’s wording and refuses unknown placeholders or phone numbers', () =>
    inRollback((tx) =>
      withHarness(tx, async (h) => {
        const owner = await h.staff('owner');
        const t = (await h.http('GET', '/admin/settings/templates', { token: owner })).body;
        const accepted = t.catalog.find(
          (c: { event: string; body: string }) =>
            c.event === 'restaurant_accepted' && c.body.includes('{prep}'),
        );
        expect(accepted.title).toBe('{restaurant} accepted your order');
        const save = (overrides: object) =>
          h.http('PUT', '/admin/settings/templates', { token: owner, body: { overrides } });
        expect(
          (await save({ [accepted.key]: { body: 'Call {phone}' } })).body.placeholders,
        ).toEqual(['phone']);
        expect(
          (await save({ [accepted.key]: { body: 'Call us on 077 123 4567' } })).body.reason,
        ).toBe('phone_number');
        expect((await save({ unknown: { body: 'x' } })).status).toBe(400);
        expect(
          (await save({ [accepted.key]: { body: 'Cooking {ref} now, about {prep} min.' } })).status,
        ).toBe(200);

        const r = await fixtureRestaurant(tx);
        const kitchen = await h.staff('restaurant_staff', r.tenantId);
        const customer = await h.customer('+94773000201');
        const address = await h.http('POST', '/me/addresses', {
          token: customer,
          body: { label: 'Home', lat: 9.665, lng: 80.0255, addressText: '1 Main Street' },
        });
        const order = (
          await h.http('POST', '/orders', {
            token: customer,
            key: 'template-order-1',
            body: {
              restaurantId: r.tenantId,
              addressId: address.body.id,
              paymentMethod: 'cod',
              items: [{ menuItemId: r.items.kottu, quantity: 1, modifierIds: [r.modifiers.hot] }],
            },
          })
        ).body;
        await h.http('POST', `/restaurant/orders/${order.id}/accept`, {
          token: kitchen,
          body: { prepMinutes: 15 },
        });
        await h.app.get(NotificationsService).expand();
        const [n] = (
          await tx.execute<{ title: string; body: string }>(
            sql`select title, body from notifications where kind = 'restaurant_accepted' and data->>'orderId' = ${order.id}`,
          )
        ).rows;
        expect(n).toEqual({
          title: 'Fixture Kitchen accepted your order',
          body: `Cooking ${order.reference} now, about 15 min.`,
        });
      }),
    ));
});
