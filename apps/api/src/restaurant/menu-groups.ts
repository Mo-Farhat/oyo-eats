import type { MenuGroupsInput, ModifierGroup } from '@oyo/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { Tx } from '../db/client.js';
import { modifierGroups, modifiers } from '../db/schema.js';

/** Live groups in the shape a change request stores. */
export function toGroupsInput(groups: ModifierGroup[]): MenuGroupsInput {
  return groups.map((g) => ({
    name: g.name,
    minSelect: g.minSelect,
    maxSelect: g.maxSelect,
    options: g.options.map((o) => ({ name: o.name, priceCents: o.priceCents })),
  }));
}

export const sameGroups = (a: MenuGroupsInput, b: MenuGroupsInput) =>
  JSON.stringify(a) === JSON.stringify(b);

/** For the reviewer: "Extra egg +100" style lines. */
export function summarizeGroups(groups: MenuGroupsInput) {
  return groups.map((g) => ({
    name: g.name,
    required: g.minSelect > 0,
    options: g.options.map((o) => (o.priceCents ? `${o.name} +${o.priceCents / 100}` : o.name)),
  }));
}

/**
 * Replaces a dish's choice groups (an approved edit, ADM-12). Options keep their sold-out switch
 * when the group and option names match. Orders keep their own copy of what was chosen, so
 * removing options doesn't touch past orders; a cart holding a removed option is re-quoted.
 */
export async function replaceGroups(
  tx: Tx,
  tenantId: string,
  menuItemId: string,
  groups: MenuGroupsInput,
): Promise<void> {
  const old = await tx
    .select()
    .from(modifierGroups)
    .where(and(eq(modifierGroups.menuItemId, menuItemId), eq(modifierGroups.tenantId, tenantId)));
  const oldOptions = old.length
    ? await tx
        .select()
        .from(modifiers)
        .where(
          inArray(
            modifiers.groupId,
            old.map((g) => g.id),
          ),
        )
    : [];
  const soldOut = new Set(
    oldOptions
      .filter((o) => o.soldOut)
      .map((o) => `${old.find((g) => g.id === o.groupId)?.name}\u0000${o.name}`),
  );
  if (old.length) {
    await tx.delete(modifiers).where(
      inArray(
        modifiers.groupId,
        old.map((g) => g.id),
      ),
    );
    await tx.delete(modifierGroups).where(
      inArray(
        modifierGroups.id,
        old.map((g) => g.id),
      ),
    );
  }
  for (const [i, g] of groups.entries()) {
    const [row] = await tx
      .insert(modifierGroups)
      .values({
        tenantId,
        menuItemId,
        name: g.name,
        minSelect: g.minSelect,
        maxSelect: g.maxSelect,
        sortOrder: i,
      })
      .returning({ id: modifierGroups.id });
    await tx.insert(modifiers).values(
      g.options.map((o) => ({
        tenantId,
        groupId: row!.id,
        name: o.name,
        priceCents: o.priceCents,
        soldOut: soldOut.has(`${g.name}\u0000${o.name}`),
      })),
    );
  }
}
