import FinanceSettingsScreen from './FinanceSettingsScreen';

export default {
  component: FinanceSettingsScreen,
  parameters: { layout: 'fullscreen', language: 'en' },
};

export const Default = {};
export const Hebrew = { parameters: { language: 'he' } };
// The server out of reach on opening: why, with Retry.
export const CantReach = {
  parameters: {
    state: {
      finance: {
        cards: {
          items: null,
          status: 'failed',
          error: { message: 'Network request failed', unreachable: true },
        },
      },
    },
  },
};
