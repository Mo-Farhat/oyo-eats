import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { RIDER_STATE } from './queries';
import { shiftReplies, startShift, stopShift, type ShiftStart } from './shift';
import { useLocationReporting } from './useLocationReporting';

/** How the shift is running, for the rider home's setup hints. */
export const useShiftMode = create<{ mode: ShiftStart | null; set(m: ShiftStart | null): void }>(
  (set) => ({ mode: null, set: (mode) => set({ mode }) }),
);

/**
 * Runs the shift service while the rider is online and stops it when they go offline. Falls back
 * to reporting from the open app when background location isn't allowed (or in Expo Go).
 */
export function useShift(online: boolean, onJob: boolean, currentOfferId: string | null) {
  const queryClient = useQueryClient();
  const mode = useShiftMode((s) => s.mode);
  const setMode = useShiftMode((s) => s.set);

  useEffect(() => {
    let cancelled = false;
    if (online)
      void startShift().then((m) => {
        if (!cancelled) setMode(m);
      });
    else {
      void stopShift();
      setMode(null);
    }
    return () => {
      cancelled = true;
    };
  }, [online, setMode]);

  // A check-in reply that changes things (a new offer, or set offline) refreshes the screens.
  useEffect(() => {
    const listener = (reply: { online: boolean; offer: { id: string } | null }) => {
      if (!reply.online || (reply.offer?.id ?? null) !== currentOfferId)
        void queryClient.invalidateQueries({ queryKey: RIDER_STATE });
    };
    shiftReplies.add(listener);
    return () => {
      shiftReplies.delete(listener);
    };
  }, [currentOfferId, queryClient]);

  // Back on screen: the full-screen alert takes over from the ringing notification.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      void Notifications.dismissNotificationAsync('oyo-job-offer').catch(() => {});
      void queryClient.invalidateQueries({ queryKey: RIDER_STATE });
    });
    return () => sub.remove();
  }, [queryClient]);

  useLocationReporting(online && mode !== 'running', onJob);
  return mode;
}
