import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JsonWebTokenService } from './jsonwebtoken.service';
import { JWT_SERVICE } from './tokens';

// Users Service imports this for JWT_SERVICE: it signs the access tokens Gateway (KrakenD) checks.
@Module({
  imports: [ConfigModule],
  providers: [{ provide: JWT_SERVICE, useClass: JsonWebTokenService }],
  exports: [JWT_SERVICE],
})
export class AuthKernelModule {}
