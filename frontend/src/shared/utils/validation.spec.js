import { isTestEmail, newEmailProblem } from './validation';

describe('emails a user sets', () => {
  it.each(['a@example.com', ' a@example.com ', 'test@test.com', 'a@b.tests'])(
    'accepts %p',
    (email) => expect(newEmailProblem(email)).toBeNull(),
  );

  it.each(['', 'a@', 'a@b', 'a b@c.d'])('calls %p invalid', (email) =>
    expect(newEmailProblem(email)).toBe('invalid'),
  );

  it.each(['tester-1@personal-copilot.test', 'A@B.TEST', 'a@b.Test '])(
    'refuses the test account email %p',
    (email) => {
      expect(isTestEmail(email)).toBe(true);
      expect(newEmailProblem(email)).toBe('test');
    },
  );
});
