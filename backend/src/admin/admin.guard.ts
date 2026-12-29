import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { bearerToken } from '../auth/bearer-token';
import { ADMIN_AUDIENCE } from '../auth/token.module';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = bearerToken(request.headers.authorization);
    if (!token) throw new UnauthorizedException();

    try {
      await this.jwt.verifyAsync(token, { audience: ADMIN_AUDIENCE });
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
