import { Logger } from '@nestjs/common';
import { PUSH_STYLES, type PushStyle } from '@oyo/shared';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  /** High priority wakes the phone (offers, new orders, rider assigned). */
  critical: boolean;
  /** Channel, sound and buttons on the phone (PUSH_STYLES); defaults from `critical`. */
  style?: PushStyle;
}

export interface PushResult {
  ok: boolean;
  /** Expo's ticket, to ask later whether Google or Apple took the message. */
  ticketId?: string;
  error?: string;
  /** The token is dead (app uninstalled): drop it. */
  unregistered?: boolean;
}

export interface PushSender {
  send(messages: PushMessage[]): Promise<PushResult[]>;
  /**
   * Receipts for earlier tickets: ok, an error, or missing (not ready yet). Senders without
   * receipts leave it out.
   */
  receipts?(ticketIds: string[]): Promise<Map<string, { ok: boolean; error?: string }>>;
}

/** Development: logs instead of sending. */
export class ConsolePushSender implements PushSender {
  private readonly log = new Logger('Push');
  async send(messages: PushMessage[]): Promise<PushResult[]> {
    for (const m of messages) this.log.log(`→ ${m.to.slice(0, 22)}… ${m.title}: ${m.body}`);
    return messages.map(() => ({ ok: true }));
  }
}

/** Expo's push service (FCM and APNs behind it). https://docs.expo.dev/push-notifications/sending-notifications/ */
export class ExpoPushSender implements PushSender {
  constructor(
    private readonly accessToken?: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(messages: PushMessage[]): Promise<PushResult[]> {
    const out: PushResult[] = [];
    // Expo takes up to 100 messages per request.
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      try {
        const res = await this.fetchImpl('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
          },
          body: JSON.stringify(
            batch.map((m) => {
              const style = PUSH_STYLES[m.style ?? (m.critical ? 'critical' : 'default')];
              return {
                to: m.to,
                title: m.title,
                body: m.body,
                data: m.data,
                sound: style.sound,
                priority: m.critical ? 'high' : 'default',
                channelId: style.channelId,
                ...(style.categoryId ? { categoryId: style.categoryId } : {}),
                // An offer is worthless after its minute; don't deliver it late.
                ...(m.style === 'job_offer' ? { ttl: 60 } : {}),
              };
            }),
          ),
          signal: AbortSignal.timeout(10_000),
        });
        const json = (await res.json()) as {
          data?: {
            status: 'ok' | 'error';
            id?: string;
            message?: string;
            details?: { error?: string };
          }[];
        };
        if (!res.ok || !json.data) throw new Error(`Expo push ${res.status}`);
        for (const t of json.data) {
          out.push(
            t.status === 'ok'
              ? { ok: true, ticketId: t.id }
              : {
                  ok: false,
                  error: t.details?.error ?? t.message ?? 'error',
                  unregistered: t.details?.error === 'DeviceNotRegistered',
                },
          );
        }
      } catch (e) {
        for (const _ of batch) out.push({ ok: false, error: String(e) });
      }
    }
    return out;
  }

  async receipts(ticketIds: string[]) {
    const out = new Map<string, { ok: boolean; error?: string }>();
    // Expo takes up to 1000 ids per request.
    for (let i = 0; i < ticketIds.length; i += 1000) {
      try {
        const res = await this.fetchImpl('https://exp.host/--/api/v2/push/getReceipts', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
          },
          body: JSON.stringify({ ids: ticketIds.slice(i, i + 1000) }),
          signal: AbortSignal.timeout(10_000),
        });
        const json = (await res.json()) as {
          data?: Record<string, { status: 'ok' | 'error'; details?: { error?: string } }>;
        };
        for (const [id, r] of Object.entries(json.data ?? {}))
          out.set(
            id,
            r.status === 'ok' ? { ok: true } : { ok: false, error: r.details?.error ?? 'error' },
          );
      } catch {
        // Try again on the next run.
      }
    }
    return out;
  }
}
