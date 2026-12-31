import api from './api';
import * as real from './financeApi';

// What isn't the server's yet, over its entries: their example photos, and the month's total (until B3).
jest.mock('./financeApi', () => ({
  __esModule: true,
  ...jest.requireActual('./financeApi'),
  listEntries: jest.fn(),
  updateEntry: jest.fn(),
}));

const entry = (id, amountAgorot, own = {}) => ({
  id,
  amountAgorot,
  direction: 'expense',
  categoryId: 'food',
  attachmentIds: [],
  ...own,
});

it('has every function the real client has, and only those', () => {
  expect(Object.keys(api).sort()).toEqual(Object.keys(real).sort());
});

it('an example photo shows on its own entry until it’s deleted', async () => {
  real.listEntries.mockResolvedValue([entry('e-1', 100), entry('e-2', 200)]);
  real.updateEntry.mockResolvedValue(entry('e-1', 150));
  const photosOf = async () =>
    (await api.listEntries('t', '2027-01')).map((e) => e.attachmentIds);
  const photo = { uri: 'file:///p.jpg', name: 'p.jpg' };
  const { id } = await api.uploadAttachment('t', 'e-1', photo);
  expect(await photosOf()).toEqual([[id], []]);
  expect((await api.updateEntry('t', 'e-1', {})).attachmentIds).toEqual([id]);
  expect(await api.attachmentImage('t', id)).toEqual({ uri: photo.uri });
  await api.deleteAttachment('t', id);
  expect(await photosOf()).toEqual([[], []]);
});

it('totals the month from the server’s entries', async () => {
  real.listEntries.mockResolvedValue([
    entry('e-1', 100),
    entry('e-2', 500, { categoryId: 'rent' }),
    entry('e-3', 900, { direction: 'income' }),
    entry('e-4', 50),
  ]);
  expect(await api.getSummary('t', '2027-01')).toEqual({
    month: '2027-01',
    spentAgorot: 650,
    receivedAgorot: 900,
    categories: [
      { categoryId: 'rent', amountAgorot: 500 },
      { categoryId: 'food', amountAgorot: 150 },
    ],
  });
});
