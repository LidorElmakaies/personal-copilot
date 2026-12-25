// Extend this list to add a role — the JWT payload and the `users.role` column
// (plain `text`, no enum constraint) all follow from it, so no schema change is needed to grow the set.
export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface JwtPayload {
  sub: string;
  role: UserRole;
  // No /me lookup — the client decodes this directly. See docs/specs/services.md#users.
  email: string;
}

/** Implemented by JsonWebTokenService; Users signs access tokens, Gateway (KrakenD) checks them. */
export interface IJwtService {
  sign(payload: JwtPayload, expiresIn: string): string;
}
