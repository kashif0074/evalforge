import { Controller, Get } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly db: Connection) {}

  @Get()
  check() {
    return {
      status: 'ok',
      mongo: this.db.readyState === 1 ? 'up' : 'down',
    };
  }
}