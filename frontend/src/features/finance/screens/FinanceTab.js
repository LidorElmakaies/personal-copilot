import { RequireAuthNotice, useRequireAuth } from '../../account';
import { useTranslate } from '../../../shared/i18n/translate';
import FinanceScreen from './FinanceScreen';

// The Finance tab: its month once logged in, else screen 9. The only tab that needs login (Finance
// lives on the server); Home, Calendar and Settings never ask.
export default function FinanceTab() {
  return useRequireAuth() ? <FinanceScreen /> : <FinanceLoggedOut />;
}

export function FinanceLoggedOut() {
  const translate = useTranslate();
  return (
    <RequireAuthNotice
      title={translate('tabs.finance')}
      message={translate('finance.loggedOut')}
      asTab
    />
  );
}
