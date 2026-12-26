import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kitchenShifts, type KitchenOrder } from '../lib/shop/kitchen.ts';

const morning = { date: '2026-12-26', slot: 'Sáng' };
const product = { id: 'com', name: 'Cốm tươi', unit: '500g' };
function order(id: string, quantity: number, patch: Partial<KitchenOrder> = {}): KitchenOrder {
  return {
    id,
    number: 'MV-' + id,
    delivery: morning,
    status: 'confirmed',
    payment: 'cod',
    paymentStatus: 'unpaid',
    items: [{ ...product, quantity }],
    ...patch,
  };
}
const example = [
  order('A', 3),
  order('B', 2, { payment: 'bank', paymentStatus: 'paid', status: 'preparing' }),
  order('C', 1, { status: 'preparing', ops: { ready: true } }),
  order('D', 4, { payment: 'bank' }),
  order('E', 2, { status: 'cancelled' }),
];
test('A–E: only confirmed COD and paid bank orders count, finished items remain separate', () => {
  const shifts = kitchenShifts(example);
  assert.equal(shifts.length, 1);
  assert.deepEqual(shifts[0].orders.map((o) => o.number).sort(), ['MV-A', 'MV-B', 'MV-C']);
  const d = shifts[0].dishes[0];
  assert.deepEqual([d.waiting, d.working, d.ready, d.remaining], [3, 2, 1, 5]);
  const done = kitchenShifts(example.map((o) => (o.id === 'B' ? { ...o, ready: true } : o)))[0].dishes[0];
  assert.deepEqual([done.remaining, done.ready], [3, 3]);
  assert.equal(example[1].ready, undefined);
});
test('the redacted production payload and manager payload group identically', () => {
  const projection = example.slice(0, 3).map(({ id, number, status, items, delivery, ops }) => ({
    id,
    number,
    status,
    items,
    delivery,
    ready: !!ops?.ready,
  }));
  assert.deepEqual(kitchenShifts(projection), kitchenShifts(example));
  for (const status of ['new', 'shipping', 'completed', 'delivery_failed', 'cancelled']) {
    assert.deepEqual(kitchenShifts([order('X', 2, { status })]), []);
  }
});
test('three shifts and unscheduled orders stay separate, even if they share a slot label', () => {
  const q = kitchenShifts([
    order('X', 9, { delivery: undefined }),
    order('T', 5, { delivery: { date: '2026-12-27', slot: 'Sáng' } }),
    order('N', 7, { delivery: { ...morning, slot: 'Chiều' } }),
    ...example,
  ]);
  assert.equal(q.length, 4);
  assert.equal(q.find((s) => !s.date)?.dishes[0].remaining, 9);
  assert.equal(q.find((s) => s.slot === 'Chiều')?.dishes[0].remaining, 7);
  assert.equal(q.find((s) => s.date === '2026-12-27')?.dishes[0].remaining, 5);
  assert.equal(q.find((s) => s.date === morning.date && s.slot === 'Sáng')?.dishes[0].remaining, 5);
});
test('aggregate only identical units, options and notes, merge repeated lines within one order', () => {
  const a = { id: 'a', name: 'Nhỏ', groupId: 'size', groupName: 'Cỡ' },
    b = { id: 'b', name: 'Sen', groupId: 'taste', groupName: 'Vị' };
  const item = { ...product, quantity: 1, note: 'ít đường', options: [a, b] };
  const o = order('1', 1, {
    items: [
      item,
      { ...item, options: [b, a] },
      { ...item, note: 'không đường' },
      { ...item, options: [a] },
      { ...item, unit: 'Hộp' },
      { ...item, id: 'new' },
    ],
  });
  const [s] = kitchenShifts([o, order('2', 1, { items: [item] })]);
  assert.equal(s.dishes.length, 5);
  const merged = s.dishes.find((d) => d.remaining === 3)!;
  assert.deepEqual(merged.refs.map((r) => r.quantity).sort(), [1, 2]);
  assert.deepEqual(item.options, [a, b]);
});

test('configured start times outrank the alphabetical order of shift names', () => {
  const shifts = kitchenShifts(
    [order('A', 1, { delivery: { ...morning, slot: 'Chiều' } }), order('B', 1)],
    [
      { label: 'Sáng', start: '08:00' },
      { label: 'Chiều', start: '13:00' },
    ],
  );
  assert.deepEqual(
    shifts.map((s) => s.slot),
    ['Sáng', 'Chiều'],
  );
});
test('three shifts keep box quantities and exclude cards from kitchen tickets', () => {
  const rows = ['Sáng', 'Trưa', 'Tối'].map((slot, i) =>
    order(String(i), 1, {
      delivery: { date: morning.date, slot },
      ops: { gift: { boxes: i + 1, pack: 'Hộp', card: 'PRIVATE', version: 1 } },
    }),
  );
  const shifts = kitchenShifts(rows);
  assert.equal(shifts.length, 3);
  assert.equal(
    shifts.reduce((a, s) => a + s.orders[0].packing!.boxes, 0),
    6,
  );
  assert.ok(!JSON.stringify(shifts).includes('PRIVATE'));
});
