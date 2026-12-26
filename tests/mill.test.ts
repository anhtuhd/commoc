import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demand, shortage, type Mill } from '../lib/shop/mill.ts';
import type { Sale } from '../lib/shop/retail';
test('shortage excludes expired stock and assigns trial packages once across shifts', () => {
  const today = '2026-12-26';
  const m = {
    today,
    active: {},
    lots: [
      { material: 'rice', expiry: today, remaining: 4500 },
      { material: 'rice', expiry: '2026-12-25', remaining: 5000 },
      { product: 'com', expiry: today, remaining: 2 },
    ],
  } as Mill;
  const orders = ['Sáng', 'Chiều'].map((slot, i) => ({
    id: slot,
    number: slot,
    status: 'confirmed',
    payment: 'cod',
    delivery: { date: today, slot },
    items: [{ id: 'com', quantity: i ? 4 : 5, name: 'Cốm', unit: 'gói' }],
  })) as Sale[];
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(shortage(m, 'rice', 6000), { available: 4500, missing: 1500 });
    assert.deepEqual(
      demand(m, orders, 'com', [
        { label: 'Sáng', start: '08:00' },
        { label: 'Chiều', start: '14:00' },
      ]).map((x) => x.missing),
      [3, 4],
    );
  }
});
