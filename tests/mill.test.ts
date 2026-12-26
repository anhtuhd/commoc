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
import { lotSummary, expiryBand, type Lot } from '../lib/shop/mill.ts';
import { dayVN } from '../lib/shop/retail.ts';
test('expiry at midnight in Vietnam', () => {
  assert.equal(expiryBand('2027-01-01', dayVN('2026-12-31T16:59:59Z')), 'Hết hạn ngày mai');
  assert.equal(expiryBand('2027-01-01', dayVN('2026-12-31T17:00:00Z')), 'Hết hạn hôm nay');
  assert.equal(expiryBand('2026-12-31', dayVN('2026-12-31T17:00:00Z')), 'Quá hạn');
});
test('inventory movement across counts 10 to 5 to 9 to 12 and manual difference', () => {
  const l: Lot = { code: 'A', remaining: 10, qty: 10, revision: 'a', expiry: '2099-01-01', baseline: 10, moves: [] };
  for (const [kind, delta, n] of [
    ['issued', -5, 5],
    ['received', 4, 9],
    ['returned', 3, 12],
  ] as const) {
    l.moves!.push({ kind, delta, at: '' });
    l.remaining = n;
    assert.equal(lotSummary(l).closing, n);
  }
  l.counts = [{ amount: 11, balance: 12, index: 3, by: 'QA', at: '' }];
  l.moves!.push({ kind: 'adjust', delta: -1, at: '' });
  assert.equal(lotSummary(l).difference, 1);
  assert.equal(l.remaining, 12);
});
test('two products and three separate closeouts retain their original movement totals', () => {
  for (const code of ['rice', 'cake']) {
    const l: Lot = {
      code,
      expiry: '2099-01-01',
      revision: 'r',
      remaining: 20,
      qty: 20,
      baseline: 20,
      counts: [],
      moves: [],
    };
    for (const shift of ['Sáng', 'Trưa', 'Tối']) {
      l.moves!.push({ kind: 'issued', at: '', delta: -2 });
      l.remaining -= 2;
      l.counts!.push({
        amount: l.remaining - 1,
        balance: l.remaining,
        shift,
        index: l.moves!.length,
        by: 'qa',
        at: '',
      });
    }
    assert.deepEqual(
      [0, 1, 2].map((i) => lotSummary(l, i).closing),
      [18, 16, 14],
    );
    assert.equal(lotSummary(l).opening, 14);
    assert.equal(lotSummary(l).issued, 0);
  }
});
