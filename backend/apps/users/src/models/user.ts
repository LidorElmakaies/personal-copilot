import type { UserRole } from '@app/auth-kernel';

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  role: UserRole;
  /** A test account (its email ends in .test) — see isTestEmail. */
  isTest: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Test accounts' emails end in `.test` (a reserved top-level domain: no real mailbox has one).
 * Gateway and the app refuse such an email, so only scripts/test-accounts.js, on the Docker network,
 * makes one.
 */
export function isTestEmail(email: string): boolean {
  return email.toLowerCase().endsWith('.test');
}
