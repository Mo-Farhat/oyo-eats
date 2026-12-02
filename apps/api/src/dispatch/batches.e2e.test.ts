/*
 * Batch runs (ADM-04, RID-09): 2-3 orders offered to one rider as one run, announced once,
 * accepted or declined together, delivered one by one with each order's own pay.
 */
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { closeTestDb, inRollback, testDatabaseUrl } from '../db/testing.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { onlineRider } from '../testing/flows.js';
import { fixtureRestaurant, withHarness, type Harness } from '../testing/harness.js';
import { DISPATCH_QUEUES } from './dispatch.service.js';

afterAll(closeTestDb);

async function acceptedOrders(h: Harness, phones: string[]) {
  const r = await fixtureRestaurantFor(h);
  const kitchen = await h.staff('restaurant_staff', r.tenantId);
  const out: { id: string; reference: string; totalCents: number }[] = [];
  for (const [i, phone] of phones.entries()) {
    const customer = await h.customer(phone);
    const address = await h.http('POST', '/me/addresses', {
      token: customer,
      body: { label: 'Home', lat: 9.665 + i * 0.002, lng: 80.0255, addressText: `${i} Main St` },
    });
    const order = (
      await h.http('POST', '/orders', {
        token: customer,
        key: `batch-order-${phone.slice(-4)}`,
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
      body: { prepMinutes: 10 },
    });
    out.push(order);
  }
  return { orders: out, kitchen };
}

let fixture: (h: Harness) => ReturnType<typeof fixtureRestaurant>;
const fixtureRestaurantFor = (h: Harness) => fixture(h);

describe.skipIf(!testDatabaseUrl)('batch runs', () => {
  it('offers two orders as one run and answers them together', { timeout: 180_000 }, () =>
    inRollback((tx) => {
      fixture = () => fixtureRestaurant(tx);
      return withHarness(tx, async (h) => {
        const dispatcher = await h.staff('dispatcher');
        const rider = await onlineRider(h, tx, dispatcher, 'Isuru Perera', '+94771239070');
        const { orders } = await acceptedOrders(h, ['+94773000101', '+94773000102']);
        const ids = orders.map((o) => o.id);

        // One order isn't a batch; the preview lists stops and the rider.
        expect(
          (
            await h.http('POST', '/admin/batches/preview', {
              token: dispatcher,
              body: { orderIds: [ids[0]] },
            })
          ).status,
        ).toBe(400);
        const preview = (
          await h.http('POST', '/admin/batches/preview', {
            token: dispatcher,
            body: { orderIds: ids },
          })
        ).body;
        expect(preview.stops.map((s: { kind: string }) => s.kind)).toEqual([
          'pickup',
          'pickup',
          'dropoff',
          'dropoff',
        ]);
        expect(preview.candidates.find((c: { id: string }) => c.id === rider.id)).toMatchObject({
          eligible: true,
        });

        // Decline returns both orders to the board.
        const first = (
          await h.http('POST', '/admin/batches', {
            token: dispatcher,
            body: { orderIds: ids, riderId: rider.id },
          })
        ).body;
        expect(first.offerIds).toHaveLength(2);
        const state = (await h.http('GET', '/rider/state', { token: rider.token })).body;
        expect(state.offer.batch.orders.map((o: { orderId: string }) => o.orderId).sort()).toEqual(
          [...ids].sort(),
        );
        expect(state.offer.payoutCents).toBe(preview.payoutCents);
        await h.app.get(NotificationsService).runOnce();
        const pushes = await tx.execute<{ title: string }>(
          sql`select title from notifications where account_id = ${rider.id} and kind = 'offer_sent'`,
        );
        expect(pushes.rows.map((p) => p.title)).toEqual(['New batch: 2 orders']);
        await h.http('POST', `/rider/offers/${first.offerIds[0]}/decline`, {
          token: rider.token,
          body: { reason: 'too_far' },
        });
        const board = (await h.http('GET', '/admin/board', { token: dispatcher })).body;
        for (const id of ids)
          expect(
            board.unassigned.find((o: { id: string }) => o.id === id),
            'back on the board',
          ).toBeTruthy();

        // Offered again (to a second rider who hasn't declined) and accepted: both are theirs.
        const second = await onlineRider(h, tx, dispatcher, 'Nimal Silva', '+94771239071');
        const again = (
          await h.http('POST', '/admin/batches', {
            token: dispatcher,
            body: { orderIds: ids, riderId: second.id },
          })
        ).body;
        expect(
          (
            await h.http('POST', `/rider/offers/${again.offerIds[1]}/accept`, {
              token: second.token,
            })
          ).status,
        ).toBe(204);
        const jobs = (await h.http('GET', '/rider/state', { token: second.token })).body.jobs;
        expect(jobs).toHaveLength(2);
        expect(new Set(jobs.map((j: { batchId: string }) => j.batchId))).toEqual(
          new Set([again.batchId]),
        );
        // The timer then finds nothing to expire.
        await h.jobs.runAll(DISPATCH_QUEUES.offerExpire);
        expect(
          (await h.http('GET', '/rider/state', { token: second.token })).body.jobs,
        ).toHaveLength(2);
      });
    }),
  );
});
