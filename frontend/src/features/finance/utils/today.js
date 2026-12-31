import { israelIsoDate } from '../../../shared/utils/date';

// Today in Israel, YYYY-MM-DD — the server's "today" too. `setToday` holds it still (stories and specs: the
// example data's day); null lets it go.
let held = null;
export const today = () => held ?? israelIsoDate(new Date());
export const setToday = (day) => {
  held = day;
};
