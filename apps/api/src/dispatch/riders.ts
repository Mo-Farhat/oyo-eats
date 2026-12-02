import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../db/client.js';
import { cashHandovers, offers, orders, riderAdjustments } from '../db/schema.js';

/** Open jobs per rider: assigned and not yet delivered. */
export async function activeJobs(tx: Tx, riderIds: string[]): Promise<Map<string, number>> {
  if (!riderIds.length) return new Map();
  const rows = await tx
    .select({ riderId: orders.riderId, n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(inArray(orders.riderId, riderIds), inArray(orders.status, ['active', 'picked_up'])))
    .groupBy(orders.riderId);
  return new Map(rows.map((r) => [r.riderId!, r.n]));
}

/**
 * COD cash a rider holds: cash collected on delivered orders minus cash handed to the office
 * (RID-12). The ledger takes this over with settlements (Milestone 4).
 */
export async function cashHeld(tx: Tx, riderIds: string[]): Promise<Map<string, number>> {
  if (!riderIds.length) return new Map();
  const [collected, handed, recovered] = await Promise.all([
    tx
      .select({
        riderId: orders.riderId,
        cents: sql<number>`coalesce(sum(${orders.cashCollectedCents}), 0)::bigint`,
      })
      .from(orders)
      .where(and(inArray(orders.riderId, riderIds), eq(orders.status, 'delivered')))
      .groupBy(orders.riderId),
    tx
      .select({
        riderId: cashHandovers.riderId,
        cents: sql<number>`coalesce(sum(${cashHandovers.amountCents}), 0)::bigint`,
      })
      .from(cashHandovers)
      .where(inArray(cashHandovers.riderId, riderIds))
      .groupBy(cashHandovers.riderId),
    // A shortfall taken from pay settles that cash too.
    tx
      .select({
        riderId: riderAdjustments.riderId,
        cents: sql<number>`coalesce(sum(${riderAdjustments.amountCents}), 0)::bigint`,
      })
      .from(riderAdjustments)
      .where(
        and(
          inArray(riderAdjustments.riderId, riderIds),
          eq(riderAdjustments.kind, 'cash_shortfall'),
        ),
      )
      .groupBy(riderAdjustments.riderId),
  ]);
  return new Map(
    riderIds.map((id) => [
      id,
      Number(collected.find((c) => c.riderId === id)?.cents ?? 0) -
        Number(handed.find((h) => h.riderId === id)?.cents ?? 0) -
        Number(recovered.find((r) => r.riderId === id)?.cents ?? 0),
    ]),
  );
}

/** This offer and, for a batch, its still-pending siblings (locked), answered together. */
export async function batchOffers(tx: Tx, offer: typeof offers.$inferSelect) {
  if (!offer.batchId) return [offer];
  return tx
    .select()
    .from(offers)
    .where(and(eq(offers.batchId, offer.batchId), eq(offers.outcome, 'pending')))
    .orderBy(offers.id)
    .for('update');
}
