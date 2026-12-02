/*
 * Menu extras (RES-08, T07, A15): one option sold out at once, dish photos shown at once, and
 * changes to a live dish's choice groups waiting for the owner like a price change.
 */
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { closeTestDb, inRollback, testDatabaseUrl } from '../db/testing.js';
import { fixtureRestaurant, withHarness } from '../testing/harness.js';

afterAll(closeTestDb);

type Group = { name: string; options: { id: string; name: string; soldOut: boolean }[] };

describe.skipIf(!testDatabaseUrl)('menu extras', () => {
  it('sells out one option, shows photos, and puts group edits through approval', () =>
    inRollback((tx) =>
      withHarness(tx, async (h) => {
        const r = await fixtureRestaurant(tx);
        const kitchen = await h.staff('restaurant_staff', r.tenantId);
        const owner = await h.staff('owner');
        const customer = await h.customer('+94773000071');
        const customerItem = async () =>
          (await h.http('GET', `/restaurants/${r.tenantId}`, { token: customer })).body.categories
            .flatMap((c: { items: { id: string }[] }) => c.items)
            .find((i: { id: string }) => i.id === r.items.kottu) as {
            photoUrl: string | null;
            groups: Group[];
          };

        // One option sold out: the customer sees it, and pricing refuses it.
        expect(
          (
            await h.http('POST', `/restaurant/menu/options/${r.modifiers.cheese}/stock`, {
              token: kitchen,
              body: { soldOut: true },
            })
          ).status,
        ).toBe(204);
        const addons = (await customerItem()).groups.find((g) => g.name === 'Add-ons')!;
        expect(addons.options.find((o) => o.name === 'Extra cheese')!.soldOut).toBe(true);
        const address = await h.http('POST', '/me/addresses', {
          token: customer,
          body: { label: 'Home', lat: 9.665, lng: 80.0255, addressText: '1 Main Street' },
        });
        const quote = await h.http('POST', '/orders/quote', {
          token: customer,
          body: {
            restaurantId: r.tenantId,
            addressId: address.body.id,
            items: [
              {
                menuItemId: r.items.kottu,
                quantity: 1,
                modifierIds: [r.modifiers.hot, r.modifiers.cheese],
              },
            ],
          },
        });
        expect(quote.body.error).toBe('item_unavailable');

        // A photo is re-encoded, stored privately and shown at once; it can be removed.
        const image = await sharp(randomBytes(80 * 60 * 3), {
          raw: { width: 80, height: 60, channels: 3 },
        })
          .png()
          .toBuffer();
        const path = `/restaurant/menu/items/${r.items.kottu}/photo`;
        expect((await h.upload(path, kitchen, 'photo', Buffer.from('nope'))).body.error).toBe(
          'photo_invalid',
        );
        expect((await h.upload(path, kitchen, 'photo', image)).status).toBe(204);
        const url = (await customerItem()).photoUrl;
        expect(url).toMatch(/menu\//);
        // The link is the same all day, so phones can cache the picture.
        expect((await customerItem()).photoUrl).toBe(url);
        const [stored] = [...h.storage.files.entries()].filter(([k]) => k.startsWith('menu/'));
        expect((await sharp(stored![1].data).metadata()).format).toBe('jpeg');
        expect((await h.http('DELETE', path, { token: kitchen })).status).toBe(204);
        expect((await customerItem()).photoUrl).toBeNull();

        // Changing the choice groups waits for the owner; the sold-out switch survives.
        const groups = [
          {
            name: 'Spice level',
            minSelect: 1,
            maxSelect: 1,
            options: [
              { name: 'Mild', priceCents: 0 },
              { name: 'Hot', priceCents: 0 },
              { name: 'Extra hot', priceCents: 0 },
            ],
          },
          {
            name: 'Add-ons',
            minSelect: 0,
            maxSelect: 3,
            options: [
              { name: 'Extra cheese', priceCents: 20_000 },
              { name: 'Fried egg', priceCents: 10_000 },
            ],
          },
        ];
        const req = await h.http('POST', `/restaurant/menu/items/${r.items.kottu}/changes`, {
          token: kitchen,
          body: { groups },
        });
        expect(req.status).toBe(201);
        expect(
          (await customerItem()).groups.find((g) => g.name === 'Spice level')!.options,
        ).toHaveLength(2);
        const pending = (await h.http('GET', '/admin/menu-requests', { token: owner })).body
          .pending as {
          id: string;
          groups: { name: string; options: string[] }[];
          beforeGroups: { name: string; options: string[] }[] | null;
        }[];
        const mine = pending.find((p) => p.id === req.body.requestId)!;
        expect(mine.groups[1]!.options).toContain('Extra cheese +200');
        expect(mine.beforeGroups![1]!.options).toContain('Extra cheese +150');
        expect(
          (
            await h.http('POST', `/admin/menu-requests/${mine.id}/review`, {
              token: owner,
              body: { approve: true },
            })
          ).status,
        ).toBe(201);
        const after = (await customerItem()).groups;
        expect(after.find((g) => g.name === 'Spice level')!.options.map((o) => o.name)).toEqual([
          'Mild',
          'Hot',
          'Extra hot',
        ]);
        expect(
          after.find((g) => g.name === 'Add-ons')!.options.find((o) => o.name === 'Extra cheese')!
            .soldOut,
        ).toBe(true);
        // The same groups again is no change.
        expect(
          (
            await h.http('POST', `/restaurant/menu/items/${r.items.kottu}/changes`, {
              token: kitchen,
              body: { groups },
            })
          ).body,
        ).toMatchObject({ error: 'invalid_input', reason: 'no_change' });
      }),
    ));
});
