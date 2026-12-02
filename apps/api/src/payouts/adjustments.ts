import {
  formatLkr,
  RIDER_ADJUSTMENT_LABELS,
  type RiderAdjustmentInput,
  type RiderAdjustmentRecord,
} from '@oyo/shared';
import { desc, eq, sql } from 'drizzle-orm';
import type { AuthContext } from '../auth/auth.service.js';
import { ApiError } from '../common/api-error.js';
import type { Tx } from '../db/client.js';
import { accounts, auditLog, riderAdjustments, riders, settlementLines } from '../db/schema.js';
import { balance, postRiderAdjustment } from '../ledger/ledger.js';
import { notify } from '../notifications/direct.js';

/** A rider's bonuses and deductions, newest first. */
export async function adjustmentsFor(tx: Tx, riderId: string): Promise<RiderAdjustmentRecord[]> {
  const rows = await tx
    .select({
      a: riderAdjustments,
      by: accounts.displayName,
      settled: sql<boolean>`exists (select 1 from ${settlementLines} l where l.adjustment_id = ${riderAdjustments.id})`,
    })
    .from(riderAdjustments)
    .innerJoin(accounts, eq(accounts.id, riderAdjustments.createdBy))
    .where(eq(riderAdjustments.riderId, riderId))
    .orderBy(desc(riderAdjustments.createdAt), desc(riderAdjustments.id))
    .limit(30);
  return rows.map(({ a, by, settled }) => ({
    id: a.id,
    kind: a.kind as RiderAdjustmentRecord['kind'],
    amountCents: a.amountCents,
    reason: a.reason,
    createdBy: by,
    createdAt: a.createdAt.toISOString(),
    settled,
  }));
}

/** Cash the rider still holds (ledger): the most a shortfall deduction can recover. */
export async function cashOwed(tx: Tx, riderId: string) {
  return Math.max(0, await balance(tx, 'rider_cash', riderId));
}

/**
 * Records a bonus or deduction (owner only, ADM-14): ledger, audit and a note to the rider, all in
 * the caller's transaction. It goes on the rider's next statement.
 */
export async function recordAdjustment(
  tx: Tx,
  auth: AuthContext,
  riderId: string,
  input: RiderAdjustmentInput,
): Promise<string> {
  // One at a time per rider, so two shortfall deductions can't both take the same cash.
  const [rider] = await tx
    .select({ id: riders.accountId })
    .from(riders)
    .where(eq(riders.accountId, riderId))
    .for('update');
  if (!rider) throw new ApiError('not_found', { what: 'rider' });
  if (input.kind === 'cash_shortfall') {
    const owed = await cashOwed(tx, riderId);
    if (input.amountCents > owed)
      throw new ApiError('invalid_input', { field: 'amountCents', maxCents: owed });
  }
  const [row] = await tx
    .insert(riderAdjustments)
    .values({
      riderId,
      kind: input.kind,
      amountCents: input.amountCents,
      reason: input.reason,
      createdBy: auth.accountId,
    })
    .returning({ id: riderAdjustments.id });
  await postRiderAdjustment(tx, {
    id: row!.id,
    riderId,
    kind: input.kind,
    amountCents: input.amountCents,
    actorId: auth.accountId,
  });
  await tx.insert(auditLog).values({
    actorAccountId: auth.accountId,
    actorRole: auth.role,
    action: `rider.${input.kind}`,
    targetType: 'rider',
    targetId: riderId,
    after: { amountCents: input.amountCents, reason: input.reason },
    deviceId: auth.deviceId,
  });
  await notify(tx, [riderId], {
    kind: 'rider_adjustment',
    title: `${RIDER_ADJUSTMENT_LABELS[input.kind]}: ${input.kind === 'bonus' ? '+' : '−'}${formatLkr(input.amountCents)}`,
    body: `${input.reason}. It shows on your next payout.`,
    data: { audience: 'rider' },
  });
  return row!.id;
}

/** Adjustments not yet on a statement, as statement lines (signed). */
export async function unsettledAdjustments(tx: Tx, end: Date) {
  const rows = await tx
    .select()
    .from(riderAdjustments)
    .where(
      sql`${riderAdjustments.createdAt} < ${end.toISOString()} and not exists (
        select 1 from ${settlementLines} l where l.adjustment_id = ${riderAdjustments.id})`,
    );
  return rows.map((a) => ({
    adjustmentId: a.id,
    partyId: a.riderId,
    amountCents: a.kind === 'bonus' ? a.amountCents : -a.amountCents,
    description: `${RIDER_ADJUSTMENT_LABELS[a.kind as keyof typeof RIDER_ADJUSTMENT_LABELS] ?? a.kind}: ${a.reason}`,
  }));
}
