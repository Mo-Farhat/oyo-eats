import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import type { SmsSender } from '../sms/sms.js';
import { CONFIG, DB, SMS } from '../tokens.js';
import { RateLimitAllGuard } from '../common/rate-limit.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { PwnedPasswordsChecker } from './passwords.js';

@Module({
  // Single API instance, so the in-memory throttler store is enough (see DECISIONS.md). Per IP, and
  // mobile carriers put many phones behind one address, so this is loose; the per-phone OTP limits
  // and the account lockout do the real work.
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }])],
  controllers: [AuthController],
  providers: [
    {
      provide: AuthService,
      inject: [DB, CONFIG, SMS],
      useFactory: (db: Db, config: Config, sms: SmsSender) =>
        new AuthService(
          db,
          { hashKey: config.hashKey, encryptionKey: config.encryptionKey },
          sms,
          new PwnedPasswordsChecker(),
          undefined,
          config.demo,
        ),
    },
    { provide: APP_GUARD, useClass: AuthGuard },
    // After AuthGuard, so signed-in callers are counted by account.
    { provide: APP_GUARD, useClass: RateLimitAllGuard },
  ],
  exports: [AuthService],
})
export class AuthModule {}
