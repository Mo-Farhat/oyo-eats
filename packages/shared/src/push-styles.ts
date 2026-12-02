/*
 * How each kind of notification looks and sounds on the phone (NOT-01). The app creates the
 * Android channels and the action buttons with these ids; the API puts the same ids on each push.
 * Sound files live in apps/mobile/assets/sounds and are bundled by the expo-notifications plugin.
 */

export const PUSH_STYLES = {
  /** A rider's job offer: loudest, with Accept on the notification. */
  job_offer: {
    channelId: 'job-offers',
    channelName: 'Job offers',
    sound: 'offer.wav',
    categoryId: 'job-offer',
  },
  /** A new order for the kitchen. */
  new_order: {
    channelId: 'new-orders',
    channelName: 'New orders',
    sound: 'kitchen-bell.wav',
    categoryId: 'new-order',
  },
  /** Must not be missed, but not an alarm: rider assigned, an item ran out, needs a rider. */
  critical: {
    channelId: 'important',
    channelName: 'Important order updates',
    sound: 'chime.wav',
    categoryId: null,
  },
  default: {
    channelId: 'updates',
    channelName: 'Order updates',
    sound: 'chime.wav',
    categoryId: null,
  },
} as const;
export type PushStyle = keyof typeof PUSH_STYLES;

/** Which style a notification gets, from its kind (usually the order event) and audience. */
export function pushStyleFor(
  kind: string,
  audience: string | undefined,
  critical: boolean,
): PushStyle {
  if (kind === 'offer_sent' || kind === 'offer_reminder') return 'job_offer';
  if (
    audience === 'restaurant' &&
    critical &&
    ['placed', 'slip_approved', 'restaurant_reminder'].includes(kind)
  )
    return 'new_order';
  return critical ? 'critical' : 'default';
}

/** Action buttons on notifications (the identifiers the app listens for). */
export const PUSH_ACTIONS = { accept: 'accept', open: 'open' } as const;
