import { useState } from 'react';
import { FINANCE_SETTINGS } from '../mocks';
import FinanceSettings from './FinanceSettings';

const card = (cardLast4, billingDay, issuer = null) => ({
  id: `card-${cardLast4}`,
  cardLast4,
  issuer,
  billingDay,
});
const ONE = [card('4821', 10, 'MAX')];
const THREE = [...ONE, card('5520', 2), card('1177', 31, 'Isracard')];
const fail = (unreachable) => () => Promise.reject({ unreachable });

// Changed here only; `refuse`: every card change fails (`'unreachable'` or `'failed'`).
const Settings = ({ cards, reminders, refuse, ...args }) => {
  const [current, setCurrent] = useState(cards);
  const [times, setTimes] = useState(reminders);
  const ok =
    (change) =>
    async (...a) =>
      setCurrent(change(...a));
  const no = refuse && fail(refuse === 'unreachable');
  return (
    <FinanceSettings
      {...args}
      cards={current}
      reminders={times}
      onBillingDay={
        no ??
        ok((c, day) =>
          current.map((x) => (x.id === c.id ? { ...x, billingDay: day } : x)),
        )
      }
      onAddCard={no ?? ok((last4) => [...current, card(last4, 10)])}
      onRemoveCard={no ?? ok((c) => current.filter((x) => x.id !== c.id))}
      onRemindersChange={(part) => setTimes({ ...times, ...part })}
    />
  );
};

export default {
  component: FinanceSettings,
  parameters: { language: 'en' },
  render: (args) => <Settings {...args} />,
  args: { cards: ONE, reminders: FINANCE_SETTINGS.reminders },
  argTypes: { onCategories: { action: 'categories' } },
};

export const OneCard = {};
export const ThreeCards = { args: { cards: THREE } };
export const NoCards = { args: { cards: [] } };
export const RemindersOff = {
  args: { reminders: { enabled: false, hour: 21, minute: 0 } },
};
// Open a card and tap its day: the server is out of reach — it says so, the day stays.
export const CantReach = { args: { refuse: 'unreachable' } };
export const Refused = { args: { refuse: 'failed' } };
export const Hebrew = { parameters: { language: 'he' } };
export const HebrewThreeCards = {
  parameters: { language: 'he' },
  args: { cards: THREE },
};
