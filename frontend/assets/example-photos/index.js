// Made-up receipts: the photos of the stories, the specs and the fake API's example entries.
export const EXAMPLE_PHOTOS = [
  require('./receipt-1.jpg'),
  require('./receipt-2.jpg'),
  require('./receipt-3.jpg'),
  require('./receipt-4.jpg'),
  require('./receipt-5.jpg'),
  require('./receipt-6.jpg'),
  require('./receipt-7.jpg'),
  require('./receipt-8.jpg'),
].map((source, i) => ({ id: `photo-${i + 1}`, source }));
