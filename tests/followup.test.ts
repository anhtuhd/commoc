import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockers, followupRate, splitQuote, type Care, type Blocker } from '../lib/shop/followup.ts';
import type { Sale } from '../lib/shop/retail.ts';
const instant = '2026-10-01T07:00:00Z',
  day = 86400000,
  now = Date.parse(instant) + 31 * day;

test('10 eligible contacts, 3 returns, no double count or refund attribution', () => {
  const tasks: Care[] = [],
    orders: Sale[] = [];
  for (let i = 0; i < 12; i++) {
    const phone = String(i);
    tasks.push({ phone, closedAt: instant, result: i === 10 ? 'missed' : 'reached' } as Care);
    const sale = (days: number, paid = true) =>
      ({
        customer: { phone },
        createdAt: new Date(Date.parse(instant) + days * day).toISOString(),
        paymentStatus: paid ? 'paid' : 'refunded',
        status: 'completed',
      }) as Sale;
    if (i !== 11) orders.push(sale(-1));
    orders.push(sale(30, i < 3 || i >= 10), sale(31));
  }
  tasks.push({ ...tasks[0] });
  assert.deepEqual(followupRate(orders, tasks, now), { eligible: 10, repeat: 3, percent: 30 });
  assert.equal(followupRate(orders, tasks, now - 2 * day).eligible, 0);
  assert.equal(
    followupRate(
      orders,
      tasks.filter((t) => t.phone !== '1'),
      now,
    ).eligible,
    9,
  );
});
test('one inquiry per current reason even with multiple versions; exclude converted and old', () => {
  const row = {
    id: 'a',
    blocker: { id: 'w', by: 'qa', reason: 'multi', at: new Date(now - day).toISOString() } as Blocker,
    gifts: [{}, {}],
  };
  const rows = [
    row,
    row,
    { ...row, id: 'b', gifts: [{ number: 'MV' }] },
    { ...row, id: 'c', blocker: { ...row.blocker, at: instant } },
  ];
  assert.equal(blockers(rows, now).find((x) => x.key === 'multi')?.count, 1);
});
test('12 + 18 boxes, two fees and cumulative capacity, no reservation', () => {
  const slots = [
    { date: '2027-01-01', slot: 'A', remaining: 2, boxesLeft: 20 },
    { date: '2027-01-01', slot: 'B', remaining: 1, boxesLeft: 30 },
  ];
  const stops = [
    { point: 'A', boxes: 12, fee: 20000, slot: '2027-01-01 A' },
    { point: 'B', boxes: 18, fee: 30000, slot: '2027-01-01 B' },
  ];
  const before = JSON.stringify(slots);
  assert.deepEqual(splitQuote(30, stops, slots), { boxes: 30, fee: 50000, errors: [] });
  assert.ok(splitQuote(29, stops, slots).errors.length);
  for (const change of [
    { slot: stops[0].slot },
    { fee: -1 },
    { fee: NaN },
    { slot: '' },
    { boxes: 1.5 },
    { point: '' },
  ])
    assert.ok(splitQuote(30, [stops[0], { ...stops[1], ...change }], slots).errors.length);
  assert.ok(splitQuote(30, [{ ...stops[0], slot: stops[1].slot }, stops[1]], slots).errors.length);
  assert.equal(JSON.stringify(slots), before);
});
