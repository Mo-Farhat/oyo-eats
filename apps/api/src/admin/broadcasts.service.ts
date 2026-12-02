import type { BroadcastInput, BroadcastRecord } from '@oyo/shared';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { AuthContext } from '../auth/auth.service.js';
import { PLATFORM, withScope, type Database } from '../db/client.js';
import { accounts, auditLog } from '../db/schema.js';
import { notify } from '../notifications/direct.js';

const ROLES = {
  riders: ['rider'],
  restaurants: ['restaurant_staff', 'restaurant_owner'],
  all: ['rider', 'restaurant_staff', 'restaurant_owner'],
} as const;

/**
 * ADM-22: the owner's announcements to every rider and/or restaurant login. Each one lands in their
 * notification list and as a push; an urgent one rings like a critical alert and falls back to SMS
 * for phones without push. Kept in the audit log, which is also the history.
 */
export class BroadcastsService {
  constructor(private readonly db: Database) {}

  send(auth: AuthContext, input: BroadcastInput): Promise<BroadcastRecord> {
    return withScope(this.db, PLATFORM, async (tx) => {
      const recipients = (
        await tx
          .select({ id: accounts.id })
          .from(accounts)
          .where(
            and(inArray(accounts.role, [...ROLES[input.audience]]), eq(accounts.status, 'active')),
          )
      ).map((a) => a.id);
      await notify(tx, recipients, {
        kind: input.urgent ? 'broadcast_urgent' : 'broadcast',
        title: input.title,
        body: input.body,
        data: { audience: input.audience },
        critical: input.urgent,
      });
      const [row] = await tx
        .insert(auditLog)
        .values({
          actorAccountId: auth.accountId,
          actorRole: auth.role,
          action: 'broadcast.sent',
          targetType: 'broadcast',
          targetId: input.audience,
          after: { ...input, recipients: recipients.length },
          deviceId: auth.deviceId,
        })
        .returning();
      const [me] = await tx
        .select({ name: accounts.displayName })
        .from(accounts)
        .where(eq(accounts.id, auth.accountId));
      return {
        id: String(row!.id),
        ...input,
        recipients: recipients.length,
        sentBy: me?.name ?? '',
        sentAt: row!.occurredAt.toISOString(),
      };
    });
  }

  list(): Promise<BroadcastRecord[]> {
    return withScope(this.db, PLATFORM, async (tx) => {
      const rows = await tx
        .select({ log: auditLog, name: accounts.displayName })
        .from(auditLog)
        .leftJoin(accounts, eq(accounts.id, auditLog.actorAccountId))
        .where(eq(auditLog.action, 'broadcast.sent'))
        .orderBy(desc(auditLog.occurredAt))
        .limit(30);
      return rows.map(({ log, name }) => {
        const a = (log.after ?? {}) as Partial<BroadcastRecord>;
        return {
          id: String(log.id),
          audience: a.audience ?? 'all',
          urgent: !!a.urgent,
          title: a.title ?? '',
          body: a.body ?? '',
          recipients: a.recipients ?? 0,
          sentBy: name ?? '',
          sentAt: log.occurredAt.toISOString(),
        };
      });
    });
  }
}
