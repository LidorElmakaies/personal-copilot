import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { ProfileEntity } from '../src/entities/profile.entity';
import { RefreshTokenEntity } from '../src/entities/refresh-token.entity';
import { UserEntity } from '../src/entities/user.entity';
import { TypeOrmProfileRepository } from '../src/infrastructure/postgres/typeorm-profile.repository';
import { TypeOrmRefreshTokenRepository } from '../src/infrastructure/postgres/typeorm-refresh-token.repository';
import { TypeOrmUserRepository } from '../src/infrastructure/postgres/typeorm-user.repository';
import { EmailTakenError } from '../src/infrastructure/interfaces/user-repository.interface';
import { AddUsersIsTest1793000000000 } from '../src/infrastructure/postgres/migrations/1793000000000-add-users-is-test';
import { DropOutboxAndProfileVersion1792800000000 } from '../src/infrastructure/postgres/migrations/1792800000000-drop-outbox-and-profile-version';
import { EMPTY_PROFILE_DETAILS } from '../src/models/profile';

// Opt-in: needs a real Postgres. Runs in its own throwaway schema, dropped afterwards. The stack's
// Postgres isn't published to the host, so from backend/, on its Docker network, with the
// container's own node_modules (jest's resolver is native — a Windows install has no Linux build):
//   docker run --rm --network devops_personal-copilot -v "$PWD":/app -v /app/node_modules -w /app \
//     -e USERS_IT_DATABASE_URL=postgres://postgres:postgres@postgres:5432/personal_copilot node:22-alpine \
//     sh -c 'npm ci --no-audit --no-fund && node node_modules/jest/bin/jest.js typeorm-repositories.it'
const url = process.env.USERS_IT_DATABASE_URL;
const maybe = url ? describe : describe.skip;

maybe('Users Service repositories (real Postgres)', () => {
  const schema = `it_${randomUUID().replace(/-/g, '')}`;
  let admin: DataSource;
  let ds: DataSource;
  let users: TypeOrmUserRepository;
  let profiles: TypeOrmProfileRepository;

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    ds = await new DataSource({
      type: 'postgres',
      url,
      schema,
      entities: [UserEntity, RefreshTokenEntity, ProfileEntity],
      synchronize: true,
    }).initialize();
    users = new TypeOrmUserRepository(ds.getRepository(UserEntity));
    profiles = new TypeOrmProfileRepository(ds.getRepository(ProfileEntity));
  }, 30_000);

  afterAll(async () => {
    await ds?.destroy();
    await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin?.destroy();
  });

  beforeEach(async () => {
    await ds.query(
      `TRUNCATE "${schema}".profiles, "${schema}".refresh_tokens, "${schema}".users`,
    );
  });

  const profileCount = () => ds.getRepository(ProfileEntity).count();
  const newUser = (email = 'a@example.com') =>
    users.create(
      {
        email,
        passwordHash: 'h',
        passwordSalt: 's',
        role: 'user',
        isTest: false,
      },
      { ...EMPTY_PROFILE_DETAILS, firstName: 'Lidor' },
    );

  it('creates the user and the profile in one go', async () => {
    const user = await newUser();

    expect(await profiles.findByUserId(user.id)).toEqual({
      userId: user.id,
      firstName: 'Lidor',
      lastName: null,
      phone: null,
      location: null,
    });
  });

  it('saves nothing — not even the profile — when the user insert fails', async () => {
    await newUser();
    await expect(newUser()).rejects.toThrow(); // duplicate email
    expect(await ds.getRepository(UserEntity).count()).toBe(1);
    expect(await profileCount()).toBe(1);
  });

  it('keeps the earlier fields on every update', async () => {
    const user = await newUser();
    const updatedAt = new Date('2026-10-03T10:00:00.000Z');

    await profiles.update(user.id, { phone: '+972501234567' });
    const saved = await profiles.update(user.id, {
      location: { lat: 32.1782, lon: 34.9076, updatedAt },
    });

    expect(saved).toMatchObject({
      phone: '+972501234567',
      location: { lat: 32.1782, lon: 34.9076, updatedAt },
    });
    expect(await profiles.findByUserId(user.id)).toEqual(saved);
  });

  it('changes the email and password in one update', async () => {
    const user = await newUser();
    await users.updateCredentials(user.id, {
      email: 'b@example.com',
      passwordHash: 'h2',
      passwordSalt: 's2',
    });
    expect(await users.findById(user.id)).toMatchObject({
      email: 'b@example.com',
      passwordHash: 'h2',
      passwordSalt: 's2',
    });
  });

  it('two registrations of one email at once: one wins, the other gets EmailTakenError', async () => {
    const results = await Promise.allSettled([newUser(), newUser()]);
    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    const rejected = results.find((r) => r.status === 'rejected');
    expect(rejected?.reason).toBeInstanceOf(EmailTakenError);
    expect(await ds.getRepository(UserEntity).count()).toBe(1);
    expect(await profileCount()).toBe(1);
  });

  it('an email taken by another account fails the whole update with EmailTakenError', async () => {
    const user = await newUser();
    await newUser('b@example.com');
    await expect(
      users.updateCredentials(user.id, {
        email: 'b@example.com',
        passwordHash: 'h2',
        passwordSalt: 's2',
      }),
    ).rejects.toBeInstanceOf(EmailTakenError);
    expect(await users.findById(user.id)).toMatchObject({
      email: 'a@example.com',
      passwordHash: 'h',
    });
  });

  it("a new password revokes the user's refresh tokens, an email change doesn't", async () => {
    const user = await newUser();
    const other = await newUser('b@example.com');
    const tokens = ds.getRepository(RefreshTokenEntity);
    const save = (userId: string, tokenHash: string) =>
      tokens.save({
        userId,
        tokenHash,
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
      });
    await save(user.id, 't1');
    await save(other.id, 't2');
    const revoked = async (tokenHash: string) =>
      (await tokens.findOneByOrFail({ tokenHash })).revokedAt !== null;

    await users.updateCredentials(user.id, { email: 'c@example.com' });
    expect(await revoked('t1')).toBe(false);

    await users.updateCredentials(user.id, {
      passwordHash: 'h2',
      passwordSalt: 's2',
    });
    expect(await revoked('t1')).toBe(true);
    expect(await revoked('t2')).toBe(false);
  });

  it('revoke succeeds once: a second revoke of the same token reports false', async () => {
    const user = await newUser();
    const token = await ds.getRepository(RefreshTokenEntity).save({
      userId: user.id,
      tokenHash: 't',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    });
    const tokens = new TypeOrmRefreshTokenRepository(
      ds.getRepository(RefreshTokenEntity),
    );
    expect(
      await Promise.all([tokens.revoke(token.id), tokens.revoke(token.id)]),
    ).toEqual(expect.arrayContaining([true, false]));
    expect(await tokens.revoke(token.id)).toBe(false);
  });

  it('returns null, and writes nothing, for a user that does not exist', async () => {
    expect(await profiles.update(randomUUID(), { firstName: 'X' })).toBeNull();
    expect(await profileCount()).toBe(0);
  });

  it('deletes the user, profile and refresh tokens', async () => {
    const user = await newUser();
    await ds.getRepository(RefreshTokenEntity).save({
      userId: user.id,
      tokenHash: 't',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    });

    await users.delete(user.id);

    expect(await ds.getRepository(UserEntity).countBy({ id: user.id })).toBe(0);
    expect(await profiles.findByUserId(user.id)).toBeNull();
    expect(
      await ds.getRepository(RefreshTokenEntity).countBy({ userId: user.id }),
    ).toBe(0);
  });

  it('deleting an unknown user leaves the others alone', async () => {
    await newUser();
    await users.delete(randomUUID());
    expect(await ds.getRepository(UserEntity).count()).toBe(1);
    expect(await profileCount()).toBe(1);
  });

  it('the migration drops outbox_events and profiles.version, and can run again', async () => {
    await ds.query(`CREATE TABLE "${schema}".outbox_events (id serial)`);
    await ds.query(
      `ALTER TABLE "${schema}".profiles ADD COLUMN version int NOT NULL DEFAULT 0`,
    );
    const runner = ds.createQueryRunner();
    try {
      const migration = new DropOutboxAndProfileVersion1792800000000();
      await migration.up(runner);
      await migration.up(runner);
      expect(await runner.hasTable(`${schema}.outbox_events`)).toBe(false);
      expect(await runner.hasColumn(`${schema}.profiles`, 'version')).toBe(
        false,
      );
    } finally {
      await runner.release();
    }
  });

  it('the is_test migration adds the column once, false for existing accounts', async () => {
    await newUser();
    await ds.query(`ALTER TABLE "${schema}".users DROP COLUMN is_test`);
    const runner = ds.createQueryRunner();
    try {
      const migration = new AddUsersIsTest1793000000000();
      await migration.up(runner);
      await migration.up(runner);
      const rows: { is_test: boolean }[] = await ds.query(
        `SELECT is_test FROM "${schema}".users`,
      );
      expect(rows).toEqual([{ is_test: false }]);
    } finally {
      await runner.release();
    }
  });
});
