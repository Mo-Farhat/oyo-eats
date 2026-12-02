import type { NotificationTemplates } from '@oyo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { adminApi } from '@/api';
import { errorMessage } from '@/api/messages';
import { Alert, Button, Card, Chip, IconButton, Screen, Text, TextField } from '@/components';

const TEMPLATES = ['admin-templates'] as const;
type Audience = NotificationTemplates['catalog'][number]['audience'];
const AUDIENCE: Record<Audience, string> = {
  customer: 'Customers',
  rider: 'Riders',
  restaurant: 'Restaurants',
  dispatch: 'Office',
};
const EVENT: Record<string, string> = {
  placed: 'New order',
  slip_uploaded: 'Slip uploaded',
  slip_approved: 'Payment confirmed',
  slip_rejected: 'Slip rejected',
  payment_expired: 'Payment window passed',
  restaurant_accepted: 'Order accepted',
  restaurant_rejected: 'Order rejected',
  restaurant_timed_out: 'Restaurant didn’t answer',
  marked_ready: 'Food ready',
  offer_sent: 'Job offer',
  offer_accepted: 'Rider assigned',
  offer_declined: 'Offer declined',
  offer_expired: 'Offer timed out',
  assignment_cancelled: 'Rider taken off',
  picked_up: 'Picked up',
  delivered: 'Delivered',
  cancelled_by_customer: 'Cancelled by customer',
  cancelled_by_admin: 'Cancelled by Oyo Eats',
  item_unavailable: 'Item ran out',
  item_change_resolved: 'Item change answered',
  cancelled_items_unavailable: 'Nothing left to make',
  delivery_failed: 'Delivery failed',
};

/** NOT-05: the owner's wording for each message, with placeholders. Blank keeps the default. */
export default function Templates() {
  const queryClient = useQueryClient();
  const data = useQuery({ queryKey: TEMPLATES, queryFn: adminApi.templates });
  const [audience, setAudience] = useState<Audience>('customer');
  const [draft, setDraft] = useState<NotificationTemplates['overrides']>({});
  useEffect(() => {
    if (data.data) setDraft(data.data.overrides);
  }, [data.data]);
  const save = useMutation({
    mutationFn: () => adminApi.saveTemplates(draft),
    onSuccess: (d) => queryClient.setQueryData(TEMPLATES, d),
  });
  const d = data.data;
  const set = (key: string, field: 'title' | 'body', text: string) =>
    setDraft((x) => ({ ...x, [key]: { ...x[key], [field]: text } }));
  const changed = d && JSON.stringify(draft) !== JSON.stringify(d.overrides);
  return (
    <Screen
      top={
        <>
          <IconButton
            icon="back"
            label="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
          />
          <Text variant="h2" accessibilityRole="header" style={{ flex: 1 }}>
            Message Wording
          </Text>
        </>
      }
      bodyStyle={{ gap: 12 }}
    >
      <Text variant="muted">
        Change what notifications say. Leave a field empty to keep the default. Pushes show on
        locked screens, so don’t add phone numbers or addresses.
      </Text>
      {d ? (
        <View style={styles.chips}>
          {Object.entries(d.variables).map(([k, v]) => (
            <Chip key={k} label={`{${k}} ${v}`} />
          ))}
        </View>
      ) : null}
      <View style={styles.chips}>
        {(Object.keys(AUDIENCE) as Audience[]).map((a) => (
          <Pressable
            key={a}
            accessibilityRole="radio"
            accessibilityState={{ checked: audience === a }}
            onPress={() => setAudience(a)}
          >
            <Chip label={AUDIENCE[a]} tone={audience === a ? 'on' : 'neutral'} />
          </Pressable>
        ))}
      </View>
      {data.error || save.error ? (
        <Alert tone="danger" message={errorMessage(data.error ?? save.error)} />
      ) : null}
      {d?.catalog
        .filter((c) => c.audience === audience)
        .map((c) => (
          <Card key={c.key} style={{ gap: 8 }}>
            <View style={styles.between}>
              <Text variant="strong">{EVENT[c.event] ?? c.event}</Text>
              {c.critical ? <Chip tone="warn" label="Important" /> : null}
            </View>
            <TextField
              label="Title"
              hint={`Default: ${c.title}`}
              value={draft[c.key]?.title ?? ''}
              onChangeText={(t) => set(c.key, 'title', t)}
              maxLength={80}
            />
            <TextField
              label="Message"
              hint={`Default: ${c.body}`}
              value={draft[c.key]?.body ?? ''}
              onChangeText={(t) => set(c.key, 'body', t)}
              maxLength={300}
              multiline
            />
          </Card>
        ))}
      <Button
        label="Save Wording"
        disabled={!changed}
        loading={save.isPending}
        onPress={() => save.mutate()}
      />
      {save.isSuccess && !changed ? <Alert tone="green" message="Saved." /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
