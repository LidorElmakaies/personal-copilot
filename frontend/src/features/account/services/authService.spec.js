import { login, register, TOO_MANY_ATTEMPTS } from './authService';

// Gateway's own 429 has no body: a friendly, translatable key instead of "HTTP 429".

jest.mock('../../../shared/config/urls', () => ({
  URLS: { gateway: 'https://gw' },
}));

const answer = (status, body) =>
  jest.spyOn(global, 'fetch').mockResolvedValue(
    new Response(body === undefined ? '' : JSON.stringify(body), { status }),
  );

afterEach(() => jest.restoreAllMocks());

it.each([
  ['login', () => login({ email: 'a@b.c', password: 'p' })],
  ['register', () => register({ email: 'a@b.c', password: 'password1' })],
])('%s: a 429 is the too-many-attempts message', async (_name, call) => {
  answer(429);
  await expect(call()).rejects.toThrow(TOO_MANY_ATTEMPTS);
});

it("other errors keep the server's message", async () => {
  answer(401, { message: 'Invalid email or password' });
  await expect(login({ email: 'a@b.c', password: 'p' })).rejects.toThrow(
    'Invalid email or password',
  );
});
