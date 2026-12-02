/*
 * Who hears about an order event and what they're told (PRD section 10). Push text never carries
 * an address or a phone number (NOT-05): the app shows those after it opens.
 */

export type Audience = 'customer' | 'rider' | 'restaurant' | 'dispatch';

export interface NotificationTemplate {
  audience: Audience;
  title: string;
  body: string;
  /** Tracked for delivery (NOT-01): new order, job offer, rider assigned. */
  critical?: boolean;
}

export interface OrderEventContext {
  type: string;
  reference: string;
  restaurantName: string;
  paymentMethod: 'cod' | 'bank_transfer' | 'card';
  riderName: string | null;
  prepMinutes: number | null;
  payload: Record<string, unknown>;
  /** Paid by bank transfer before it ended: the customer is owed a refund. */
  prepaid: boolean;
}

const first = (name: string | null) =>
  name ? (name.trim().split(/\s+/)[0] ?? name) : 'Your rider';

function defaults(e: OrderEventContext): NotificationTemplate[] {
  const ref = `#${e.reference}`;
  const rider = first(e.riderName);
  const reason = typeof e.payload.reason === 'string' ? e.payload.reason : null;
  const nothingCharged = e.prepaid
    ? 'Your bank transfer will be refunded.'
    : 'Nothing was charged.';
  const newOrder: NotificationTemplate = {
    audience: 'restaurant',
    title: `New order ${ref}`,
    body: 'Open the board to accept it.',
    critical: true,
  };
  switch (e.type) {
    case 'placed':
      // Bank-transfer orders reach the kitchen only once the slip is approved.
      return e.paymentMethod === 'bank_transfer' ? [] : [newOrder];
    case 'slip_uploaded':
      return [
        { audience: 'dispatch', title: 'Bank slip to check', body: `${ref} · ${e.restaurantName}` },
      ];
    case 'slip_approved':
      return [
        {
          audience: 'customer',
          title: 'Payment confirmed',
          body: `${ref} is with ${e.restaurantName} now.`,
        },
        newOrder,
      ];
    case 'slip_rejected':
      // An outright rejection is followed by the cancellation, which says so.
      return e.payload.resubmit === false
        ? []
        : [
            {
              audience: 'customer',
              title: 'Please upload a new slip',
              body: reason ?? `We couldn't confirm the payment for ${ref}.`,
            },
          ];
    case 'payment_expired':
      return [
        {
          audience: 'customer',
          title: 'Order cancelled',
          body: `We didn't get a bank slip in time for ${ref}. Nothing was charged.`,
        },
      ];
    case 'restaurant_accepted':
      return [
        {
          audience: 'customer',
          title: `${e.restaurantName} accepted your order`,
          body: e.prepMinutes
            ? `Ready in about ${e.prepMinutes} min.`
            : 'They’re preparing it now.',
        },
      ];
    case 'restaurant_rejected':
    case 'restaurant_timed_out':
      return [
        {
          audience: 'customer',
          title: `${e.restaurantName} couldn't take your order`,
          body: `${ref} was cancelled. ${nothingCharged}`,
        },
      ];
    case 'marked_ready':
      return [
        {
          audience: 'customer',
          title: 'Your food is ready',
          body: e.riderName ? `${rider} is collecting it.` : 'We’re finding a rider for it.',
        },
        ...(e.riderName
          ? [
              {
                audience: 'rider' as const,
                title: `${ref} is ready for pickup`,
                body: `At ${e.restaurantName}.`,
              },
            ]
          : []),
      ];
    case 'offer_sent':
      // A batch is announced once, on its first order.
      if (e.payload.batchId && !e.payload.batchLead) return [];
      if (e.payload.batchId)
        return [
          {
            audience: 'rider',
            title: `New batch: ${String(e.payload.batchSize ?? 2)} orders`,
            body: `First pickup at ${e.restaurantName}. Answer within a minute.`,
            critical: true,
          },
        ];
      return [
        {
          audience: 'rider',
          title: 'New job offer',
          body: `Pickup at ${e.restaurantName}. Answer within a minute.`,
          critical: true,
        },
      ];
    case 'offer_accepted':
      return [
        {
          audience: 'customer',
          title: `${rider} is on your order`,
          body: 'Open the app to see your rider and call them.',
          critical: true,
        },
        {
          audience: 'restaurant',
          title: `Rider on the way for ${ref}`,
          body: `${rider} is coming to collect it.`,
        },
      ];
    case 'offer_declined':
      return [
        { audience: 'dispatch', title: `${rider} declined ${ref}`, body: 'Assign another rider.' },
      ];
    case 'offer_expired':
      return [
        {
          audience: 'dispatch',
          title: `Offer for ${ref} timed out`,
          body: 'Assign another rider.',
        },
      ];
    case 'assignment_cancelled':
      return [
        {
          audience: 'rider',
          title: `${ref} was taken off you`,
          body: 'Dispatch has reassigned it.',
        },
      ];
    case 'picked_up':
      return [
        { audience: 'customer', title: 'On the way', body: `${rider} has picked up your order.` },
      ];
    case 'delivered':
      return [
        {
          audience: 'customer',
          title: 'Delivered',
          body: `Enjoy your meal. Tap to rate ${e.restaurantName}.`,
        },
        { audience: 'restaurant', title: `${ref} delivered`, body: `${rider} handed it over.` },
      ];
    case 'cancelled_by_customer':
      return [
        {
          audience: 'restaurant',
          title: `${ref} cancelled`,
          body: 'The customer cancelled before you accepted.',
        },
      ];
    case 'cancelled_by_admin':
      return [
        {
          audience: 'customer',
          title: 'Your order was cancelled',
          body: `${ref}${reason ? `: ${reason}` : ''}. ${nothingCharged}`,
        },
        {
          audience: 'restaurant',
          title: `${ref} cancelled by Oyo Eats`,
          body: reason ?? 'Stop preparing it.',
        },
        ...(e.riderName
          ? [{ audience: 'rider' as const, title: `${ref} cancelled`, body: 'Don’t collect it.' }]
          : []),
      ];
    case 'item_unavailable': {
      const name = String(e.payload.name ?? 'an item');
      const substitute = typeof e.payload.substitute === 'string' ? e.payload.substitute : null;
      return [
        substitute
          ? {
              audience: 'customer',
              title: `${e.restaurantName} is out of ${name}`,
              body: `They can make ${substitute} instead. Open the app to swap or remove it.`,
              critical: true,
            }
          : {
              audience: 'customer',
              title: `${e.restaurantName} is out of ${name}`,
              body: `We took it off ${ref} and changed the total. Open the app to see it.`,
            },
      ];
    }
    case 'item_change_resolved': {
      if (e.payload.by === 'kitchen') return [];
      const name = String(e.payload.name ?? 'the item');
      const substitute = typeof e.payload.substitute === 'string' ? e.payload.substitute : null;
      return [
        {
          audience: 'restaurant',
          title:
            e.payload.choice === 'substitute' && substitute
              ? `${ref}: make ${substitute} instead`
              : `${ref}: leave out ${name}`,
          body:
            e.payload.by === 'timeout'
              ? 'The customer didn’t answer in time.'
              : 'The customer chose this.',
          critical: true,
        },
      ];
    }
    case 'cancelled_items_unavailable':
      return [
        {
          audience: 'customer',
          title: `${e.restaurantName} couldn't make your order`,
          body: `${ref} was cancelled. ${nothingCharged}`,
        },
        { audience: 'restaurant', title: `${ref} cancelled`, body: 'Nothing was left to make.' },
        ...(e.riderName
          ? [{ audience: 'rider' as const, title: `${ref} cancelled`, body: 'Don’t collect it.' }]
          : []),
      ];
    case 'delivery_failed':
      return [
        {
          audience: 'customer',
          title: 'Delivery failed',
          body: `We couldn't deliver ${ref}. The Oyo Eats office will be in touch.`,
        },
      ];
    default:
      return [];
  }
}

/*
 * Owner-editable wording (NOT-05). Every message variant has a key; its default text is the
 * message rendered with placeholders ({ref}, {rider} ...) instead of real values. An override
 * replaces that text, with the same placeholders filled in at send time.
 */

export const TEMPLATE_VARIABLES = {
  ref: 'Order number, e.g. #K7Q2MX',
  restaurant: 'Restaurant name',
  rider: "Rider's first name",
  prep: 'Prep minutes',
  reason: 'Reason given',
  item: 'Item name',
  substitute: 'Substitute name',
  count: 'Orders in a batch',
} as const;
export type TemplateVariable = keyof typeof TEMPLATE_VARIABLES;

export interface TemplateOverride {
  title?: string;
  body?: string;
}

const PAYLOAD_PLACEHOLDERS: Record<string, string> = {
  reason: '{reason}',
  name: '{item}',
  substitute: '{substitute}',
  batchSize: '{count}',
};

/** Same shape (which branches apply), placeholders instead of values. */
function placeholderContext(e: OrderEventContext): OrderEventContext {
  const payload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e.payload))
    payload[k] =
      k in PAYLOAD_PLACEHOLDERS && v !== null && v !== undefined ? PAYLOAD_PLACEHOLDERS[k] : v;
  return {
    ...e,
    reference: '{ref}',
    restaurantName: '{restaurant}',
    riderName: e.riderName ? '{rider}' : null,
    prepMinutes: e.prepMinutes ? ('{prep}' as unknown as number) : null,
    payload,
  };
}

/** FNV-1a, so a key is short and stable for the same default text. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

export const templateKey = (type: string, t: NotificationTemplate) =>
  `${type}.${t.audience}.${hash(`${t.title}|${t.body}`)}`;

function variables(e: OrderEventContext): Record<TemplateVariable, string> {
  const s = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
  return {
    ref: `${e.reference}`,
    restaurant: e.restaurantName,
    rider: first(e.riderName),
    prep: s(e.prepMinutes),
    reason: s(e.payload.reason),
    item: s(e.payload.name),
    substitute: s(e.payload.substitute),
    count: s(e.payload.batchSize),
  };
}

/** Fills {placeholders}; unknown ones are left out. */
export function renderTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? '').replace(/\s{2,}/g, ' ');
}

/** Placeholders a template may use; anything else is a mistake to point out. */
export function unknownPlaceholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1]!)
    .filter((n) => !(n in TEMPLATE_VARIABLES));
}

/** Who hears about an event and what they're told, with the owner's wording where set. */
export function orderNotifications(
  e: OrderEventContext,
  overrides: Record<string, TemplateOverride> = {},
): (NotificationTemplate & { key: string })[] {
  const real = defaults(e);
  const shape = defaults(placeholderContext(e));
  const vars = variables(e);
  return real.map((t, i) => {
    const key = templateKey(e.type, shape[i] ?? t);
    const o = overrides[key];
    return {
      ...t,
      key,
      ...(o?.title ? { title: renderTemplate(o.title, vars) } : {}),
      ...(o?.body ? { body: renderTemplate(o.body, vars) } : {}),
    };
  });
}

export interface TemplateEntry {
  key: string;
  event: string;
  audience: Audience;
  critical: boolean;
  title: string;
  body: string;
}

/** Every message variant with its default text, for the owner's editor. */
export function notificationCatalog(): TemplateEntry[] {
  const events = [
    'placed',
    'slip_uploaded',
    'slip_approved',
    'slip_rejected',
    'payment_expired',
    'restaurant_accepted',
    'restaurant_rejected',
    'restaurant_timed_out',
    'marked_ready',
    'offer_sent',
    'offer_accepted',
    'offer_declined',
    'offer_expired',
    'assignment_cancelled',
    'picked_up',
    'delivered',
    'cancelled_by_customer',
    'cancelled_by_admin',
    'item_unavailable',
    'item_change_resolved',
    'cancelled_items_unavailable',
    'delivery_failed',
  ];
  const payloads: Record<string, unknown>[] = [
    {},
    { reason: 'x' },
    { resubmit: true, reason: 'x' },
    { batchId: 'b', batchLead: true, batchSize: 2 },
    { name: 'x', substitute: 'y' },
    { name: 'x' },
    { name: 'x', substitute: 'y', choice: 'substitute', by: 'customer' },
    { name: 'x', choice: 'remove', by: 'timeout' },
  ];
  const seen = new Map<string, TemplateEntry>();
  for (const type of events)
    for (const payload of payloads)
      for (const riderName of ['Kasun Perera', null])
        for (const prepaid of [false, true])
          for (const prepMinutes of [15, null]) {
            const ctx = placeholderContext({
              type,
              reference: 'X',
              restaurantName: 'X',
              paymentMethod: prepaid ? 'bank_transfer' : 'cod',
              riderName,
              prepMinutes,
              payload,
              prepaid,
            });
            for (const t of defaults(ctx)) {
              const key = templateKey(type, t);
              if (!seen.has(key))
                seen.set(key, {
                  key,
                  event: type,
                  audience: t.audience,
                  critical: !!t.critical,
                  title: t.title,
                  body: t.body,
                });
            }
          }
  return [...seen.values()];
}
