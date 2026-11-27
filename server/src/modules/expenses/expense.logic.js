import { DAY } from '../leave/leave.dates.js';

export const MAX_EXPENSE_AGE_DAYS = 365;
export const MAX_MINOR_UNITS = 2_147_483_647;

const utcDay = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

export function expenseDateError(expenseDate, today) {
  const expenseDay = utcDay(expenseDate);
  const todayDay = utcDay(today);
  if (expenseDay > todayDay) return 'Expense date cannot be in the future';
  if (todayDay - expenseDay > MAX_EXPENSE_AGE_DAYS * DAY) return 'Expense date cannot be older than 365 days';
  return null;
}

export function totalMinor(items) {
  return items.reduce((total, item) => total + item.amountMinor, 0);
}

export function missingReceiptItems(items) {
  return items.filter((item) => item.category.requiresReceipt && !item.receiptAvailable);
}
