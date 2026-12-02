import { formatLkr } from '@oyo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { dispatchApi } from '@/api';
import { errorMessage } from '@/api/messages';
import { DISPATCH_BOARD } from '@/admin/queries';
import { RiderRow } from '@/admin/RiderRow';
import { Alert, BottomBar, Button, Card, Chip, IconButton, Screen, Text } from '@/components';
import { colors, fonts } from '@/theme/tokens';

/** A05 (ADM-04): 2-3 orders as one run: the stop order, combined pay, and one rider. */
export default function BatchBuilder() {
  const { ids } = useLocalSearchParams<{ ids: string }>();
  const orderIds = (ids ?? '').split(',').filter(Boolean);
  const queryClient = useQueryClient();
  const [riderId, setRiderId] = useState<string>();
  const preview = useQuery({
    queryKey: ['batch-preview', ids],
    queryFn: () => dispatchApi.batchPreview(orderIds),
    refetchInterval: 10_000,
    enabled: orderIds.length >= 2,
  });
  const send = useMutation({
    mutationFn: () => dispatchApi.batchOffer(orderIds, riderId!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: DISPATCH_BOARD });
      router.replace('/admin');
    },
  });
  const p = preview.data;
  return (
    <Screen
      top={
        <>
          <IconButton
            icon="back"
            label="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))}
          />
          <Text variant="h2" accessibilityRole="header" style={{ flex: 1 }}>
            {`Batch of ${orderIds.length}`}
          </Text>
        </>
      }
      bodyStyle={{ gap: 12 }}
      footer={
        <BottomBar>
          <Button
            label={riderId ? 'Offer Batch' : 'Pick a Rider'}
            disabled={!riderId || !p}
            loading={send.isPending}
            onPress={() => send.mutate()}
          />
        </BottomBar>
      }
    >
      {preview.error ? <Alert tone="danger" message={errorMessage(preview.error)} /> : null}
      {send.error ? <Alert tone="danger" message={errorMessage(send.error)} /> : null}
      {p ? (
        <>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {p.stops.map((s, i) => (
              <View key={`${s.kind}-${s.orderId}`} style={styles.stop}>
                <View
                  style={[styles.num, s.kind === 'dropoff' && { backgroundColor: colors.raise }]}
                >
                  <Text style={styles.numText}>{i + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="strong">
                    {s.kind === 'pickup' ? `Pick up · ${s.place}` : 'Drop off'}
                  </Text>
                  <Text variant="small">{`#${s.reference}`}</Text>
                </View>
              </View>
            ))}
          </Card>
          <View style={styles.stats}>
            <Chip label={`${(p.routeMeters / 1000).toFixed(1)} km straight line`} />
            <Chip tone="green" label={`Rider earns ${formatLkr(p.payoutCents)}`} />
          </View>
          <Text variant="small">
            Each customer still sees only their own order. The rider accepts or declines the whole
            batch.
          </Text>
          <Text variant="label">Offer to</Text>
          {p.candidates.map((r) => (
            <RiderRow
              key={r.id}
              r={r}
              selected={riderId === r.id}
              onSelect={() => setRiderId(r.id)}
            />
          ))}
          {p.candidates.every((c) => !c.eligible) ? (
            <Alert message="No rider can take all of these right now. Try fewer orders." />
          ) : null}
        </>
      ) : !preview.error ? (
        <Text variant="muted">Loading…</Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  num: {
    width: 30,
    height: 30,
    borderRadius: 9999,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { fontFamily: fonts.display700, color: '#ffffff', fontSize: 14 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
