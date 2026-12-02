import type { BroadcastInput } from '@oyo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { adminApi } from '@/api';
import { errorMessage } from '@/api/messages';
import {
  Alert,
  Button,
  Card,
  Chip,
  ConfirmSheet,
  IconButton,
  Screen,
  Text,
  TextField,
  Toggle,
} from '@/components';

const BROADCASTS = ['admin-broadcasts'] as const;
const AUDIENCE: Record<BroadcastInput['audience'], string> = {
  riders: 'All riders',
  restaurants: 'All restaurants',
  all: 'Riders and restaurants',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Colombo',
  });

/** A22 (ADM-22): an announcement or an urgent message to every rider and/or restaurant. */
export default function Broadcast() {
  const queryClient = useQueryClient();
  const history = useQuery({ queryKey: BROADCASTS, queryFn: adminApi.broadcasts });
  const [audience, setAudience] = useState<BroadcastInput['audience']>('riders');
  const [urgent, setUrgent] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [confirming, setConfirming] = useState(false);
  const send = useMutation({
    mutationFn: () =>
      adminApi.broadcast({ audience, urgent, title: title.trim(), body: body.trim() }),
    onSuccess: () => {
      setConfirming(false);
      setTitle('');
      setBody('');
      setUrgent(false);
      void queryClient.invalidateQueries({ queryKey: BROADCASTS });
    },
  });
  const ready = title.trim().length >= 3 && body.trim().length >= 3;
  return (
    <Screen
      top={
        <>
          <IconButton
            icon="back"
            label="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/more'))}
          />
          <Text variant="h2" accessibilityRole="header" style={{ flex: 1 }}>
            Broadcast
          </Text>
        </>
      }
      bodyStyle={{ gap: 12 }}
    >
      <Text variant="label">Send to</Text>
      <View style={styles.chips}>
        {(Object.keys(AUDIENCE) as BroadcastInput['audience'][]).map((a) => (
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
      <TextField label="Title" value={title} onChangeText={setTitle} maxLength={60} />
      <TextField
        label="Message"
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={300}
        hint="No phone numbers or addresses: notifications show on locked screens."
      />
      <View style={styles.row}>
        <Toggle label="Urgent" value={urgent} onChange={setUrgent} />
        <View style={{ flex: 1 }}>
          <Text variant="strong">Urgent</Text>
          <Text variant="small">Rings like a job alert; phones without push get an SMS.</Text>
        </View>
      </View>
      {send.error ? <Alert tone="danger" message={errorMessage(send.error)} /> : null}
      {send.data ? (
        <Alert tone="green" message={`Sent to ${send.data.recipients} logins.`} />
      ) : null}
      <Button
        label="Send"
        variant={urgent ? 'danger' : 'primary'}
        disabled={!ready}
        onPress={() => setConfirming(true)}
      />

      <Text variant="h3">Sent</Text>
      {history.data?.length === 0 ? <Text variant="muted">Nothing sent yet.</Text> : null}
      {history.data?.map((b) => (
        <Card key={b.id} tone={b.urgent ? 'danger' : 'default'} style={{ gap: 4 }}>
          <Text variant="strong">{b.title}</Text>
          <Text>{b.body}</Text>
          <Text variant="small">
            {`${AUDIENCE[b.audience]} · ${b.recipients} logins · ${b.sentBy} · ${when(b.sentAt)}`}
          </Text>
        </Card>
      ))}

      <ConfirmSheet
        visible={confirming}
        title={`Send to ${AUDIENCE[audience].toLowerCase()}?`}
        message={`“${title.trim()}” goes to every active login${urgent ? ' as an urgent alert' : ''}.`}
        confirmLabel="Send Now"
        danger={urgent}
        loading={send.isPending}
        onConfirm={() => send.mutate()}
        onCancel={() => setConfirming(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
