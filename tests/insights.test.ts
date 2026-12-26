import { test } from 'node:test';
import assert from 'node:assert/strict';
import { change, insights, byChannel } from '../lib/shop/insights.ts';
import { report, type Sale } from '../lib/shop/retail.ts';
import { filterClosing, type Row } from '../lib/shop/closing.ts';
function sale(id: string, createdAt: string, patch: Partial<Sale> = {}): Sale {
  return {
    id,
    number: id,
    createdAt,
    items: [],
    customer: { phone: '0911111111' },
    status: 'completed',
    paymentStatus: 'paid',
    payment: 'cash',
    shipping: 0,
    total: 100,
    ops: { channel: 'counter', actualFee: 0, cost: 60 },
    ...patch,
  } as Sale;
}
const at = '2025-12-31T17:00:00Z',
  today = '2026-01-01';
test('VN midnight, leap day and calendar boundaries share report totals', () => {
  const orders = [
    sale('a', at),
    sale('b', '2025-12-31T16:59:59Z'),
    sale('c', at, { paymentStatus: 'refunded' }),
    sale('d', at, { status: 'cancelled' }),
    sale('e', at, { status: 'preparing' }),
  ];
  const d = insights(orders, 1, today);
  assert.equal(d.previousStart, '2025-12-31');
  assert.equal(d.current.count, 1);
  assert.equal(d.current.revenue, 100);
  assert.equal(d.current.profit, 40);
  assert.equal(d.current.refundAmount, 100);
  assert.equal(d.previous.revenue, 100);
  for (const n of [1, 7, 30] as const) {
    const v = insights(orders, n, today);
    const base = report(orders, [], v.start, today);
    assert.equal(v.days.length, n);
    assert.equal(
      v.days.reduce((sum, x) => sum + x.revenue, 0),
      base.revenue,
    );
    assert.equal(
      v.channels.reduce((sum, x) => sum + x.revenue, 0),
      base.revenue,
    );
    assert.equal(
      v.days.reduce((sum, x) => sum + (x.profit || 0), 0),
      base.profit,
    );
  }
  assert.equal(insights([], 7, '2024-03-01').days[5].day, '2024-02-29');
});
test('loss, missing costs, zero fees, pickup, reports by channel, overdue COD and refunds', () => {
  const orders = [
    sale('missing', at, { ops: { cost: 0 } }),
    sale('lost', at, { ops: { channel: 'pickup', cost: 112, actualFee: 0 } }),
    sale('old', '2025-10-01T00:00:00Z', { payment: 'cod' }),
    sale('ref', at, { payment: 'cod', paymentStatus: 'refunded' }),
  ];
  const v = insights(orders, 7, today);
  assert.equal(v.current.profit, null);
  assert.equal(v.current.unknown, 1);
  assert.equal(v.days[6].profit, null);
  assert.equal(v.pending, 100);
  assert.equal(byChannel(v.paid, 'Đặt trước tại quầy')[0].id, 'lost');
  assert.deepEqual(
    v.alerts.map((a) => a.orders[0].id),
    ['lost', 'missing', 'ref', 'old'],
  );
  assert.equal(change(null, 25), null);
  assert.equal(change(3, 0), null);
  assert.equal(change(30, -2), null);
  assert.equal(change(0, 100), -100);
  assert.equal(change(15, 10), 50);
});
test('decline excludes partial day, uses at least five reference orders, includes boundary', () => {
  const base = Array.from({ length: 5 }, (_, i) => sale('p' + i, '2025-12-18T03:00:00Z'));
  const large = sale('partial', at, { total: 10000 });
  const day = sale('d', '2025-12-31T16:59:00Z', { total: 350 });
  assert.equal(insights([...base, large, day], 1, today).decline?.percent, -30);
  assert.equal(insights([...base, { ...day, total: 351 }], 7, today).decline, null);
  assert.equal(insights(base.slice(1), 30, today).decline, null);
  assert.equal(insights([], 7, today).decline, null);
});
test('closing search combines shift, issue, owner and literal evidence', () => {
  const rows = [
    { code: 'LOT-A', shift: 'A', issue: 'Lệch kiểm kho', follow: { owner: 'm', name: 'Quản lý', evidence: '=proof' } },
    { code: 'lot-b', shift: 'B', issue: 'COD chưa khớp' },
    { code: 'lot-c', shift: 'B' },
  ] as Row[];
  assert.deepEqual(filterClosing(rows, 'A', 'm', ' =PROOF ', 'open'), [rows[0]]);
  assert.deepEqual(filterClosing(rows, 'B', '', 'lot', 'open'), [rows[1]]);
  assert.deepEqual(filterClosing(rows, '', 'unassigned', 'LoT', 'COD chưa khớp'), [rows[1]]);
  assert.deepEqual(filterClosing(rows, 'B', '', '', 'Lệch kiểm kho'), []);
});
