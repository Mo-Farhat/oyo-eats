import type { MenuItemInput } from '@oyo/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Alert, Button, Chip, Text, TextField } from '@/components';
import { GroupsEditor, parseDrafts, type GroupDraft } from '@/restaurant/GroupsEditor';

/** "1,250" or "1250.50" rupees to cents; NaN when it isn't a number. */
export const rupeesToCents = (s: string) => Math.round(Number(s.replace(/,/g, '').trim()) * 100);

/**
 * A menu item: entered by the owner (approved at once, ADM-12) or by a restaurant (waits for
 * approval). Choice groups are written one option per line, "Name = extra price".
 */
export function MenuItemForm({
  categories,
  busy,
  onSubmit,
  title = 'Add Menu Item',
  submitLabel = 'Add Item',
  initialCategoryId,
}: {
  categories: { id: string; name: string }[];
  busy: boolean;
  onSubmit: (input: MenuItemInput) => void;
  title?: string | null;
  submitLabel?: string;
  initialCategoryId?: string;
}) {
  const [categoryId, setCategoryId] = useState(initialCategoryId ?? categories[0]?.id);
  if (!categoryId && categories[0]) setCategoryId(categories[0].id);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [groups, setGroups] = useState<GroupDraft[]>([]);
  const [problem, setProblem] = useState<string>();

  const submit = () => {
    const priceCents = rupeesToCents(price);
    if (!categoryId) return setProblem('Add a category first.');
    if (!name.trim()) return setProblem('Give the item a name.');
    if (!Number.isFinite(priceCents) || priceCents < 100)
      return setProblem('Enter the price in rupees, e.g. 950.');
    const parsed = parseDrafts(groups);
    if (typeof parsed === 'string') return setProblem(parsed);
    setProblem(undefined);
    onSubmit({
      categoryId,
      name: name.trim(),
      description: description.trim() || undefined,
      priceCents,
      dietaryTags: [],
      groups: parsed,
    });
  };

  return (
    <View style={{ gap: 12 }}>
      {title ? <Text variant="h2">{title}</Text> : null}
      <Text variant="label">Category</Text>
      <View style={styles.chips}>
        {categories.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: c.id === categoryId }}
            onPress={() => setCategoryId(c.id)}
          >
            <Chip label={c.name} tone={c.id === categoryId ? 'on' : 'neutral'} />
          </Pressable>
        ))}
      </View>
      <TextField label="Name" value={name} onChangeText={setName} />
      <TextField
        label="Description (optional)"
        value={description}
        onChangeText={setDescription}
        multiline
      />
      <TextField
        label="Price"
        prefix="LKR"
        value={price}
        onChangeText={setPrice}
        keyboardType="decimal-pad"
      />
      <Text variant="h3">Choices (optional)</Text>
      <GroupsEditor drafts={groups} onChange={setGroups} />
      {problem ? <Alert tone="danger" message={problem} /> : null}
      <Button label={submitLabel} loading={busy} onPress={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
