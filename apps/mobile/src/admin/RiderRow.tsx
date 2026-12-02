import { formatLkr, type CandidateRider } from '@oyo/shared';
import { Pressable, StyleSheet, View } from 'react-native';
import { Chip, Text } from '@/components';
import { colors, fonts } from '@/theme/tokens';

const REASON: Record<string, string> = {
  offline: 'Offline',
  paused: 'Paused',
  job_cap: 'At job cap',
  cash_cap: 'At cash cap',
  declined: 'Declined this',
};
const km = (m: number | null) => (m === null ? 'No location' : `${(m / 1000).toFixed(1)} km`);
const seen = (iso: string | null) => {
  if (!iso) return 'never seen';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  return s < 120 ? `ping ${s}s` : `ping ${Math.round(s / 60)} min`;
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** One rider to offer to (A03, A05): status, distance, load, cash, last ping. */
export function RiderRow({
  r,
  selected,
  onSelect,
}: {
  r: CandidateRider;
  selected: boolean;
  onSelect: () => void;
}) {
  const status = !r.eligible
    ? (REASON[r.reasons[0] ?? ''] ?? 'Unavailable')
    : r.activeJobs
      ? `${r.activeJobs} active`
      : 'Idle';
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: !r.eligible }}
      disabled={!r.eligible}
      onPress={onSelect}
      style={[styles.row, selected && styles.rowOn, !r.eligible && { opacity: 0.45 }]}
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{initials(r.name)}</Text>
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.between}>
          <Text variant="strong">{r.name}</Text>
          <Chip label={status} tone={!r.eligible ? 'neutral' : r.activeJobs ? 'info' : 'green'} />
        </View>
        <Text variant="small">
          {[
            km(r.distanceMeters),
            `${r.activeJobs} active`,
            `Cash ${formatLkr(r.cashHeldCents)}`,
            seen(r.lastSeenAt),
          ].join(' · ')}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowOn: { borderWidth: 2, borderColor: colors.brand },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 9999,
    backgroundColor: '#2d333c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.display700, fontSize: 15, color: colors.strong },
});
