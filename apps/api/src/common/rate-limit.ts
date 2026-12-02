import {
  Inject,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthContext } from '../auth/auth.service.js';
import { ApiError } from './api-error.js';

/*
 * A per-caller request budget on every route (SEC-26), on top of the per-IP limit on sign-in and
 * the per-phone OTP limits. Signed-in callers are counted by account, so riders and customers
 * behind the same mobile-network address (carrier NAT is common in Sri Lanka) don't share a
 * budget; anyone else by IP, with a larger budget for the same reason.
 *
 * Counts live in memory: there is one API instance (DECISIONS.md). Running several would need the
 * counts in Postgres.
 */

export const RATE_LIMITS = {
  /** Everything not named below: browsing, boards, order screens. */
  default: { perMinute: 240 },
  /** Photo and slip uploads: each one is re-encoded and stored. */
  upload: { perMinute: 12 },
  /** A rider's location check-in, every few seconds while online. */
  location: { perMinute: 60 },
} as const;
export type RateLimitBucket = keyof typeof RATE_LIMITS;

/** Signed-out callers share an address more often than not, so they get more per IP. */
const ANONYMOUS_FACTOR = 3;
const WINDOW_MS = 60_000;

const BUCKET = 'oyo:rateLimit';
/** Uses another budget for this route. */
export const RateLimit = (bucket: RateLimitBucket) => SetMetadata(BUCKET, bucket);

/** Fixed one-minute windows per caller and bucket. */
export class RateCounter {
  private readonly windows = new Map<string, { start: number; count: number }>();
  private lastSweep = 0;

  constructor(private readonly clock: () => number = Date.now) {}

  /** Counts one request; returns the seconds to wait when over `limit`, else 0. */
  hit(key: string, limit: number): number {
    const now = this.clock();
    this.sweep(now);
    let w = this.windows.get(key);
    if (!w || now - w.start >= WINDOW_MS) {
      w = { start: now, count: 0 };
      this.windows.set(key, w);
    }
    w.count += 1;
    return w.count > limit ? Math.max(1, Math.ceil((w.start + WINDOW_MS - now) / 1000)) : 0;
  }

  /** Drops finished windows now and then, so memory stays bounded. */
  private sweep(now: number) {
    if (now - this.lastSweep < WINDOW_MS) return;
    this.lastSweep = now;
    for (const [key, w] of this.windows) if (now - w.start >= WINDOW_MS) this.windows.delete(key);
  }
}

/** Global guard; registered after AuthGuard so it can count by account. */
@Injectable()
export class RateLimitAllGuard implements CanActivate {
  private readonly counter = new RateCounter();

  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request & { auth?: AuthContext }>();
    const bucket =
      this.reflector.getAllAndOverride<RateLimitBucket | undefined>(BUCKET, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'default';
    const accountId = request.auth?.accountId;
    const limit = RATE_LIMITS[bucket].perMinute * (accountId ? 1 : ANONYMOUS_FACTOR);
    const who = accountId ? `a:${accountId}` : `ip:${request.ip ?? 'unknown'}`;
    const wait = this.counter.hit(`${bucket}:${who}`, limit);
    if (wait) throw new ApiError('rate_limited', { retryAfterSeconds: wait });
    return true;
  }
}
