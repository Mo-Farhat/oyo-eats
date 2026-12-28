import { describe, expect, it } from 'vitest';
import { pushStyleFor, PUSH_STYLES } from './push-styles.js';

describe('pushStyleFor', () => {
  it('rings job offers and new kitchen orders with their own sounds', () => {
    expect(pushStyleFor('offer_sent', 'rider', true)).toBe('job_offer');
    expect(pushStyleFor('placed', 'restaurant', true)).toBe('new_order');
    expect(pushStyleFor('slip_approved', 'restaurant', true)).toBe('new_order');
    expect(pushStyleFor('restaurant_reminder', 'restaurant', true)).toBe('new_order');
    // The customer's copy of slip_approved is just an update.
    expect(pushStyleFor('slip_approved', 'customer', false)).toBe('default');
    expect(pushStyleFor('offer_accepted', 'customer', true)).toBe('critical');
  });

  it('gives every style a channel and a bundled sound', () => {
    for (const s of Object.values(PUSH_STYLES)) {
      expect(s.channelId).toMatch(/^[a-z-]+$/);
      // Android resource names: lowercase letters, digits and underscores only.
      expect(s.sound).toMatch(/^[a-z][a-z0-9_]*\.wav$/);
    }
  });
});
