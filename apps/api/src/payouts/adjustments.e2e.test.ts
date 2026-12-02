/*
 * Rider bonuses and deductions (ADM-14): owner only, with a reason; a cash shortfall can't take
 * more than the rider holds; each goes on the next statement once and the ledger agrees.
 */
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { closeTestDb, inRollback, testDatabaseUrl } from '../db/testing.js';
import { balance } from '../ledger/ledger.js';
import { deliveredCodOrder, onlineRider } from '../testing/flows.js';
import { withHarness } from '../testing/harness.js';

afterAll(closeTestDb);

function lastMonday() {
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Colombo' }));
  today.setDate(today.getDate() - (((today.getDay() + 6) % 7) + 7));
  return today.toLocaleDateString('en-CA');
}

describe.skipIf(!testDatabaseUrl)('rider adjustments', () => {
  it('adds bonuses and deductions to the next payout, owner only', { timeout: 120_000 }, () =>
    inRollback((tx) =>
      withHarness(tx, async (h) => {
        const owner = await h.staff('owner');
        const dispatcher = await h.staff('dispatcher');
        const rider = await onlineRider(h, tx, dispatcher, 'Chamara Bandara', '+94771239050');
        const { order } = await deliveredCodOrder(h, tx, {
          dispatcher,
          rider,
          customerPhone: '+94773000090',
          key: 'adjust-0001',
        });
        const monday = lastMonday();
        const tuesday = new Date(`${monday}T10:00:00+05:30`);
        tuesday.setUTCDate(tuesday.getUTCDate() + 1);
        await tx.execute(
          sql`update orders set closed_at = ${tuesday.toISOString()} where id = ${order.id}`,
        );
        const payBefore = -(await balance(tx, 'rider_payable', rider.id));
        const cash = await balance(tx, 'rider_cash', rider.id);
        expect(cash).toBeGreaterThan(0);

        const adjust = (token: string, key: string, body: object) =>
          h.http('POST', `/admin/riders/${rider.id}/adjustments`, { token, key, body });
        expect(
          (
            await adjust(dispatcher, 'adjust-dispatch-1', {
              kind: 'bonus',
              amountCents: 50_000,
              reason: 'Rain',
            })
          ).status,
        ).toBe(403);
        expect(
          (
            await adjust(owner, 'adjust-toomuch-1', {
              kind: 'cash_shortfall',
              amountCents: cash + 100,
              reason: 'Short at handover',
            })
          ).body,
        ).toMatchObject({ error: 'invalid_input', maxCents: cash });
        await adjust(owner, 'adjust-bonus-1', {
          kind: 'bonus',
          amountCents: 50_000,
          reason: 'Rainy night',
        });
        await adjust(owner, 'adjust-deduct-1', {
          kind: 'deduction',
          amountCents: 20_000,
          reason: 'Lost delivery bag',
        });
        const detail = (
          await adjust(owner, 'adjust-short-1', {
            kind: 'cash_shortfall',
            amountCents: 10_000,
            reason: 'Short at handover',
          })
        ).body;
        expect(detail.adjustments.map((a: { kind: string }) => a.kind)).toEqual([
          'cash_shortfall',
          'deduction',
          'bonus',
        ]);
        expect(detail.cashOwedCents).toBe(cash - 10_000);
        // Operations agree: the cash held (for the cap and the nightly check) dropped too.
        expect(detail.cashHeldCents).toBe(cash - 10_000);
        expect(-(await balance(tx, 'rider_payable', rider.id))).toBe(payBefore + 50_000 - 30_000);

        // The rider sees them, with the reason.
        const earnings = (await h.http('GET', '/rider/earnings', { token: rider.token })).body;
        expect(earnings.adjustments).toHaveLength(3);
        expect(earnings.adjustments[2]).toMatchObject({ reason: 'Rainy night', settled: false });

        // They go on last week's statement once.
        await tx.execute(
          sql`update rider_adjustments set created_at = ${tuesday.toISOString()} where rider_id = ${rider.id}`,
        );
        const run = (
          await h.http('POST', '/admin/settlements/generate', {
            token: owner,
            body: { party: 'rider', periodStart: monday },
          })
        ).body.find((s: { partyId: string }) => s.partyId === rider.id);
        expect(run.totalCents).toBe(payBefore + 20_000);
        expect(run.totalCents).toBe(-(await balance(tx, 'rider_payable', rider.id)));
        const again = (
          await h.http('GET', '/rider/earnings', { token: rider.token })
        ).body.adjustments.every((a: { settled: boolean }) => a.settled);
        expect(again).toBe(true);
      }),
    ),
  );
});
