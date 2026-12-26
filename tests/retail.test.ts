import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customers, report, dayVN, rangeVN } from '../lib/shop/retail.ts';
import type { Sale } from '../lib/shop/retail.ts';

const sale = (at: string, patch: Partial<Sale> = {}): Sale =>
  ({
    id: at,
    number: 'MV-1',
    status: 'completed',
    paymentStatus: 'paid',
    createdAt: at,
    total: 120000,
    shipping: 30000,
    discount: 10000,
    customer: { name: 'Hà', address: '12 Phố Huế', phone: '0900000000' },
    items: [{ id: 'com', name: 'Cốm', quantity: 2, price: 50000 }],
    ops: { cost: 40000, actualFee: 20000, channel: 'counter' },
    ...patch,
  }) as Sale;
const at = '2026-12-01T17:00:00Z';
const rows = [
  sale(at),
  sale('2026-12-01T16:00:00Z'),
  sale(at, { paymentStatus: 'refunded' }),
  sale(at, { status: 'cancelled' }),
  sale(at, { status: 'shipping' }),
  sale(at, { paymentStatus: 'unpaid' }),
];
test('VN day boundaries, month and Monday', () => {
  assert.equal(dayVN(at), '2026-12-02');
  assert.deepEqual(rangeVN('week', '2026-12-06'), ['2026-11-30', '2026-12-06']);
  assert.deepEqual(rangeVN('month', '2026-12-06'), ['2026-12-01', '2026-12-06']);
});
test('new/returning across ranges, cancellations, refunds and actual profit', () => {
  const r = report(rows, [], '2026-12-02', '2026-12-02');
  assert.equal(r.revenue, 120000);
  assert.equal(r.profit, 60000);
  assert.equal(r.gross, 50000);
  assert.equal(r.refundAmount, 120000);
  assert.equal(r.returning, 1);
  assert.equal(r.first, 0);
  assert.equal(r.cancelled, 1);
  assert.equal(r.refunds, 1);
  assert.equal(r.products[0].quantity, 2);
  const old = report([sale(at, { ops: undefined })], [], '2026-12-02', '2026-12-02');
  assert.equal(old.unknown, 1);
  assert.equal(old.profit, null);
});
test('CRM groups by phone and excludes uncollected orders from spend', () => {
  const r = customers(rows, '2027-02-03');
  assert.equal(r.length, 1);
  assert.equal(r[0].count, 2);
  assert.equal(r[0].spent, 240000);
  assert.equal(r[0].favorite, 'Cốm');
  assert.equal(r[0].orders.length, 6);
  assert.ok(r[0].segments.includes('Quay lại') && r[0].segments.includes('Lâu chưa mua'));
});
import { workbook } from '../lib/shop/workbook.ts';
import { strFromU8, unzipSync } from 'fflate';
test('Excel preserves leading zero and treats untrusted text as strings', () => {
  const files = unzipSync(workbook([['=2+2', '0987654321', '<Hà & Tú>', 120000]]));
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /inlineStr.*=2\+2.*0987654321.*&lt;Hà &amp; Tú&gt;.*<v>120000<\/v>/);
  assert.doesNotMatch(sheet, /<f>/);
});

test('cost gaps respect zero fees, paid status, dates and missing historical costs', () => {
  const samples = [
    sale(at, { number: 'A', ops: { cost: 10000, actualFee: 0 } }),
    sale(at, { number: 'B', ops: { cost: 0 } }),
    sale(at, { number: 'C', ops: { actualFee: 1000 } }),
    sale(at, { number: 'D' }),
  ];
  const r = report(samples, [], '2026-12-02', '2026-12-02');
  assert.deepEqual(
    r.gaps.map(({ order, missing }) => [order.number, missing]),
    [
      ['B', ['Phí giao thực tế']],
      ['C', ['Giá vốn']],
    ],
  );
  assert.equal(r.unknown, 2);
  assert.equal(r.revenue, 480000);
  assert.equal(r.gross, null);
  assert.equal(r.profit, null);
  const old = report(
    [
      sale(at, { ops: undefined }),
      sale(at, { ops: undefined, paymentStatus: 'refunded' }),
      sale('2026-12-02T17:00:00Z', { ops: undefined }),
    ],
    [],
    '2026-12-02',
    '2026-12-02',
  );
  assert.deepEqual(
    old.gaps.map((g) => g.missing),
    [['Giá vốn', 'Phí giao thực tế']],
  );
  const paid = report([samples[0], samples[3]], [], '2026-12-02', '2026-12-02');
  assert.equal(paid.gaps.length, 0);
  assert.equal(paid.profit, 170000);
});

test('missing amounts use empty Excel cells while zero remains numeric', () => {
  const files = unzipSync(workbook([[0, '', 1]]));
  assert.match(strFromU8(files['xl/worksheets/sheet1.xml']), /<v>0<\/v><\/c><c\/><c><v>1<\/v>/);
});

import { canContact, retention, reorder } from '../lib/shop/retail.ts';
test('30-day cohort uses completed paid sales and excludes recent first purchases and refunds', () => {
  const orders = Array.from({ length: 11 }, (_, i) => {
    const customer = { ...sale(at).customer, phone: String(i) };
    return [
      sale(i === 10 ? '2026-12-31' : at, { customer }),
      sale('2026-12-20', { customer, paymentStatus: i < 3 ? 'paid' : 'refunded' }),
    ];
  }).flat();
  assert.deepEqual(retention(orders, Date.parse('2027-01-03')), { eligible: 10, repeat: 3, percent: 30 });
});
test('reorder skips discontinued products and removed choices and reports price drift', () => {
  const old = sale(at);
  old.items[0].options = [{ id: 'gone', name: 'Cũ', groupId: 'x', groupName: 'X', priceDelta: 0 }];
  old.items.push({ ...old.items[0], id: 'gone' });
  const draft = reorder(old, [{ id: 'com', active: true, mode: 'fixed', stock: 4, price: 60000 }] as Parameters<
    typeof reorder
  >[1]);
  assert.equal(draft.items.length, 1);
  assert.deepEqual(draft.items[0].optionIds, []);
  assert.equal(draft.warnings.length, 3);
});
test('withdrawn consent removes the contact without changing recognized sales', () => {
  const orders = [sale(at)],
    profile = { note: '', consent: true, updatedAt: at };
  const eligible = () => customers(orders).filter((c) => canContact({ '0900000000': profile }, c.phone));
  assert.equal(eligible().length, 1);
  profile.consent = false;
  assert.equal(eligible().length, 0);
  assert.equal(canContact(undefined, '0900000000'), false);
  assert.equal(customers(orders)[0].spent, 120000);
});
import { codReport, codSheet } from '../lib/shop/retail.ts';
test('COD by delivery day and slot, refunds and failed deliveries are not collectible', () => {
  const orders = ['new', 'completed', 'delivery_failed', 'cancelled', 'completed'].map((status, i) =>
    sale(at, {
      number: 'A' + i,
      payment: 'cod',
      delivery: { date: '2026-12-18', slot: 'Sáng' },
      status,
      paymentStatus: i === 3 ? 'refunded' : status === 'completed' ? 'paid' : 'unpaid',
      ops: i === 4 ? { codCheck: { amount: 120000, at, by: 'qa' } } : {},
    } as Partial<Sale>),
  );
  const r = codReport(orders, '2026-12-18', '2026-12-18', 'Sáng');
  assert.deepEqual(r.totals, [120000, 240000, 120000, 120000, 120000]);
  assert.deepEqual(
    codSheet(r)
      .slice(1, -1)
      .map((row) => row[2]),
    orders.map((o) => o.number),
  );
  assert.deepEqual(codSheet(r).at(-1)?.slice(3, 8), r.totals);
  orders[0].delivery!.date = '2026-12-19';
  assert.equal(codReport(orders, '2026-12-18', '2026-12-18').totals[0], 0);
  assert.equal(codReport(orders, '2026-12-19', '2026-12-19').rows.length, 1);
});
