import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, Pressable } from 'react-native';
import { Alert } from '@/components';
import { RIDER_STATE } from './queries';
import { flushOutbox, useRiderOutbox } from './outbox';
import { shiftReplies } from './shift';

/** Keeps trying to send queued updates: every 15 s, on coming back to the app, on each check-in. */
export function useOutboxFlush() {
  const queryClient = useQueryClient();
  const waiting = useRiderOutbox((s) => s.items.length);
  useEffect(() => {
    const run = () =>
      void flushOutbox().then((n) => {
        if (n) void queryClient.invalidateQueries({ queryKey: RIDER_STATE });
      });
    const listener = () => run();
    shiftReplies.add(listener);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    const t = waiting ? setInterval(run, 15_000) : null;
    if (waiting) run();
    return () => {
      shiftReplies.delete(listener);
      sub.remove();
      if (t) clearInterval(t);
    };
  }, [waiting, queryClient]);
}

const KIND = { pickup: 'pickup', deliver: 'delivery' } as const;

/** Tells the rider what's waiting to send, or what the server refused. */
export function OutboxBanner() {
  const items = useRiderOutbox((s) => s.items);
  const refused = useRiderOutbox((s) => s.refused);
  const clear = useRiderOutbox((s) => s.setRefused);
  if (refused)
    return (
      <Pressable accessibilityRole="button" accessibilityHint="Dismiss" onPress={() => clear(null)}>
        <Alert
          tone="danger"
          message={`The ${KIND[refused.kind]} for #${refused.reference} couldn't be saved (${refused.code}). Call dispatch. Tap to dismiss.`}
        />
      </Pressable>
    );
  if (!items.length) return null;
  return (
    <Alert
      tone="warn"
      message={`No connection. ${items.length === 1 ? `The ${KIND[items[0]!.kind]} for #${items[0]!.reference} is` : `${items.length} updates are`} saved on this phone and will send by itself.`}
    />
  );
}
