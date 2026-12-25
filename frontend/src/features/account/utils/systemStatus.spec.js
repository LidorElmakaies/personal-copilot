import { toServiceList } from './systemStatus';

const health = (service, version) => ({
  status: 'ok',
  service,
  version,
  builtAt: '2026-12-24T19:21:47Z',
  startedAt: '2026-12-24T21:31:10.524Z',
});

describe('toServiceList', () => {
  it('lists Gateway, then every expected service, each up with its build info', () => {
    const list = toServiceList({
      expected: ['users', 'finance'],
      gateway: { status: 'ok', service: 'gateway', version: '0.5.0' },
      users: health('users', '0.3.2'),
      finance: health('finance', '0.1.0'),
    });
    expect(list.map((s) => [s.service, s.status, s.version])).toEqual([
      ['gateway', 'up', '0.5.0'],
      ['users', 'up', '0.3.2'],
      ['finance', 'up', '0.1.0'],
    ]);
    expect(list[0]).toMatchObject({
      builtAt: null,
      startedAt: null,
    });
    expect(list[1]).toMatchObject({
      builtAt: '2026-12-24T19:21:47Z',
      startedAt: '2026-12-24T21:31:10.524Z',
    });
  });

  it('shows an expected service missing from the answer as down', () => {
    const list = toServiceList({
      expected: ['users', 'finance'],
      gateway: { status: 'ok', service: 'gateway', version: '0.5.0' },
      users: health('users', '0.3.2'),
    });
    expect(list[2]).toEqual({
      service: 'finance',
      status: 'down',
      version: null,
      builtAt: null,
      startedAt: null,
    });
  });

  it('shows a service that answered without status ok as down', () => {
    const list = toServiceList({
      expected: ['users'],
      gateway: { status: 'ok' },
      users: { status: 'starting' },
    });
    expect(list[1].status).toBe('down');
  });

  it('copes with an answer with no list', () => {
    expect(toServiceList({}).map((s) => s.service)).toEqual(['gateway']);
    expect(toServiceList(null)[0].status).toBe('down');
  });
});
