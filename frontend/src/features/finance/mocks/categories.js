// Example categories, the defaults a new user gets (README §5's shape); names in either language.
const category = (id, name, icon, sortOrder) => ({
  id,
  name,
  icon,
  kind: 'expense',
  sortOrder,
  archivedAt: null,
});

export const CATEGORIES = [
  category('cat-housing', 'Housing', 'home-outline', 1),
  category('cat-groceries', 'Groceries', 'cart-outline', 2),
  category('cat-eating-out', 'Eating out', 'restaurant-outline', 3),
  category('cat-transport', 'תחבורה', 'car-outline', 4),
  category('cat-bills', 'חשבונות', 'receipt-outline', 5),
  category('cat-subscriptions', 'Subscriptions', 'repeat-outline', 6),
  category('cat-shopping', 'Shopping', 'bag-handle-outline', 7),
  category('cat-gifts', 'מתנות', 'gift-outline', 8),
  category('cat-health', 'בריאות', 'medkit-outline', 9),
  category('cat-other', 'Other', 'ellipsis-horizontal', 10),
];
