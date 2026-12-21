// Why the server refused a waiting entry (L4.3), told from what the phone knows — its cards and categories —
// not from the server's message: `{ key, params }` for translate(). A card no longer yours, a category
// archived; anything else the general one.
export function refusalReason(entry, cards, categories) {
  if (
    entry.paidWith === 'card' &&
    entry.cardLast4 &&
    !cards.some((c) => c.last4 === entry.cardLast4)
  ) {
    return { key: 'finance.refusedCard', params: { last4: entry.cardLast4 } };
  }
  const category = categories.find((c) => c.id === entry.categoryId);
  if (category?.archivedAt) {
    return { key: 'finance.refusedCategory', params: { name: category.name } };
  }
  return { key: 'finance.refusedOther', params: {} };
}
