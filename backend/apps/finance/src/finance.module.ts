import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HealthController } from './api/controllers/health.controller';
import { PingController } from './api/controllers/ping.controller';
import { FINANCE_MIGRATIONS } from './infrastructure/postgres/migrations';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.get<string>('DATABASE_URL'),
        // This service's own schema in the shared database — the only one it writes.
        schema: 'finance',
        entities: [], // no tables yet: B2 adds categories and entries
        // Migrations only, in every environment: Finance's tables are changed by its migrations alone.
        synchronize: false,
        // Applied once on boot, in order, recorded in finance.migrations.
        migrations: FINANCE_MIGRATIONS,
        migrationsRun: true,
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [HealthController, PingController],
})
export class FinanceModule {}
