import type { MenuGroupsInput, ModifierGroup } from '@oyo/shared';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Stepper, Text, TextField } from '@/components';

/** A choice group as typed: options one per line, "Name = extra price". */
export interface GroupDraft {
  name: string;
  required: boolean;
  maxSelect: number;
  options: string;
}

export const emptyGroup = (): GroupDraft => ({
  name: '',
  required: true,
  maxSelect: 1,
  options: '',
});

const rupees = (cents: number) => String(cents / 100);
const toCents = (s: string) => Math.round(Number(s.replace(/,/g, '').trim()) * 100);

export function draftsFrom(groups: ModifierGroup[]): GroupDraft[] {
  return groups.map((g) => ({
    name: g.name,
    required: g.minSelect > 0,
    maxSelect: g.maxSelect,
    options: g.options
      .map((o) => (o.priceCents ? `${o.name} = ${rupees(o.priceCents)}` : o.name))
      .join('\n'),
  }));
}

/** The drafts as the API takes them, or a message saying what to fix. */
export function parseDrafts(drafts: GroupDraft[]): MenuGroupsInput | string {
  const out: MenuGroupsInput = [];
  for (const d of drafts) {
    const lines = d.options
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!d.name.trim() && !lines.length) continue;
    if (!d.name.trim()) return 'Name each choice, e.g. "Size" or "Spice level".';
    if (!lines.length) return `Add at least one option to "${d.name.trim()}".`;
    const options = lines.map((l) => {
      const [n, p] = l.split('=').map((x) => x.trim());
      return { name: n ?? '', priceCents: p ? toCents(p) : 0 };
    });
    if (options.some((o) => !o.name || !Number.isFinite(o.priceCents) || o.priceCents < 0))
      return 'Write each option as "Name = extra price", e.g. "Large = 300".';
    const maxSelect = Math.min(Math.max(1, d.maxSelect), options.length);
    out.push({ name: d.name.trim(), minSelect: d.required ? 1 : 0, maxSelect, options });
  }
  return out;
}

/** Up to six choice groups for a dish (RES-08). */
export function GroupsEditor({
  drafts,
  onChange,
}: {
  drafts: GroupDraft[];
  onChange: (drafts: GroupDraft[]) => void;
}) {
  const set = (i: number, patch: Partial<GroupDraft>) =>
    onChange(drafts.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  return (
    <View style={{ gap: 10 }}>
      {drafts.map((d, i) => (
        <Card key={i} style={{ gap: 10 }}>
          <View style={styles.between}>
            <Text variant="strong">{`Choice ${i + 1}`}</Text>
            <Button
              small
              variant="ghost"
              label="Remove"
              onPress={() => onChange(drafts.filter((_, j) => j !== i))}
            />
          </View>
          <TextField
            label="Choice name"
            hint="e.g. Size"
            value={d.name}
            onChangeText={(name) => set(i, { name })}
          />
          <TextField
            label="Options"
            hint={'One per line: "Regular = 0", "Large = 300".'}
            value={d.options}
            onChangeText={(options) => set(i, { options })}
            multiline
            autoCapitalize="words"
          />
          <View style={styles.chips}>
            {[true, false].map((r) => (
              <Pressable
                key={String(r)}
                accessibilityRole="radio"
                accessibilityState={{ checked: d.required === r }}
                onPress={() => set(i, { required: r })}
              >
                <Chip
                  label={r ? 'Must pick' : 'Optional'}
                  tone={d.required === r ? 'on' : 'neutral'}
                />
              </Pressable>
            ))}
          </View>
          <View style={styles.between}>
            <Text style={{ flex: 1 }}>Customer can pick up to</Text>
            <Stepper
              label={`Most picks for ${d.name || `choice ${i + 1}`}`}
              value={d.maxSelect}
              min={1}
              max={10}
              onChange={(v) => set(i, { maxSelect: Math.max(1, v) })}
            />
          </View>
        </Card>
      ))}
      {drafts.length < 6 ? (
        <Button
          small
          variant="secondary"
          label="Add a Choice"
          onPress={() => onChange([...drafts, emptyGroup()])}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
