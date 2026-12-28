import { PUSH_STYLES } from '@oyo/shared';
import { useQuery } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { authApi, ApiRequestError } from '@/api';
import { setupNotificationChannels } from '@/push/channels';
import { colors } from '@/theme/tokens';

/*
 * Demo servers (DEMO_MODE=on in the API) have no SMS. The sign-in code comes back in the response
 * and shows here as a notification, and the welcome screen offers one-tap sign-in for each staff
 * role. Against a normal server none of this appears: /auth/demo answers 404.
 */

export function useDemoLogins() {
  return useQuery({
    queryKey: ['auth', 'demo'],
    // A failure (server asleep, or a normal server's 404) isn't cached as "no demo logins",
    // so the next visit to the welcome screen asks again.
    queryFn: async () => (await authApi.demoLogins()).logins,
    staleTime: Infinity,
    retry: (count, error) =>
      !(error instanceof ApiRequestError && error.status === 404) && count < 3,
  });
}

/** True when the server is a demo server (it offered one-tap sign-ins). */
export function useIsDemo(): boolean {
  return (useDemoLogins().data?.length ?? 0) > 0;
}

/**
 * Shows the code as a notification, the way an SMS would arrive. Returns false when notifications
 * aren't allowed, so the screen can show the code itself.
 */
export async function showDemoCode(code: string): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    let { granted } = await Notifications.getPermissionsAsync();
    if (!granted) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return false;
    await setupNotificationChannels();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Oyo Eats sign-in code',
        body: `${code} is your code. It expires in 5 minutes. (Demo: no SMS is sent.)`,
        color: colors.brand,
      },
      trigger: Platform.OS === 'android' ? { channelId: PUSH_STYLES.critical.channelId } : null,
    });
    return true;
  } catch {
    return false;
  }
}

export const DEMO_ROLE_LABEL: Record<string, string> = {
  restaurant_staff: 'Kitchen',
  rider: 'Rider',
  dispatcher: 'Dispatch',
  restaurant_owner: 'Restaurant owner',
  owner: 'Oyo admin',
};
