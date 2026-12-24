import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HealthController } from '../src/api/controllers/health.controller';
import { PingController } from '../src/api/controllers/ping.controller';
import { FINANCE_MIGRATIONS } from '../src/infrastructure/postgres/migrations';

// The Finance Service over HTTP, without a database: what B0's skeleton answers.
describe('finance', () => {
  let app: INestApplication;
  let base: string;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController, PingController],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
    base = await app.getUrl();
  });

  afterEach(() => app.close());

  it('GET /health is ok and names the service', async () => {
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: 'ok',
      service: 'finance',
    });
  });

  it('GET /finance/ping answers with the user id Gateway forwarded', async () => {
    const res = await fetch(`${base}/finance/ping`, {
      headers: { 'x-user-id': 'user-1' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, userId: 'user-1' });
  });

  it('GET /finance/ping without a forwarded user id is a 401', async () => {
    expect((await fetch(`${base}/finance/ping`)).status).toBe(401);
  });

  it('anything else is a 404', async () => {
    expect((await fetch(`${base}/entries`)).status).toBe(404);
  });

  it('has no migrations until its first tables', () => {
    expect(FINANCE_MIGRATIONS).toEqual([]);
  });
});
