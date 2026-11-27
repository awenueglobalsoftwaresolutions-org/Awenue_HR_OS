import test from 'node:test';
import assert from 'node:assert/strict';
import { expenseDateError, missingReceiptItems, totalMinor } from './expense.logic.js';

test('expense dates accept today and the 365-day boundary, but reject future and older dates', () => {
  const today = new Date('2025-06-15T00:00:00.000Z');
  assert.equal(expenseDateError(new Date('2025-06-15T00:00:00.000Z'), today), null);
  assert.equal(expenseDateError(new Date('2024-06-15T00:00:00.000Z'), today), null);
  assert.equal(expenseDateError(new Date('2025-06-16T00:00:00.000Z'), today), 'Expense date cannot be in the future');
  assert.equal(expenseDateError(new Date('2024-06-14T00:00:00.000Z'), today), 'Expense date cannot be older than 365 days');
});

test('claim totals use integer minor units and missing receipts follow category rules', () => {
  const items = [
    { amountMinor: 12550, category: { requiresReceipt: true }, receiptAvailable: false },
    { amountMinor: 2500, category: { requiresReceipt: false }, receiptAvailable: false },
    { amountMinor: 100, category: { requiresReceipt: true }, receiptAvailable: true },
  ];
  assert.equal(totalMinor(items), 15150);
  assert.deepEqual(missingReceiptItems(items).map((item) => item.amountMinor), [12550]);
});
