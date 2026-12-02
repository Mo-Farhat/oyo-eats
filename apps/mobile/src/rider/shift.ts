import { formatLkr, PUSH_STYLES, type RiderLocationResponse, type RiderOffer } from '@oyo/shared';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { riderApi } from '@/api';
import { useSession } from '@/auth/session';
import { setupNotificationChannels } from '@/push/channels';
import { colors } from '@/theme/tokens';

/*
 * The rider's shift service (RID-10, R03 with the phone locked). While online, the phone reports
 * its position every ~10 s from a foreground service (the "on shift" notification), which keeps
 * the app alive with the screen off. Each reply says whether an offer is waiting; if the app
 * isn't on screen, this rings it as a notification with the offer sound and an Accept button,
 * again every few seconds until it is answered or expires. This works without push, so a slow or
 * missing push can't make a rider miss a job.
 *
 * Needs a development or store build; in Expo Go and on web the in-app reporting is used instead.
 */

export const SHIFT_TASK = 'oyo-rider-shift';
const OFFER_NOTIFICATION = 'oyo-job-offer';
const RING_EVERY_MS = 8_000;

let ringing: { offerId: string; at: number } | null = null;

/** Screens listen for check-in replies (a new offer, or set offline by dispatch). */
export const shiftReplies = new Set<(reply: RiderLocationResponse) => void>();

async function ring(offer: RiderOffer | null) {
  if (!offer) {
    if (ringing) await Notifications.dismissNotificationAsync(OFFER_NOTIFICATION).catch(() => {});
    ringing = null;
    return;
  }
  // On screen, the full-screen offer alert rings instead.
  if (AppState.currentState === 'active') return;
  const now = Date.now();
  if (ringing?.offerId === offer.id && now - ringing.at < RING_EVERY_MS) return;
  ringing = { offerId: offer.id, at: now };
  const left = Math.max(0, Math.round((new Date(offer.expiresAt).getTime() - now) / 1000));
  if (left === 0) return;
  await setupNotificationChannels();
  await Notifications.scheduleNotificationAsync({
    identifier: OFFER_NOTIFICATION,
    content: {
      title: offer.batch
        ? `New batch · ${offer.batch.orders.length} orders`
        : `New job · ${offer.restaurant.name}`,
      body: `${offer.collectCents ? `Collect ${formatLkr(offer.collectCents)}` : 'Prepaid'} · You earn ${formatLkr(offer.payoutCents)} · ${left} s to answer`,
      data: { kind: 'offer_sent', audience: 'rider', orderId: offer.orderId, offerId: offer.id },
      sound: PUSH_STYLES.job_offer.sound,
      categoryIdentifier: PUSH_STYLES.job_offer.categoryId,
      priority: Notifications.AndroidNotificationPriority.MAX,
      interruptionLevel: 'timeSensitive',
      color: colors.brand,
      autoDismiss: true,
    },
    trigger: Platform.OS === 'android' ? { channelId: PUSH_STYLES.job_offer.channelId } : null,
  });
}

async function checkIn(location: Location.LocationObject) {
  const session = useSession.getState();
  // Started by the system with the app closed: load the saved sign-in first.
  if (session.status === 'loading') await session.hydrate();
  if (!useSession.getState().session) return stopShift();
  const reply = await riderApi.location({
    lat: location.coords.latitude,
    lng: location.coords.longitude,
    mock: location.mocked ?? false,
  });
  for (const listener of shiftReplies) listener(reply);
  if (!reply.online) return stopShift();
  await ring(reply.offer);
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
    SHIFT_TASK,
    async ({ data, error }) => {
      const last = data?.locations?.at(-1);
      if (error || !last) return;
      // A missed check-in shows as "signal lost" to dispatch; the next one tries again.
      await checkIn(last).catch(() => {});
    },
  );
}

export type ShiftStart = 'running' | 'foreground_only' | 'denied';

/**
 * Starts the shift service. Asks for "Allow all the time" (Android) / "Always" (iOS); with only
 * "while using", location is reported in the app alone and offers ring by push.
 */
export async function startShift(): Promise<ShiftStart> {
  if (Platform.OS === 'web') return 'foreground_only';
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return 'denied';
  const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
  if (!bg?.granted) return 'foreground_only';
  try {
    if (await Location.hasStartedLocationUpdatesAsync(SHIFT_TASK)) return 'running';
    await Location.startLocationUpdatesAsync(SHIFT_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: 10_000,
      distanceInterval: 0,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.OtherNavigation,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Oyo Eats: on shift',
        notificationBody: 'Sharing your location with dispatch while you are online.',
        notificationColor: colors.brand,
        killServiceOnDestroy: false,
      },
    });
    return 'running';
  } catch {
    // Expo Go can't run background location; the in-app reporting covers it.
    return 'foreground_only';
  }
}

export async function stopShift(): Promise<void> {
  if (Platform.OS === 'web') return;
  ringing = null;
  await Notifications.dismissNotificationAsync(OFFER_NOTIFICATION).catch(() => {});
  try {
    if (await Location.hasStartedLocationUpdatesAsync(SHIFT_TASK))
      await Location.stopLocationUpdatesAsync(SHIFT_TASK);
  } catch {
    // Not running.
  }
}

export async function shiftRunning(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  return Location.hasStartedLocationUpdatesAsync(SHIFT_TASK).catch(() => false);
}
