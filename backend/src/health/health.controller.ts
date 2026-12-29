import { Controller, Get } from '@nestjs/common';

/** Used by the host's health check, and by the game to wake a sleeping server. */
@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { status: 'ok' };
  }
}
