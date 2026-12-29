import { Controller, Get } from '@nestjs/common';
import { Public } from './auth/access';
import { Db } from './common/prisma';

@Controller('health')
export class HealthController {
  constructor(private readonly db: Db) {}

  @Public()
  @Get()
  async check() {
    await this.db.$queryRaw`SELECT 1`;
    return { ok: true };
  }
}
