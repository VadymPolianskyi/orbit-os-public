import { defineDict } from '../lang';

// Date formats (date-fns patterns) and relative day names. Shown through utils/dates.ts.
export default defineDict(
  {
    'dates.full': 'MMM d, yyyy',
    'dates.short': 'MMM d',
    'dates.day': 'EEE, MMM d',
    'dates.dayYear': 'EEE, MMM d, yyyy',
    'dates.month': 'MMMM yyyy',
    'dates.monthShort': 'MMM yyyy',
    'dates.today': 'Today',
    'dates.yesterday': 'Yesterday',
  },
  {
    'dates.full': "d 'de' MMM 'de' yyyy",
    'dates.short': "d 'de' MMM",
    'dates.day': "EEE, d 'de' MMM",
    'dates.dayYear': "EEE, d 'de' MMM 'de' yyyy",
    'dates.month': "MMMM 'de' yyyy",
    'dates.monthShort': 'MMM yyyy',
    'dates.today': 'Hoje',
    'dates.yesterday': 'Ontem',
  },
);
