import type { MigrationInterface, QueryRunner } from 'typeorm';
import type { PostgresConnectionOptions } from 'typeorm/driver/postgres/PostgresConnectionOptions';

// Marks test accounts (an email ending in .test); every existing account is a real one. IF EXISTS:
// this runs before synchronize, so a new database has no users table yet.
export class AddUsersIsTest1793000000000 implements MigrationInterface {
  name = 'AddUsersIsTest1793000000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE IF EXISTS "${schemaOf(runner)}"."users" ADD COLUMN IF NOT EXISTS "is_test" boolean NOT NULL DEFAULT false`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE IF EXISTS "${schemaOf(runner)}"."users" DROP COLUMN IF EXISTS "is_test"`,
    );
  }
}

const schemaOf = (runner: QueryRunner) =>
  (runner.connection.options as PostgresConnectionOptions).schema ?? 'users';
