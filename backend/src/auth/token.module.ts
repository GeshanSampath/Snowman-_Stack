import { randomBytes } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';

/** Keeps player tokens from being accepted as admin tokens, and the reverse. */
export const ADMIN_AUDIENCE = 'admin';
export const PLAYER_AUDIENCE = 'player';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        // Without a configured secret, all sessions end when the server restarts
        secret:
          config.get<string>('JWT_SECRET') || randomBytes(32).toString('hex'),
      }),
    }),
  ],
  exports: [JwtModule],
})
export class TokenModule {}
