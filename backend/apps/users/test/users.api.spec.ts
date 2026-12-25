import { Logger, ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import jwt from 'jsonwebtoken';
import { AuthKernelModule } from '@app/auth-kernel';
import { AuthController } from '../src/api/controllers/auth.controller';
import { UsersController } from '../src/api/controllers/users.controller';
import { AuthService } from '../src/application/auth.service';
import { ProfileService } from '../src/application/profile.service';
import { SaltPepperSha256Hasher } from '../src/infrastructure/hashing/salt-pepper-sha256.hasher';
import {
  AUTH_SERVICE,
  PASSWORD_HASHER,
  PROFILE_REPOSITORY,
  PROFILE_SERVICE,
  REFRESH_TOKEN_REPOSITORY,
  USER_REPOSITORY,
} from '../src/tokens';
import { InMemoryStore } from './in-memory-store';

describe('accounts and profiles (users)', () => {
  let app: INestApplication;
  let base: string;
  let store: InMemoryStore;

  beforeEach(async () => {
    store = new InMemoryStore();
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET: 'test', PASSWORD_PEPPER: 'pepper' })],
        }),
        AuthKernelModule,
      ],
      controllers: [AuthController, UsersController],
      providers: [
        { provide: AUTH_SERVICE, useClass: AuthService },
        { provide: PROFILE_SERVICE, useClass: ProfileService },
        { provide: USER_REPOSITORY, useValue: store.userRepository },
        { provide: PROFILE_REPOSITORY, useValue: store.profileRepository },
        {
          provide: REFRESH_TOKEN_REPOSITORY,
          useValue: store.refreshTokenRepository,
        },
        { provide: PASSWORD_HASHER, useClass: SaltPepperSha256Hasher },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    ); // same as main.ts
    await app.listen(0);
    base = await app.getUrl();
  });

  afterEach(() => app.close());

  const send = (
    method: string,
    path: string,
    body?: unknown,
    userId?: string,
  ) =>
    fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(userId ? { 'x-user-id': userId } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  async function register(body: object = {}): Promise<string> {
    const res = await send('POST', '/auth/register', {
      email: 'a@example.com',
      password: 'password1',
      ...body,
    });
    expect(res.status).toBe(201);
    const { access_token } = (await res.json()) as { access_token: string };
    return (jwt.decode(access_token) as { sub: string }).sub;
  }

  type Tokens = { access_token: string; refresh_token: string };
  const claims = (tokens: Tokens) =>
    jwt.decode(tokens.access_token) as { sub: string; email: string };
  const login = (email: string, password: string) =>
    send('POST', '/auth/login', { email, password });
  const refresh = (refresh_token: string) =>
    send('POST', '/auth/refresh', { refresh_token });

  describe('login, refresh, logout', () => {
    it('logs in with the email in any case, and the token carries the account', async () => {
      const userId = await register();
      const res = await login('A@Example.com', 'password1');
      expect(res.status).toBe(200);
      expect(claims((await res.json()) as Tokens)).toMatchObject({
        sub: userId,
        email: 'a@example.com',
        role: 'user',
      });
    });

    it.each([
      ['a wrong password', 'a@example.com', 'wrong'],
      ['an unknown email', 'b@example.com', 'password1'],
    ])('answers 401 for %s, with the same message', async (_n, email, pw) => {
      await register();
      const res = await login(email, pw);
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({
        message: 'Invalid email or password',
      });
    });

    it('rejects registering an email twice, in any case, with 409', async () => {
      await register();
      expect(
        (
          await send('POST', '/auth/register', {
            email: 'A@EXAMPLE.COM',
            password: 'password1',
          })
        ).status,
      ).toBe(409);
    });

    it('refresh rotates: the new token works, the used one never again', async () => {
      await register();
      const first = (await (
        await login('a@example.com', 'password1')
      ).json()) as Tokens;

      const res = await refresh(first.refresh_token);
      expect(res.status).toBe(200);
      const second = (await res.json()) as Tokens;
      expect(second.refresh_token).not.toBe(first.refresh_token);

      expect((await refresh(first.refresh_token)).status).toBe(401);
      expect((await refresh(second.refresh_token)).status).toBe(200);
    });

    it('a used refresh token stays revoked when issuing the new pair fails', async () => {
      await register();
      const { refresh_token } = (await (
        await login('a@example.com', 'password1')
      ).json()) as Tokens;
      jest
        .spyOn(store.refreshTokenRepository, 'create')
        .mockRejectedValueOnce(new Error('database down'));
      jest.spyOn(Logger.prototype, 'error').mockImplementationOnce(() => {}); // Nest's 500 log

      expect((await refresh(refresh_token)).status).toBe(500);
      expect((await refresh(refresh_token)).status).toBe(401);
    });

    it('two refreshes with one token at once: one new pair, the other 401', async () => {
      await register();
      const { refresh_token } = (await (
        await login('a@example.com', 'password1')
      ).json()) as Tokens;
      // Both read the token before either revokes it.
      const repo = store.refreshTokenRepository;
      const find = repo.findByTokenHash.bind(
        repo,
      ) as typeof repo.findByTokenHash;
      let reads = 0;
      let bothRead!: () => void;
      const barrier = new Promise<void>((resolve) => (bothRead = resolve));
      jest
        .spyOn(store.refreshTokenRepository, 'findByTokenHash')
        .mockImplementation(async (hash) => {
          const found = await find(hash);
          if (++reads === 2) bothRead();
          await barrier;
          return found;
        });

      const statuses = await Promise.all([
        refresh(refresh_token).then((r) => r.status),
        refresh(refresh_token).then((r) => r.status),
      ]);
      expect(statuses.sort()).toEqual([200, 401]);
    });

    it('refresh answers 401 for a made-up token', async () => {
      expect((await refresh('not-a-token')).status).toBe(401);
    });

    it('refresh answers 401 for an expired token', async () => {
      await register();
      const { refresh_token } = (await (
        await login('a@example.com', 'password1')
      ).json()) as Tokens;
      for (const token of store.refreshTokens.values())
        token.expiresAt = new Date(Date.now() - 1000);
      expect((await refresh(refresh_token)).status).toBe(401);
    });

    it('logout revokes the refresh token; an unknown one is a no-op', async () => {
      await register();
      const { refresh_token } = (await (
        await login('a@example.com', 'password1')
      ).json()) as Tokens;

      expect(
        (await send('POST', '/auth/logout', { refresh_token })).status,
      ).toBe(204);
      expect((await refresh(refresh_token)).status).toBe(401);
      expect(
        (await send('POST', '/auth/logout', { refresh_token: 'unknown' }))
          .status,
      ).toBe(204);
    });

    it("a deleted account's refresh token no longer works", async () => {
      await register();
      const { refresh_token } = (await (
        await login('a@example.com', 'password1')
      ).json()) as Tokens;
      await send('DELETE', '/auth/account', {
        email: 'a@example.com',
        currentPassword: 'password1',
      });
      expect((await refresh(refresh_token)).status).toBe(401);
    });
  });

  describe('POST /auth/account', () => {
    const update = (body: object) =>
      send('POST', '/auth/account', {
        email: 'a@example.com',
        currentPassword: 'password1',
        ...body,
      });

    it('changes the email and password together, and the new tokens carry the new email', async () => {
      const userId = await register();

      const res = await update({
        newEmail: 'New@Example.com',
        newPassword: 'password2',
      });

      expect(res.status).toBe(200);
      expect(claims((await res.json()) as Tokens)).toMatchObject({
        sub: userId,
        email: 'new@example.com',
      });
      expect((await login('new@example.com', 'password2')).status).toBe(200);
      expect((await login('new@example.com', 'password1')).status).toBe(401);
      expect((await login('a@example.com', 'password2')).status).toBe(401);
    });

    it('an email change sets the test flag from the new email', async () => {
      const userId = await register();
      expect((await update({ newEmail: 'a@x.test' })).status).toBe(200);
      expect(store.users.get(userId)?.isTest).toBe(true);
      const back = await send('POST', '/auth/account', {
        email: 'a@x.test',
        currentPassword: 'password1',
        newEmail: 'a@example.com',
      });
      expect(back.status).toBe(200);
      expect(store.users.get(userId)?.isTest).toBe(false);
    });

    it('a password-only change keeps the test flag', async () => {
      const userId = await register({ email: 't@x.test' });
      const res = await send('POST', '/auth/account', {
        email: 't@x.test',
        currentPassword: 'password1',
        newPassword: 'password2',
      });
      expect(res.status).toBe(200);
      expect(store.users.get(userId)?.isTest).toBe(true);
    });

    it('a new password signs out every other session; the returned tokens keep working', async () => {
      await register();
      const otherDevice = (await (
        await login('a@example.com', 'password1')
      ).json()) as Tokens;

      const res = await update({ newPassword: 'password2' });
      const thisDevice = (await res.json()) as Tokens;

      expect((await refresh(otherDevice.refresh_token)).status).toBe(401);
      expect((await refresh(thisDevice.refresh_token)).status).toBe(200);
    });

    it('an email-only change keeps the other sessions', async () => {
      await register();
      const otherDevice = (await (
        await login('a@example.com', 'password1')
      ).json()) as Tokens;

      await update({ newEmail: 'new@example.com' });

      expect((await refresh(otherDevice.refresh_token)).status).toBe(200);
    });

    it('a password-only change still returns fresh tokens', async () => {
      await register();
      const res = await update({ newPassword: 'password2' });
      expect(res.status).toBe(200);
      expect(claims((await res.json()) as Tokens).email).toBe('a@example.com');
      expect((await login('a@example.com', 'password2')).status).toBe(200);
    });

    it.each([
      ['neither newEmail nor newPassword', {}, 400],
      [
        'a wrong current password',
        { currentPassword: 'x', newPassword: 'password2' },
        401,
      ],
      ['a short new password', { newPassword: 'short' }, 400],
    ])('rejects %s and changes nothing', async (_n, body, status) => {
      await register();
      expect((await update(body)).status).toBe(status);
      expect((await login('a@example.com', 'password1')).status).toBe(200);
    });

    it('keeping the same email (in another case) is not a conflict', async () => {
      await register();
      expect((await update({ newEmail: 'A@EXAMPLE.com' })).status).toBe(200);
    });

    it("rejects another account's email with 409, password untouched", async () => {
      await register();
      await register({ email: 'b@example.com' });
      expect(
        (await update({ newEmail: 'B@example.com', newPassword: 'password2' }))
          .status,
      ).toBe(409);
      expect((await login('a@example.com', 'password1')).status).toBe(200);
    });
  });

  describe('register', () => {
    it('creates the profile with the optional details', async () => {
      const userId = await register({
        firstName: '  Lidor ',
        lastName: 'Cohen',
        phone: '+972501234567',
      });

      const res = await send('GET', '/users/me', undefined, userId);
      expect(await res.json()).toEqual({
        firstName: 'Lidor',
        lastName: 'Cohen',
        phone: '+972501234567',
        location: null,
      });
      expect(store.profiles.get(userId)).toEqual({
        userId,
        firstName: 'Lidor',
        lastName: 'Cohen',
        phone: '+972501234567',
        location: null,
      });
    });

    it.each([
      ['a Hebrew name', 'לידור', 'כהן'],
      ['two-word names', 'Bar Lev', 'בר לב'],
    ])('accepts %s', async (_name, firstName, lastName) => {
      const userId = await register({ firstName, lastName });
      const res = await send('GET', '/users/me', undefined, userId);
      expect(await res.json()).toMatchObject({ firstName, lastName });
    });

    it('marks an email ending in .test (any case) as a test account, others not', async () => {
      const real = await register();
      const tester = await register({
        email: 'Tester-1@Personal-Copilot.TEST',
      });
      expect(store.users.get(real)?.isTest).toBe(false);
      expect(store.users.get(tester)).toMatchObject({
        email: 'tester-1@personal-copilot.test',
        isTest: true,
      });
    });

    it('works with just email and password', async () => {
      const userId = await register();
      expect(store.profiles.get(userId)).toMatchObject({
        firstName: null,
        lastName: null,
        phone: null,
      });
    });

    it.each([
      ['a local phone number', { phone: '0501234567' }],
      ['an empty first name', { firstName: '   ' }],
      ['a last name over 100 chars', { lastName: 'a'.repeat(101) }],
      ['a digit in a name', { firstName: 'Lidor1' }],
      ['a hyphen in a name', { lastName: 'Bar-Lev' }],
      ['an accented letter', { firstName: 'José' }],
      ['Hebrew niqqud', { firstName: 'שָׁלוֹם' }],
      ['an Arabic name', { firstName: 'علي' }],
      ['a double space', { lastName: 'Bar  Lev' }],
    ])('rejects %s with 400 and creates nothing', async (_name, details) => {
      const res = await send('POST', '/auth/register', {
        email: 'a@example.com',
        password: 'password1',
        ...details,
      });
      expect(res.status).toBe(400);
      expect(store.users.size).toBe(0);
      expect(store.profiles.size).toBe(0);
    });
  });

  describe('GET/PATCH /users/me', () => {
    it('changes only the fields sent, and null clears one', async () => {
      const userId = await register({
        firstName: 'Lidor',
        phone: '+972501234567',
      });

      const res = await send(
        'PATCH',
        '/users/me',
        { lastName: 'Cohen', phone: null },
        userId,
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        firstName: 'Lidor',
        lastName: 'Cohen',
        phone: null,
        location: null,
      });
      expect(store.profiles.get(userId)).toMatchObject({
        firstName: 'Lidor',
        lastName: 'Cohen',
        phone: null,
      });
    });

    it('rejects a PATCH with no fields', async () => {
      const userId = await register();
      const res = await send('PATCH', '/users/me', {}, userId);
      expect(res.status).toBe(400);
      expect(store.profiles.get(userId)).toMatchObject({ firstName: null });
    });

    it('ignores a userId or version in the body', async () => {
      const userId = await register();
      await send(
        'PATCH',
        '/users/me',
        { firstName: 'A', userId: 'other', version: 99 },
        userId,
      );
      expect(store.profiles.get(userId)).toMatchObject({
        userId,
        firstName: 'A',
      });
      expect(store.profiles.get(userId)).not.toHaveProperty('version');
      expect(store.profiles.has('other')).toBe(false);
    });

    it('answers 404 for a user that no longer exists (a still-valid token after delete)', async () => {
      expect((await send('GET', '/users/me', undefined, 'gone')).status).toBe(
        404,
      );
      expect(
        (await send('PATCH', '/users/me', { firstName: 'A' }, 'gone')).status,
      ).toBe(404);
      expect(
        (
          await send(
            'PUT',
            '/users/me/location',
            { lat: 32, lon: 34.8 },
            'gone',
          )
        ).status,
      ).toBe(404);
      expect(store.profiles.has('gone')).toBe(false);
    });

    it.each([
      ['GET', '/users/me', undefined],
      ['PATCH', '/users/me', { firstName: 'A' }],
      ['PUT', '/users/me/location', { lat: 32, lon: 34.8 }],
    ])(
      '%s %s answers 401 without a forwarded user id',
      async (method, path, body) => {
        expect((await send(method, path, body)).status).toBe(401);
      },
    );
  });

  describe('PUT /users/me/location', () => {
    it('saves the location and answers the full profile', async () => {
      const userId = await register({ firstName: 'Lidor' });

      const res = await send(
        'PUT',
        '/users/me/location',
        // An older app still sends its time zone: dropped, not an error.
        { lat: 32.1782, lon: 34.9076, tz: 'Asia/Jerusalem' },
        userId,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as { location: { updatedAt: string } };
      expect(body).toMatchObject({
        firstName: 'Lidor',
        location: { lat: 32.1782, lon: 34.9076 },
      });
      expect(body.location).not.toHaveProperty('tz');
      expect(store.profiles.get(userId)).toMatchObject({
        firstName: 'Lidor',
        location: {
          lat: 32.1782,
          lon: 34.9076,
          updatedAt: new Date(body.location.updatedAt),
        },
      });
    });

    it.each([
      ['a latitude out of range', { lat: 91, lon: 34.8 }],
      ['a latitude as a string', { lat: '32', lon: 34.8 }],
      ['a missing longitude', { lat: 32 }],
    ])('rejects %s with 400', async (_name, body) => {
      const userId = await register();
      expect(
        (await send('PUT', '/users/me/location', body, userId)).status,
      ).toBe(400);
      expect(store.profiles.get(userId)?.location).toBeNull();
    });
  });

  describe('DELETE /auth/account', () => {
    it('deletes the account, profile and refresh tokens', async () => {
      const userId = await register();
      const tokensOf = () =>
        [...store.refreshTokens.values()].filter((t) => t.userId === userId);
      expect(tokensOf()).toHaveLength(1);

      const res = await send('DELETE', '/auth/account', {
        email: 'a@example.com',
        currentPassword: 'password1',
      });

      expect(res.status).toBe(204);
      expect(store.users.has(userId)).toBe(false);
      expect(store.profiles.has(userId)).toBe(false);
      expect(tokensOf()).toEqual([]);
      expect(
        (
          await send('POST', '/auth/login', {
            email: 'a@example.com',
            password: 'password1',
          })
        ).status,
      ).toBe(401);
    });

    it('rejects a wrong password with 401 and keeps the account', async () => {
      const userId = await register();
      const res = await send('DELETE', '/auth/account', {
        email: 'a@example.com',
        currentPassword: 'wrong',
      });
      expect(res.status).toBe(401);
      expect(store.users.has(userId)).toBe(true);
      expect(store.profiles.has(userId)).toBe(true);
    });
  });
});
