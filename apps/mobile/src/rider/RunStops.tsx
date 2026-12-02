import { planRun, type RiderJob } from '@oyo/shared';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from '@/components';
import { colors, fonts } from '@/theme/tokens';

/**
 * R09 (RID-09): a batch run as an ordered stop list, pick-ups then drop-offs, one status each.
 * The next stop is highlighted; tapping a stop opens that order's job screen.
 */
export function RunStops({ jobs }: { jobs: RiderJob[] }) {
  const stops = planRun(
    jobs.map((j) => ({
      orderId: j.orderId,
      restaurantId: j.restaurant.name,
      restaurant: { lat: j.restaurant.lat, lng: j.restaurant.lng },
      customer: { lat: j.customer.lat, lng: j.customer.lng },
    })),
  );
  const done = (s: (typeof stops)[number]) => {
    const job = jobs.find((j) => j.orderId === s.orderId);
    return s.kind === 'pickup' ? job?.status === 'picked_up' : !job;
  };
  const next = stops.findIndex((s) => !done(s));
  return (
    <View style={{ gap: 0 }}>
      <Text variant="h3">{`Batch run · ${jobs.length} orders`}</Text>
      {stops.map((s, i) => {
        const job = jobs.find((j) => j.orderId === s.orderId)!;
        const isDone = done(s);
        const isNext = i === next;
        return (
          <Pressable
            key={`${s.kind}-${s.orderId}`}
            accessibilityRole="button"
            accessibilityLabel={`Stop ${i + 1}: ${s.kind === 'pickup' ? `pick up at ${job.restaurant.name}` : `drop off for ${job.customer.firstName}`}${isDone ? ', done' : ''}`}
            onPress={() => router.push(`/job/${s.orderId}`)}
            style={[styles.stop, isNext && styles.next]}
          >
            <View
              style={[
                styles.num,
                isDone && { backgroundColor: colors.raise },
                s.kind === 'dropoff' && !isDone && { backgroundColor: colors.info },
              ]}
            >
              {isDone ? (
                <Icon name="check" size={16} color="#ffffff" />
              ) : (
                <Text style={styles.numText}>{i + 1}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="strong" style={isDone ? { color: colors.muted } : undefined}>
                {s.kind === 'pickup'
                  ? `Pick up · ${job.restaurant.name}`
                  : `Drop off · ${job.customer.firstName}`}
              </Text>
              <Text variant="small">
                {`#${job.reference}${s.kind === 'pickup' && job.kitchenStatus !== 'ready' && !isDone ? ' · still cooking' : ''}${s.kind === 'dropoff' && job.collectCents ? ' · collect cash' : ''}`}
              </Text>
            </View>
            <Icon name="chevron" size={18} color={colors.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  next: { backgroundColor: colors.brandTint },
  num: {
    width: 30,
    height: 30,
    borderRadius: 9999,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { fontFamily: fonts.display700, color: '#ffffff', fontSize: 14 },
});
