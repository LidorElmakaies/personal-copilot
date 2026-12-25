// GET /admin/status's answer — KrakenD's merge of each service's /health, `{ gateway, <service>: {...}, expected }` —
// as the rows SystemStatus shows: Gateway first, then every expected service; one missing from the answer is down.
const row = (service, health) =>
  health?.status === 'ok'
    ? {
        service,
        status: 'up',
        version: health.version ?? null,
        builtAt: health.builtAt ?? null,
        startedAt: health.startedAt ?? null,
      }
    : {
        service,
        status: 'down',
        version: null,
        builtAt: null,
        startedAt: null,
      };

export function toServiceList(answer) {
  const expected = Array.isArray(answer?.expected) ? answer.expected : [];
  return ['gateway', ...expected].map((service) =>
    row(service, answer?.[service]),
  );
}
