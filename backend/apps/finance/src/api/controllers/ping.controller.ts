import { ForwardedUserId } from '@app/auth-kernel';
import { Controller, Get } from '@nestjs/common';

// GET /finance/ping through Gateway (auth: 'user'): proves the signed-in path reaches Finance with the
// caller's id. Nothing stored. Finance plan B0.3.
@Controller('finance')
export class PingController {
  @Get('ping')
  ping(@ForwardedUserId() userId: string) {
    return { ok: true, userId };
  }
}
