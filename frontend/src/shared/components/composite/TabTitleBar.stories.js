import TabTitleBar from './TabTitleBar';

// The top of a tab (app-frame plan, look B): its name and the gear; the account button comes in F2.
export default {
  component: TabTitleBar,
  parameters: { language: 'en' },
};

export const Home = { args: { title: 'Home' } };
export const HebrewFinance = {
  parameters: { language: 'he' },
  args: { title: 'כספים' },
};
