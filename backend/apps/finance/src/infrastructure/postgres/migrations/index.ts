import type { MigrationInterface } from 'typeorm';

// Every migration, oldest first — run on boot (finance.module.ts). Empty until B2's first tables.
export const FINANCE_MIGRATIONS: (new () => MigrationInterface)[] = [];
