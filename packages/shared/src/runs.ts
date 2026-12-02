import { haversineMeters } from './eta.js';

/*
 * A batch run's stop order (RID-09, ADM-04): every pick-up first, then the drop-offs, each leg to
 * the nearest next stop (straight line). Pick-ups at one restaurant sit together.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RunOrder {
  orderId: string;
  restaurantId: string;
  restaurant: LatLng;
  customer: LatLng;
}

export interface RunStop {
  kind: 'pickup' | 'dropoff';
  orderId: string;
  at: LatLng;
}

function nearestFirst<T extends { at: LatLng }>(from: LatLng, items: T[]): T[] {
  const left = [...items];
  const out: T[] = [];
  let here = from;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++)
      if (haversineMeters(here, left[i]!.at) < haversineMeters(here, left[best]!.at)) best = i;
    const [next] = left.splice(best, 1);
    out.push(next!);
    here = next!.at;
  }
  return out;
}

export function planRun(orders: RunOrder[], start?: LatLng): RunStop[] {
  if (!orders.length) return [];
  const pickups = nearestFirst(
    start ?? orders[0]!.restaurant,
    orders.map((o) => ({ kind: 'pickup' as const, orderId: o.orderId, at: o.restaurant })),
  );
  // Same restaurant: keep its pick-ups next to each other.
  const byShop: RunStop[] = [];
  for (const p of pickups) {
    if (byShop.some((s) => s.orderId === p.orderId)) continue;
    const shop = orders.find((o) => o.orderId === p.orderId)!.restaurantId;
    for (const q of pickups)
      if (orders.find((o) => o.orderId === q.orderId)!.restaurantId === shop) byShop.push(q);
  }
  const dropoffs = nearestFirst(
    byShop.at(-1)!.at,
    orders.map((o) => ({ kind: 'dropoff' as const, orderId: o.orderId, at: o.customer })),
  );
  return [...byShop, ...dropoffs];
}

/** Straight-line length of a run, for the batch preview. */
export function runMeters(stops: RunStop[], start?: LatLng): number {
  let total = 0;
  let here = start ?? stops[0]?.at;
  for (const s of stops) {
    if (here) total += haversineMeters(here, s.at);
    here = s.at;
  }
  return Math.round(total);
}
