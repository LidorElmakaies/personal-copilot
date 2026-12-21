import FinanceStatus from './FinanceStatus';

export default { component: FinanceStatus, parameters: { language: 'en' } };

// The month on its way (the fake's "slow"), the server out of reach ("offline"), an error ("fails").
export const Loading = { args: { state: 'loading' } };
export const Unreachable = { args: { state: 'failed', unreachable: true } };
export const Failed = { args: { state: 'failed' } };
export const HebrewLoading = {
  parameters: { language: 'he' },
  args: { state: 'loading' },
};
export const HebrewUnreachable = {
  parameters: { language: 'he' },
  args: { state: 'failed', unreachable: true },
};
export const HebrewFailed = {
  parameters: { language: 'he' },
  args: { state: 'failed' },
};
