import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDay } from '../lib/shop/day.ts';
import { dayVN } from '../lib/shop/retail.ts';
type Source = Parameters<typeof buildDay>[0];
const today = '2026-12-26',
  next = '2026-12-27';
test('VN midnight, latest quote, consent and distinct work per group', () => {
  const q = { id: 'v1', expires: today };
  const data = {
    orders: [],
    inquiries: [
      { id: '1', gifts: [q] },
      { id: '2', gifts: [{ ...q, preliminary: true }] },
      { id: '3', gifts: [{ ...q, number: '123' }, q] },
    ],
    crm: { x: { consent: true } },
    care: [
      { id: 'a', phone: 'x', due: today },
      { id: 'b', phone: 'y', due: today },
      { id: 'a', phone: 'x', due: today },
    ],
  } as unknown as Source;
  const before = dayVN(today + 'T16:59:59Z'),
    after = dayVN(today + 'T17:00:00Z');
  assert.equal(after, next);
  assert.equal(buildDay(data, 'owner', before).length, 4);
  assert.equal(buildDay(data, 'staff', before).length, 3);
  assert.deepEqual(
    buildDay(data, 'manager', after).map((t) => t.group),
    ['Hẹn quá hạn'],
  );
  assert.deepEqual(buildDay({ ...data, crm: {} }, 'staff', after), []);
});
test('three shifts, trial lots, current delivery date for COD and role boundaries', () => {
  const orders = ['A', 'B', 'C'].map((slot) => ({
    number: slot,
    items: [{ name: 'Cốm', quantity: 2 }],
    delivery: { date: today, slot },
    status: 'confirmed',
    payment: 'cod',
    paymentStatus: 'paid',
    total: 15,
  }));
  const lot = { expiry: next, remaining: 1, product: 'rice' };
  const data = {
    orders: [
      ...orders,
      { ...orders[0], delivery: { date: next, slot: 'A' }, number: 'future' },
      { number: 'X', status: 'delivery_failed' },
    ],
    mill: {
      active: { rice: true },
      lots: [
        { ...lot, code: 'trial' },
        { ...lot, live: true, code: 'sale' },
        { ...lot, remaining: 0, code: 'empty' },
      ],
    },
  } as unknown as Source;
  const tasks = (role: string) => buildDay(data, role, today);
  assert.equal(tasks('production').length, 3);
  assert.deepEqual(
    tasks('warehouse').map((t) => t.group),
    ['Lô thử', 'Lô chính thức'],
  );
  assert.equal(tasks('accountant').length, 3);
  assert.equal(tasks('staff')[0].id, 'X');
  assert.equal(tasks('manager').length, 9);
  assert.deepEqual(tasks('editor'), []);
  assert.deepEqual(buildDay({ orders: [], products: [] }, 'owner'), []);
});
