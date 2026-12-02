import { PUSH_ACTIONS, PUSH_STYLES } from '@oyo/shared';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { colors } from '@/theme/tokens';

/*
 * Android notification channels and the action buttons (NOT-01), from PUSH_STYLES in
 * @oyo/shared so they match what the API sends. A channel's sound is fixed once created on a
 * phone, so a changed sound needs a new channel id.
 */

let ready: Promise<void> | null = null;

export function setupNotificationChannels(): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  ready ??= (async () => {
    if (Platform.OS === 'android') {
      for (const [key, s] of Object.entries(PUSH_STYLES)) {
        const loud = key !== 'default';
        await Notifications.setNotificationChannelAsync(s.channelId, {
          name: s.channelName,
          importance: loud
            ? Notifications.AndroidImportance.MAX
            : Notifications.AndroidImportance.DEFAULT,
          sound: s.sound,
          vibrationPattern:
            key === 'job_offer' || key === 'new_order' ? [0, 600, 250, 600, 250, 600] : [0, 250],
          lightColor: colors.brand,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          enableVibrate: true,
        });
      }
    }
    await Notifications.setNotificationCategoryAsync(PUSH_STYLES.job_offer.categoryId, [
      {
        identifier: PUSH_ACTIONS.accept,
        buttonTitle: 'Accept',
        options: { opensAppToForeground: true },
      },
      {
        identifier: PUSH_ACTIONS.open,
        buttonTitle: 'View',
        options: { opensAppToForeground: true },
      },
    ]);
    await Notifications.setNotificationCategoryAsync(PUSH_STYLES.new_order.categoryId, [
      {
        identifier: PUSH_ACTIONS.open,
        buttonTitle: 'Open Order',
        options: { opensAppToForeground: true },
      },
    ]);
  })().catch(() => {
    ready = null;
  });
  return ready;
}
