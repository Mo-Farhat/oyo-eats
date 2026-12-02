import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { riderApi } from '@/api';
import type { RiderJob } from '@oyo/shared';
import { ApiRequestError } from '@/api/client';

/*
 * The rider's offline queue (RID-08 on patchy signal): a pickup or delivery swiped with no
 * connection is kept on the phone, in order, and sent when the connection is back. The server's
 * answer decides: done, or already done (a retry after a lost reply), or refused (shown).
 */

export type OutboxItem =
  | { id: string; kind: 'pickup'; orderId: string; reference: string; at: string }
  | {
      id: string;
      kind: 'deliver';
      orderId: string;
      reference: string;
      at: string;
      body: { cashCollectedCents?: number; varianceReason?: string };
    };

type NewItem =
  | { kind: 'pickup'; orderId: string; reference: string }
  | {
      kind: 'deliver';
      orderId: string;
      reference: string;
      body: { cashCollectedCents?: number; varianceReason?: string };
    };

interface OutboxState {
  items: OutboxItem[];
  /** The last item the server refused, for the rider to sort out with dispatch. */
  refused: { reference: string; kind: OutboxItem['kind']; code: string } | null;
  add(item: NewItem): void;
  remove(id: string): void;
  setRefused(r: OutboxState['refused']): void;
}

export const useRiderOutbox = create<OutboxState>()(
  persist(
    (set, get) => ({
      items: [],
      refused: null,
      add: (item) =>
        set({
          items: [
            ...get().items,
            {
              ...item,
              id: `${Date.now()}-${Math.random()}`,
              at: new Date().toISOString(),
            } as OutboxItem,
          ],
        }),
      remove: (id) => set({ items: get().items.filter((i) => i.id !== id) }),
      setRefused: (refused) => set({ refused }),
    }),
    { name: 'oyo.rider.outbox', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

const send = (item: NewItem | OutboxItem) =>
  item.kind === 'pickup'
    ? riderApi.pickup(item.orderId)
    : riderApi.deliver(item.orderId, item.body);

const offline = (e: unknown) => e instanceof ApiRequestError && e.code === 'network_error';

/**
 * Sends now, or keeps it for later when there's no connection. Returns 'queued' when kept. Earlier
 * queued updates go first, so a delivery never reaches the server before its pickup.
 */
export async function sendOrQueue(item: NewItem): Promise<'sent' | 'queued'> {
  await flushOutbox();
  if (useRiderOutbox.getState().items.length) {
    useRiderOutbox.getState().add(item);
    return 'queued';
  }
  try {
    await send(item);
    return 'sent';
  } catch (e) {
    if (!offline(e)) throw e;
    useRiderOutbox.getState().add(item);
    return 'queued';
  }
}

let flushing: Promise<number> | null = null;

async function flushAll(): Promise<number> {
  let sent = 0;
  for (const item of [...useRiderOutbox.getState().items]) {
    try {
      await send(item);
      sent++;
    } catch (e) {
      if (offline(e)) break;
      // Already done (the first try got through but the reply was lost) counts as sent.
      if (!(e instanceof ApiRequestError && e.code === 'invalid_transition'))
        useRiderOutbox.getState().setRefused({
          reference: item.reference,
          kind: item.kind,
          code: e instanceof ApiRequestError ? e.code : 'error',
        });
    }
    useRiderOutbox.getState().remove(item.id);
  }
  return sent;
}

/** Sends what's waiting, oldest first; stops at the first sign of no connection. */
export function flushOutbox(): Promise<number> {
  if (!flushing)
    flushing = flushAll().finally(() => {
      flushing = null;
    });
  return flushing;
}

/** Jobs as the rider has left them: a queued pickup counts as picked up, a queued delivery as done. */
export function withOutbox(jobs: RiderJob[], items: OutboxItem[]): RiderJob[] {
  return jobs
    .filter((j) => !items.some((i) => i.kind === 'deliver' && i.orderId === j.orderId))
    .map((j) =>
      items.some((i) => i.kind === 'pickup' && i.orderId === j.orderId)
        ? { ...j, status: 'picked_up' as const }
        : j,
    );
}
