import { login, register } from './authService';

// Errors carry the server's message and the status, for errorKey to word.

jest.mock('../../../shared/config/urls', () => ({
  URLS: { gateway: 'https://gw' },
}));

const answer = (status, body) =>
  jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(
      new Response(body === undefined ? '' : JSON.stringify(body), { status }),
    );

afterEach(() => jest.restoreAllMocks());

it.each([
  ['login', () => login({ email: 'a@b.c', password: 'p' })],
  ['register', () => register({ email: 'a@b.c', password: 'password1' })],
])('%s: a 429 (no body) carries its status', async (_name, call) => {
  answer(429);
  await expect(call()).rejects.toMatchObject({ status: 429 });
});

it("other errors keep the server's message", async () => {
  answer(401, { message: 'Invalid email or password' });
  await expect(login({ email: 'a@b.c', password: 'p' })).rejects.toMatchObject({
    status: 401,
    message: 'Invalid email or password',
  });
});
