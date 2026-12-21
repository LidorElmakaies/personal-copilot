import ConnectionNotice from './ConnectionNotice';

export default {
  component: ConnectionNotice,
  parameters: { language: 'en' },
  args: { reachable: false, waiting: 0 },
};

export const Unreachable = {};
// Unreachable wins: the "not sent" badges show what's waiting.
export const UnreachableWithWaiting = { args: { waiting: 2 } };
export const Waiting = { args: { reachable: true, waiting: 2 } };
export const OneWaiting = { args: { reachable: true, waiting: 1 } };
// Reachable with nothing waiting: no notice at all (an empty story).
export const AllSent = { args: { reachable: true, waiting: 0 } };
export const HebrewUnreachable = { parameters: { language: 'he' } };
// Entries the server refused (artboard 36): their own notice — alone, or with the waiting one.
export const Refused = { args: { reachable: true, refused: 1 } };
export const RefusedAndWaiting = {
  args: { reachable: true, waiting: 2, refused: 1 },
};
export const HebrewRefused = {
  parameters: { language: 'he' },
  args: { reachable: true, refused: 2 },
};
export const HebrewWaiting = {
  parameters: { language: 'he' },
  args: { reachable: true, waiting: 2 },
};
export const HebrewOneWaiting = {
  parameters: { language: 'he' },
  args: { reachable: true, waiting: 1 },
};
