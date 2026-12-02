import {
  formatLkr,
  RIDER_ADJUSTMENT_KINDS,
  RIDER_ADJUSTMENT_LABELS,
  type AdminRiderDetail,
  type RiderAdjustmentKind,
  type RiderAdjustmentRecord,
} from '@oyo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { dispatchApi } from '@/api';
import { errorMessage } from '@/api/messages';
import { adminRiderKey } from '@/admin/queries';
import { rupeesToCents } from '@/admin/MenuItemForm';
import { Alert, Button, Card, Chip, Sheet, Text, TextField } from '@/components';
import { colors } from '@/theme/tokens';

const when = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Colombo',
  });

/** One adjustment as a line: "+ LKR 500 · Bonus · Rainy night". */
export function AdjustmentLine({ a }: { a: RiderAdjustmentRecord }) {
  const plus = a.kind === 'bonus';
  return (
    <View style={styles.line}>
      <View style={{ flex: 1 }}>
        <Text variant="strong">{`${RIDER_ADJUSTMENT_LABELS[a.kind]} · ${a.reason}`}</Text>
        <Text variant="small">{`${when(a.createdAt)} · ${a.createdBy}${a.settled ? ' · on a payout' : ' · next payout'}`}</Text>
      </View>
      <Text variant="strong" style={{ color: plus ? colors.brandSoft : colors.danger }}>
        {`${plus ? '+' : '−'}${formatLkr(a.amountCents)}`}
      </Text>
    </View>
  );
}

/** Owner: bonuses and deductions on a rider's next payout (ADM-14). */
export function RiderAdjustments({ rider, owner }: { rider: AdminRiderDetail; owner: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<RiderAdjustmentKind>('bonus');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(() => Crypto.randomUUID());
  const [problem, setProblem] = useState<string>();
  const add = useMutation({
    mutationFn: () =>
      dispatchApi.adjustRider(
        rider.id,
        { kind, amountCents: rupeesToCents(amount), reason: reason.trim() },
        key,
      ),
    onSuccess: (d) => {
      queryClient.setQueryData(adminRiderKey(rider.id), d);
      setOpen(false);
      setAmount('');
      setReason('');
      setKey(Crypto.randomUUID());
    },
  });
  if (!owner && !rider.adjustments.length) return null;
  const submit = () => {
    const cents = rupeesToCents(amount);
    if (!Number.isFinite(cents) || cents < 100) return setProblem('Enter the amount in rupees.');
    if (kind === 'cash_shortfall' && cents > rider.cashOwedCents)
      return setProblem(`The rider holds ${formatLkr(rider.cashOwedCents)} at most.`);
    if (reason.trim().length < 3) return setProblem('Say why, so the rider sees it.');
    setProblem(undefined);
    add.mutate();
  };
  return (
    <Card style={{ gap: 6 }}>
      <View style={styles.between}>
        <Text variant="strong">Pay adjustments</Text>
        {owner ? <Button small variant="ghost" label="Add" onPress={() => setOpen(true)} /> : null}
      </View>
      {rider.adjustments.length ? (
        rider.adjustments.map((a) => <AdjustmentLine key={a.id} a={a} />)
      ) : (
        <Text variant="small">None. Bonuses and deductions land on the next payout.</Text>
      )}
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <Text variant="h2">{`Adjust ${rider.name.split(' ')[0]}'s Pay`}</Text>
        <View style={styles.chips}>
          {RIDER_ADJUSTMENT_KINDS.map((k) => (
            <Pressable
              key={k}
              accessibilityRole="radio"
              accessibilityState={{ checked: kind === k }}
              onPress={() => setKind(k)}
            >
              <Chip label={RIDER_ADJUSTMENT_LABELS[k]} tone={kind === k ? 'on' : 'neutral'} />
            </Pressable>
          ))}
        </View>
        {kind === 'cash_shortfall' ? (
          <Text variant="small">{`Takes cash the rider still holds (${formatLkr(rider.cashOwedCents)}) out of their pay.`}</Text>
        ) : null}
        <TextField
          label="Amount"
          prefix="LKR"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
        />
        <TextField
          label="Reason"
          hint="The rider sees this"
          value={reason}
          onChangeText={setReason}
        />
        {problem || add.error ? (
          <Alert tone="danger" message={problem ?? errorMessage(add.error)} />
        ) : null}
        <Button
          label={kind === 'bonus' ? 'Add Bonus' : 'Take From Pay'}
          variant={kind === 'bonus' ? 'primary' : 'danger'}
          loading={add.isPending}
          onPress={submit}
        />
      </Sheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
