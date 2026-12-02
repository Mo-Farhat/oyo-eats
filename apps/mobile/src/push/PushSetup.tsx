import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { authApi } from '@/api';
import type { Face } from '@/auth/session';
import { riderApi } from '@/api';
import { PUSH_ACTIONS } from '@oyo/shared';
import { setupNotificationChannels } from './channels';

/** Accept on a job-offer notification: accept, then open the job (or the home if it's gone). */
async function acceptFromNotification(data: { offerId?: string; orderId?: string }) {
  try {
    let offerId = data.offerId;
    // A pushed offer carries only the order; the waiting offer for it has the id.
    if (!offerId) {
      const state = await riderApi.state();
      if (state.offer?.orderId === data.orderId) offerId = state.offer?.id;
    }
    if (!offerId) throw new Error('gone');
    await riderApi.accept(offerId);
    router.push(`/job/${data.orderId}`);
  } catch {
    router.push('/rider');
  }
}

/** Show pushes while the app is open too (the in-app screens update live anyway). Not on web. */
/** Kinds that ring full screen inside the app already (job offers, new kitchen orders). */
const RINGS_IN_APP = new Set(['offer_sent', 'placed', 'slip_approved', 'restaurant_reminder']);

if (Platform.OS !== 'web')
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const data = (n.request.content.data ?? {}) as { kind?: string; audience?: string };
      // The customer's copy of "slip approved" is an ordinary update.
      const quiet =
        RINGS_IN_APP.has(data.kind ?? '') &&
        (data.audience === 'rider' || data.audience === 'restaurant');
      return {
        shouldShowBanner: !quiet,
        shouldShowList: true,
        shouldPlaySound: !quiet,
        shouldSetBadge: false,
      };
    },
  });

/** The token this phone registered, so sign-out can remove it. */
let registered: string | null = null;
export const currentPushToken = () => registered;

/**
 * Registers this phone for push once signed in (section 10). Needs a real device and the EAS
 * project id (`eas init`); until then it quietly does nothing and the in-app list still works.
 */
async function register(): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  const projectId =
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
    Constants.easConfig?.projectId;
  if (!projectId) return;
  // Channels before the permission prompt: Android 13 asks once the first channel exists.
  await setupNotificationChannels();
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== 'granted') return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await authApi.registerPush(token, Platform.OS === 'ios' ? 'ios' : 'android');
  registered = token;
}

/** Where a tapped notification should land, by face. */
function target(face: Face, data: { orderId?: string }): Href | null {
  const id = data.orderId;
  switch (face) {
    case 'customer':
      return id ? `/order/${id}` : '/orders';
    case 'rider':
      return '/rider';
    case 'restaurant':
      return id ? `/kitchen/${id}` : '/restaurant';
    case 'admin':
      return id ? `/ticket/${id}` : '/admin';
  }
}

/** Mounted once signed in: registers for push and opens the right screen when one is tapped. */
export function PushSetup({ face }: { face: Face }) {
  // Push is phones only; the web preview has no notification APIs.
  return Platform.OS === 'web' ? null : <PhonePush face={face} />;
}

function PhonePush({ face }: { face: Face }) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    register().catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!last) return;
    const data = last.notification.request.content.data as {
      orderId?: string;
      offerId?: string;
    };
    if (face === 'rider' && last.actionIdentifier === PUSH_ACTIONS.accept) {
      void acceptFromNotification(data);
      return;
    }
    const href = target(face, data);
    if (href) router.push(href);
  }, [last, face]);
  return null;
}
