import { useState } from 'react';
import { CATEGORIES } from '../mocks';
import {
  addCategory,
  archiveCategory,
  editCategory,
  restoreCategory,
} from '../utils/categories';
import CategoryEditor from './CategoryEditor';

const AT = '2026-10-27T18:00:00.000Z';

// Changed here only; `refuse`: every change fails (`'unreachable'` or `'failed'`).
const Editor = ({ initial, refuse }) => {
  const [categories, setCategories] = useState(initial);
  const server =
    (change) =>
    async (...a) => {
      if (refuse) throw { unreachable: refuse === 'unreachable' };
      setCategories(change(...a));
    };
  return (
    <CategoryEditor
      categories={categories}
      onCreate={server((fields) => addCategory(categories, fields).categories)}
      onEdit={server((id, fields) => editCategory(categories, id, fields))}
      onArchive={server((id) => archiveCategory(categories, id, AT))}
      onRestore={server((id) => restoreCategory(categories, id))}
    />
  );
};

const withArchived = archiveCategory(CATEGORIES, 'cat-gifts', AT);
// Its name is taken by an active one: Restore says so.
const withTaken = [
  ...withArchived,
  { ...CATEGORIES[1], id: 'cat-old', archivedAt: AT },
];

export default {
  component: CategoryEditor,
  parameters: { language: 'en' },
  render: (args) => <Editor {...args} />,
  args: { initial: CATEGORIES },
};

export const NoneArchived = {};
export const OneArchived = { args: { initial: withArchived } };
export const RestoreTaken = { args: { initial: withTaken } };
// Can't be archived.
export const OnlyOne = { args: { initial: CATEGORIES.slice(0, 1) } };
export const LongName = {
  args: {
    initial: [
      { ...CATEGORIES[0], name: 'Kids and after-school classes' },
      ...CATEGORIES.slice(1),
    ],
  },
};
export const Hebrew = {
  parameters: { language: 'he' },
  args: { initial: withArchived },
};
// Save, Archive or Restore: the server is out of reach — each says so.
export const CantReach = {
  args: { initial: withArchived, refuse: 'unreachable' },
};
