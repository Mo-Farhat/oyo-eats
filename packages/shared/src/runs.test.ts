import { describe, expect, it } from 'vitest';
import { planRun, runMeters } from './runs.js';

const hillTop = { lat: 7.0485, lng: 80.5345 };
const biryani = { lat: 7.0478, lng: 80.5412 };

describe('planRun', () => {
  it('picks everything up first, then drops off nearest first', () => {
    const stops = planRun(
      [
        {
          orderId: 'a',
          restaurantId: 'hill',
          restaurant: hillTop,
          customer: { lat: 7.06, lng: 80.53 },
        },
        {
          orderId: 'b',
          restaurantId: 'bir',
          restaurant: biryani,
          customer: { lat: 7.045, lng: 80.545 },
        },
        {
          orderId: 'c',
          restaurantId: 'hill',
          restaurant: hillTop,
          customer: { lat: 7.05, lng: 80.55 },
        },
      ],
      { lat: 7.049, lng: 80.534 },
    );
    expect(stops.map((s) => `${s.kind}:${s.orderId}`)).toEqual([
      'pickup:a',
      'pickup:c',
      'pickup:b',
      'dropoff:b',
      'dropoff:c',
      'dropoff:a',
    ]);
    // Every drop-off comes after its own pick-up.
    for (const id of ['a', 'b', 'c'])
      expect(stops.findIndex((s) => s.kind === 'dropoff' && s.orderId === id)).toBeGreaterThan(
        stops.findIndex((s) => s.kind === 'pickup' && s.orderId === id),
      );
    expect(runMeters(stops)).toBeGreaterThan(0);
  });

  it('is empty for no orders', () => {
    expect(planRun([])).toEqual([]);
  });
});
