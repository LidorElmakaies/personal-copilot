import { URLS } from '../../../shared/config/urls';
import { authorizedFetch } from '../../../shared/http/httpClient';
import { toServiceList } from '../utils/systemStatus';

// No Redux knowledge — calls Gateway only. Admin tokens only (a user gets 403).
// [{ service, status: 'up' | 'down', version, builtAt, startedAt }], Gateway first (utils/systemStatus.js).
export async function getSystemStatus(token) {
  const response = await authorizedFetch(`${URLS.gateway}/admin/status`, token);
  return toServiceList(await response.json());
}
