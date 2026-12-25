import { ConfigService } from '@nestjs/config';
import jwt from 'jsonwebtoken';
import { USER_ROLES } from './interfaces/jwt-service.interface';
import { JsonWebTokenService } from './jsonwebtoken.service';

// Users signs; Gateway (KrakenD, devops/krakend/krakend.json) checks HS256 with the same JWT_SECRET.
const service = (JWT_SECRET?: string) =>
  new JsonWebTokenService(new ConfigService({ JWT_SECRET }));

describe('JsonWebTokenService', () => {
  const secret = 'shared-secret-of-at-least-32-bytes-long';

  it.each(USER_ROLES)(
    'signs a %s token as HS256 with JWT_SECRET, its claims unchanged',
    (role) => {
      const payload = { sub: 'u-1', role, email: 'a@b.c' };
      const token = service(secret).sign(payload, '15m');
      expect(jwt.decode(token, { complete: true })?.header.alg).toBe('HS256');
      const claims = jwt.verify(token, secret) as jwt.JwtPayload;
      expect(claims).toMatchObject(payload);
      expect(claims.exp! - claims.iat!).toBe(15 * 60);
    },
  );

  it('without JWT_SECRET it throws instead of signing', () => {
    expect(() =>
      service().sign({ sub: 'u-1', role: 'user', email: 'a@b.c' }, '15m'),
    ).toThrow('JWT_SECRET is not configured');
  });
});
