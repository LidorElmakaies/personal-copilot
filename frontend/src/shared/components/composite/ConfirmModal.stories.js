import ConfirmModal from './ConfirmModal';

// Yes / No unless the caller names its buttons.
export default {
  component: ConfirmModal,
  parameters: { language: 'en' },
  args: { visible: true, message: 'Log in to view Account?' },
  argTypes: {
    onConfirm: { action: 'confirmed' },
    onCancel: { action: 'cancelled' },
  },
};

export const YesNo = {};
export const Hebrew = {
  parameters: { language: 'he' },
  args: { message: 'להתחבר כדי לפתוח את חשבון?' },
};

// With `onClose` (Finance's Delete, artboards 30–33): an X and a tap outside close it, no No.
const sure = {
  title: 'Are you sure?',
  message: '“Weekly groceries” will be deleted. This can’t be undone.',
  confirmLabel: 'Yes, delete',
  confirmVariant: 'danger',
};
export const CloseX = {
  args: { message: 'Delete “Weekly groceries”?' },
  argTypes: { onClose: { action: 'closed' } },
};
export const AreYouSure = {
  args: sure,
  argTypes: { onClose: { action: 'closed' } },
};
export const Busy = {
  args: { ...sure, busy: true },
  argTypes: { onClose: { action: 'closed' } },
};
export const Failed = {
  args: { ...sure, error: "Can't reach the server — not deleted. Try again" },
  argTypes: { onClose: { action: 'closed' } },
};
export const HebrewAreYouSure = {
  parameters: { language: 'he' },
  args: {
    title: 'בטוח?',
    message: 'הרשומה "קניות שבועיות" תימחק. אי אפשר לבטל את זה.',
    confirmLabel: 'כן, למחוק',
    confirmVariant: 'danger',
    error: 'אין חיבור לשרת — לא נמחק. נסו שוב',
  },
  argTypes: { onClose: { action: 'closed' } },
};
