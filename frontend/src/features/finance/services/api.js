import { CATEGORIES, TODAY } from '../mocks';
import { monthSummary } from '../utils/spending';
import * as real from './financeApi';
import fake from './financeApi.fake';

// What the finance thunks call: financeApi.js's functions. Entries, categories and cards are the server's
// (B2). The rest is still an example, kept in memory until the app reloads, and moves to the server a stage
// at a time: photos (B5), the monthly check (B6–B8). B12 drops the fake from the app.

// The server doesn't total a month until B3: added up here from its entries, by the rule it will use.
async function getSummary(token, month) {
  const entries = await real.listEntries(token, month);
  const spentOn = [...new Set(entries.map((e) => e.categoryId))];
  return monthSummary(
    month,
    entries,
    spentOn.map((id) => ({ id })),
  );
}

// Photos of the server's entries: the fake keeps each one's under an example entry standing in for it.
const EXAMPLE_CATEGORY = CATEGORIES.at(-1).id;
const photoIds = new Map(); // the server's entry id → its photos' ids
const withPhotos = (entry) => ({
  ...entry,
  attachmentIds: photoIds.get(entry.id) ?? entry.attachmentIds,
});

async function uploadAttachment(token, entryId, photo, onProgress) {
  const standIn = await fake.createEntry(token, {
    clientId: entryId,
    occurredOn: TODAY,
    amountAgorot: 1,
    direction: 'expense',
    categoryId: EXAMPLE_CATEGORY,
    paidWith: 'cash',
    cardLast4: null,
    description: '',
  });
  const answer = await fake.uploadAttachment(
    token,
    standIn.id,
    photo,
    onProgress,
  );
  photoIds.set(entryId, [...(photoIds.get(entryId) ?? []), answer.id]);
  return answer;
}

async function deleteAttachment(token, id) {
  await fake.deleteAttachment(token, id);
  for (const [entryId, ids] of photoIds) {
    photoIds.set(
      entryId,
      ids.filter((i) => i !== id),
    );
  }
}

// The example statement's charges don't know your categories, and answering one makes no real entry.
const answerLine = (token, lineId, answer) =>
  fake.answerLine(token, lineId, { ...answer, categoryId: EXAMPLE_CATEGORY });

export default {
  ...real,
  listEntries: async (token, month) =>
    (await real.listEntries(token, month)).map(withPhotos),
  createEntry: async (token, entry) =>
    withPhotos(await real.createEntry(token, entry)),
  updateEntry: async (token, id, changes) =>
    withPhotos(await real.updateEntry(token, id, changes)),
  getSummary,
  uploadAttachment,
  attachmentImage: fake.attachmentImage,
  deleteAttachment,
  uploadStatement: fake.uploadStatement,
  listStatements: fake.listStatements,
  getStatement: fake.getStatement,
  retryStatement: fake.retryStatement,
  getToReview: fake.getToReview,
  answerLine,
  confirmLine: fake.confirmLine,
  rejectLine: fake.rejectLine,
};
