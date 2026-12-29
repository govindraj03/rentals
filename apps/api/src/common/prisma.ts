import { Global, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class Db extends PrismaClient implements OnModuleDestroy {
  onModuleDestroy() {
    return this.$disconnect();
  }
}

@Global()
@Module({ providers: [Db], exports: [Db] })
export class DbModule {}
