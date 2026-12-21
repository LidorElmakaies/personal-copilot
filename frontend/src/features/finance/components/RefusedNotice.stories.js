import RefusedNotice from './RefusedNotice';

export default {
  component: RefusedNotice,
  parameters: { language: 'en' },
  args: {
    reason: { key: 'finance.refusedCard', params: { last4: '3388' } },
    retrying: false,
  },
};

// Artboard 37's box: a card no longer yours.
export const CardRemoved = {};
export const CategoryArchived = {
  args: {
    reason: { key: 'finance.refusedCategory', params: { name: 'Gym' } },
  },
};
// Anything else the phone can't tell.
export const Other = {
  args: { reason: { key: 'finance.refusedOther', params: {} } },
};
// Try again on its way.
export const Retrying = { args: { retrying: true } };
export const Hebrew = { parameters: { language: 'he' } };
export const HebrewOther = {
  parameters: { language: 'he' },
  args: { reason: { key: 'finance.refusedOther', params: {} } },
};
