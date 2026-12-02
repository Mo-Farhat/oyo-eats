import AsyncStorage from '@react-native-async-storage/async-storage';
import * as IntentLauncher from 'expo-intent-launcher';
import { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { Button, Card, Text } from '@/components';
import { useShiftMode } from './useShift';

const BATTERY_KEY = 'oyo.rider.batteryHintDone';

/**
 * Setup the rider needs once for jobs to ring with the phone locked: location "all the time",
 * and (Android) battery set to unrestricted, since Xiaomi, Oppo, Vivo and Realme phones stop
 * background apps otherwise.
 */
export function ShiftHints({ online }: { online: boolean }) {
  const mode = useShiftMode((s) => s.mode);
  const [batteryDone, setBatteryDone] = useState(true);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    AsyncStorage.getItem(BATTERY_KEY)
      .then((v) => setBatteryDone(v === '1'))
      .catch(() => setBatteryDone(false));
  }, []);
  if (!online || Platform.OS === 'web') return null;

  const doneBattery = () => {
    setBatteryDone(true);
    void AsyncStorage.setItem(BATTERY_KEY, '1').catch(() => {});
  };

  return (
    <View style={{ gap: 10 }}>
      {mode === 'foreground_only' ? (
        <Card tone="warn" style={{ gap: 8 }}>
          <Text variant="strong">Jobs won’t ring with the phone locked</Text>
          <Text variant="small">
            Set Oyo Eats location to “Allow all the time”. You still only share it while you’re
            online.
          </Text>
          <Button
            small
            variant="secondary"
            label="Open Settings"
            onPress={() => void Linking.openSettings()}
          />
        </Card>
      ) : null}
      {mode === 'running' && Platform.OS === 'android' && !batteryDone ? (
        <Card style={{ gap: 8 }}>
          <Text variant="strong">One more step for locked-screen jobs</Text>
          <Text variant="small">
            In the list that opens, find Oyo Eats and choose “Don’t optimise” (on some phones:
            Battery → Unrestricted). Otherwise the phone may stop the app while you ride.
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              small
              label="Open Battery Settings"
              onPress={() => {
                void IntentLauncher.startActivityAsync(
                  IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS,
                )
                  .catch(() => Linking.openSettings())
                  .finally(doneBattery);
              }}
            />
            <Button small variant="ghost" label="Done" onPress={doneBattery} />
          </View>
        </Card>
      ) : null}
    </View>
  );
}
