import { refusalReason } from './refusal';

const cards = [{ last4: '4821' }];
const categories = [
  { id: 'cat-food', name: 'Eating out', archivedAt: null },
  { id: 'cat-old', name: 'Gym', archivedAt: '2026-10-01T00:00:00Z' },
];
const entry = (own) => ({
  paidWith: 'cash',
  cardLast4: null,
  categoryId: 'cat-food',
  ...own,
});

describe('why the server refused an entry', () => {
  it('a card no longer yours', () => {
    expect(
      refusalReason(
        entry({ paidWith: 'card', cardLast4: '5520' }),
        cards,
        categories,
      ),
    ).toEqual({ key: 'finance.refusedCard', params: { last4: '5520' } });
  });

  it('an archived category', () => {
    expect(
      refusalReason(entry({ categoryId: 'cat-old' }), cards, categories),
    ).toEqual({ key: 'finance.refusedCategory', params: { name: 'Gym' } });
  });

  it('anything else: the general one — one of your cards and a live category included', () => {
    expect(
      refusalReason(
        entry({ paidWith: 'card', cardLast4: '4821' }),
        cards,
        categories,
      ),
    ).toEqual({ key: 'finance.refusedOther', params: {} });
  });
});
