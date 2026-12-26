import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const base = process.env.QA_URL;
if (base !== 'http://127.0.0.1:3401') throw Error('Disposable QA only');
async function login(username, password) {
  const r = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { origin: base },
    body: new URLSearchParams({ username, password }),
    redirect: 'manual',
  });
  const cookie = r.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie?.startsWith('__Host-commo_session='));
  return async (path, data, status = 200) => {
    const response = await fetch(base + '/api/store/' + path, {
      method: data ? 'POST' : 'GET',
      headers: { cookie, origin: base, 'content-type': 'application/json' },
      body: data ? JSON.stringify(data) : undefined,
    });
    assert.equal(response.status, status, path);
    return status === 403 ? null : response.json();
  };
}
const owner = await login(process.env.ADMIN_USER, readFileSync('work/go/qa-password', 'utf8'));
const baseConfig = await owner('admin');
const { brand } = baseConfig;
assert.equal(baseConfig.readiness.cod, true);
assert.equal(baseConfig.readiness.bank, true);
assert.equal(baseConfig.readiness.qr, true);
assert.equal(baseConfig.readiness.webhook, true);
await owner('sales-mode', { mode: 'paused' });
await owner('brand', { ...brand, bankName: '', bankHolder: '', bankAccount: '', bankBin: '' });
await owner('brand-publish', {});
const codOnly = await owner('admin');
assert.equal(codOnly.readiness.bank, false);
assert.equal(codOnly.readiness.cod, true);
assert.equal(codOnly.readiness.sepay, false);
assert.equal(codOnly.readiness.notifications, false);
assert.equal(codOnly.salesMode, 'paused');
await owner('brand-restore', {});
const restored = await owner('admin');
assert.equal(restored.readiness.bank, true);
assert.equal(restored.salesMode, 'paused');
await owner('sales-mode', { mode: 'trial' });
console.log('PASS COD and bank configuration remain separate from the storefront switch');
const accounts = {};
const password = randomUUID();
for (const role of ['staff', 'accountant', 'manager', 'production', 'marketing', 'warehouse']) {
  const name = 'qa-' + role;
  await owner('team', { name, role, login: name, password, active: true });
  const call = (accounts[role] = await login(name, password));
  assert.equal((await call('session')).role, role);
  await call('sales-mode', { mode: 'open' }, 400);
  await call('team', { name: 'test' }, 400);
  await call('backup', undefined, 403);
  assert.equal((await call('admin')).team.length, 0);
}
const { staff, manager, production, accountant, warehouse, marketing } = accounts;
for (const role of [staff, manager, production, accountant, warehouse, marketing]) {
  await role('notifications', undefined, 403);
  await role('digest-preview', {}, 400);
  await role('digest-config', { action: 'save' }, 400);
}
const dg = (await owner('notifications')).digest;
assert.equal(dg.config.daily, false);
assert.equal(dg.config.alerts, false);
assert.match((await owner('digest-preview', {})).preview, /CỐM MỘC VỊ/);
assert.deepEqual((await owner('notifications')).digest.history, []);
const schedule = { ...dg.config, action: 'save', daily: true, phone: '0900000000' };
await owner('digest-config', schedule, 400);
const savedDigest = await owner('digest-config', { ...schedule, confirmed: true });
assert.equal(savedDigest.config.daily, true);
await owner('digest-config', { ...schedule, confirmed: true }, 400);
await owner('digest-config', { ...dg.config, action: 'save', revision: savedDigest.config.revision });
console.log('PASS digest owner, opt-in, preview and revision');

const snapshot = await owner('admin');
const preview = {
  ...snapshot.shipping,
  scheduleEnabled: true,
  leadHours: 2,
  maxDays: 3,
  slots: [{ label: 'QA', start: '10:00', capacity: 1 }],
};
for (const call of [staff, warehouse, production, accountant, marketing]) await call('shipping-preview', preview, 400);
preview.slots[0].boxLimit = 20;
await owner('shipping-preview', { ...preview, slots: [{ ...preview.slots[0], boxLimit: 0 }] }, 400);
const days = await manager('shipping-preview', preview);
assert.equal(days.length, 7);
assert.equal(days[0].boxesLeft, 20);
assert.equal(days[3].status, 'Chưa mở');
await owner('shipping-preview', { ...preview, slots: [] }, 400);
for (const call of [staff, warehouse, production, accountant, marketing]) await call('shipping-impact', preview, 400);
for (const call of [warehouse, production]) {
  const view = await call('admin');
  assert.equal(view.shipping.fee, undefined);
  assert.equal(view.scheduleRevision, undefined);
  assert.ok(view.products.every((p) => p.price === undefined));
}
assert.deepEqual((await manager('shipping-impact', preview)).conflicts, []);
const afterPreview = await owner('admin');
for (const key of ['orders', 'shipping', 'audit']) assert.deepEqual(afterPreview[key], snapshot[key]);
const stale = { ...snapshot.shipping, scheduleRevision: snapshot.scheduleRevision };
await manager('shipping', stale);
assert.notEqual((await owner('admin')).scheduleRevision, snapshot.scheduleRevision);
await owner('shipping', stale, 400);
const restoreSnapshot = await owner('backup');
assert.match(
  (await owner('restore', { ...restoreSnapshot, scheduleRevision: snapshot.scheduleRevision }, 400)).error,
  /Lịch đã đổi/,
);
await owner('restore', { ...restoreSnapshot, scheduleRevision: (await owner('admin')).scheduleRevision });
console.log('PASS manager preview permissions, validation and no side effects');
assert.ok(!JSON.stringify(await owner('backup')).includes('credential'));
assert.equal((await marketing('admin')).orders.length, 0);
const product = async () => (await owner('admin')).products.find((p) => p.id === 'com-tuoi');
const p = await product();
await owner('cost', { ...p, amount: 43210 });
{
  const start = await owner('admin');
  const date = days[1].date;
  const point = { enabled: true, start: '10:00', end: '13:00', capacity: 1, address: '12 QA Hà Nội' };
  const draft = {
    ...preview,
    pickup: point,
    scheduleRevision: start.scheduleRevision,
    exceptions: [
      { date, slot: 'QA', closed: false, capacity: 4, boxLimit: 11 },
      { date: days[2].date, closed: true },
    ],
  };
  await manager('shipping-preview', { ...draft, exceptions: [{ date: '2027-02-29', closed: true }] }, 400);
  await manager('shipping-preview', { ...draft, exceptions: [draft.exceptions[0], draft.exceptions[0]] }, 400);
  await manager('shipping', draft);
  const open = await owner('delivery-options');
  assert.deepEqual(open, await staff('simulation-slots'));
  assert.equal(open.find((o) => o.date === date).remaining, 4);
  assert.equal(open.find((o) => o.date === date).boxesLeft, 11);
  const opts = await owner('pickup-options');
  assert.ok(![...opts, ...open].some((o) => o.date === days[2].date));
  const items = [{ id: p.id, quantity: 1 }];
  const customer = { name: 'QA Pick', phone: '0901234567', region: 'pickup' };
  const price = await owner('quote', { items, region: 'pickup' });
  assert.equal(price.shipping, 0);
  const delivery = opts.find((o) => o.date === date);
  const body = { items, customer, key: randomUUID(), delivery, payment: 'cash', quoteRevision: price.quoteRevision };
  await owner('orders', { ...body, delivery: open[0] }, 400);
  const placed = await owner('orders', body, 201);
  assert.equal(placed.paymentStatus, 'unpaid');
  assert.equal(placed.pickupAddress, point.address);
  assert.deepEqual(open, await owner('delivery-options'));
  assert.ok(!(await owner('pickup-options')).some((o) => o.date === date));
  const view = await owner('admin');
  const booked = view.orders.find((o) => o.number === placed.number);
  assert.equal(booked.ops.channel, 'pickup');
  await owner('shipping', { ...start.shipping, scheduleRevision: view.scheduleRevision }, 400);
  await staff('order', { id: booked.id, status: 'cancelled', paymentStatus: 'unpaid' });
  assert.equal((await product()).stock, p.stock);
  await owner('shipping', { ...start.shipping, scheduleRevision: view.scheduleRevision });
  console.log('PASS dated capacity, holiday, pickup reservation and cancellation');
}
await owner('sales-mode', { mode: 'paused' });
const order = {
  key: randomUUID(),
  customer: { name: 'Khách POS', phone: '0987000021', address: '12 Hà Nội' },
  channel: 'counter',
  manualDiscount: 3500,
  fee: 0,
  payment: 'cash',
  items: [{ id: p.id, quantity: 1 }],
};
await owner('quote', { items: order.items, region: 'hanoi' }, 400);
await marketing('pos-quote', order, 400);
const q = await staff('pos-quote', order);
assert.equal(q.total, p.price - 3500);
order.quoteRevision = q.quoteRevision;
const [a, b] = await Promise.all([staff('pos-order', order), staff('pos-order', order)]);
assert.equal(a.id, b.id);
assert.equal((await product()).stock, p.stock - 1);
assert.equal(a.paymentStatus, 'paid');
await warehouse('stock', { ...p, amount: p.stock }, 400);
assert.ok(!JSON.stringify(await staff('admin')).includes('43210'));
await staff('crm', { phone: order.customer.phone, consent: true, note: 'QA private' });
assert.equal((await manager('admin')).crm[order.customer.phone].note, 'QA private');
assert.ok(!JSON.stringify(await owner('public')).includes('QA private'));
const profile = await staff('admin');
const phone = order.customer.phone;
const taskInput = {
  phone,
  action: 'save',
  revision: profile.crm[phone].revision,
  owner: profile.careOwners.find((m) => m.name === 'qa-staff').id,
  title: 'QA manual follow up',
  due: '2099-01-01',
};
for (const call of [warehouse, production, accountant, marketing]) {
  await call('care', taskInput, 400);
  await call('simulation-slots', undefined, 403);
  await call('quote-reason', {}, 400);
  assert.ok(!(await call('admin')).care);
}
await staff('care', taskInput);
await staff('care', taskInput, 400);
const openTask = (await manager('admin')).care[0];
const finish = { ...taskInput, action: 'finish', result: 'reached', id: openTask.id, version: openTask.version };
await manager('crm', { phone, consent: false, note: 'QA private', revision: taskInput.revision });
await staff('care', finish, 400);
await staff('crm', { phone, consent: true, note: 'stale', revision: taskInput.revision }, 400);
const withdrawn = await staff('admin');
assert.equal(withdrawn.care.length, 0);
assert.deepEqual(withdrawn.orders, profile.orders);
await staff('simulation-slots');
const afterSim = await owner('admin');
assert.deepEqual(withdrawn.orders, (await staff('admin')).orders);
assert.deepEqual(afterSim.shipping, profile.shipping);
assert.ok(!JSON.stringify(await owner('public')).includes(taskInput.title));
console.log('PASS manual tasks, consent withdrawal across sessions, read-only simulation');

assert.ok(!JSON.stringify(await owner('public')).includes('43210'));
await owner('sales-mode', { mode: 'open' });
assert.equal((await owner('public')).salesMode, 'open');
await owner('sales-mode', { mode: 'trial' });
Object.assign(order, { channel: 'facebook', fee: 40000, payment: 'cod', key: randomUUID() });
order.quoteRevision = (await staff('pos-quote', order)).quoteRevision;
const o = await staff('pos-order', order);
const patch = { id: o.id, status: 'confirmed', paymentStatus: 'unpaid' };
await staff('order', patch);
const kitchen = await production('admin');
assert.ok(!JSON.stringify(kitchen).includes(order.customer.phone));
assert.ok(kitchen.orders.some((i) => i.id === o.id));
assert.doesNotMatch(
  JSON.stringify(kitchen),
  /"(price|priceDelta|phone|email|fee|cost|payment|paymentStatus|actualFee|bankAccount|customer|address|readiness|total|subtotal|discount|shippingText)":/,
);
await staff('prepare', patch, 400);
await production('stock', { ...(await product()), amount: 10 }, 400);
const beforeReady = await product();

await production('prepare', patch);
await production('prepare', { ...patch, status: 'preparing' });
await production('pack', { id: o.id }, 400);
await Promise.all([staff('pack', { id: o.id }), staff('pack', { id: o.id })]);
assert.equal((await owner('admin')).orders.find((x) => x.id === o.id).ops.packed.by, 'qa-staff');
const ready = await production('admin');
assert.equal(ready.orders.find((x) => x.id === o.id).ready, true);
assert.equal((await product()).stock, beforeReady.stock);
assert.equal((await owner('admin')).orders.find((x) => x.id === o.id).paymentStatus, 'unpaid');
await staff('order', { ...patch, status: 'shipping', tracking: 'QA123' });
await staff('order', { ...patch, status: 'delivery_failed', failureReason: 'QA reason' });
const track = await owner('track-order', { number: o.number, phone: order.customer.phone });
assert.equal(track.tracking, 'QA123');
assert.ok(!JSON.stringify(track).includes('QA reason'));
await staff('order', { ...patch, status: 'shipping' });
await staff('order', { ...patch, status: 'completed', paymentStatus: 'paid' }, 400);
await staff('order', { ...patch, status: 'completed' });
await accountant('order', { ...patch, status: 'completed', paymentStatus: 'paid', actualFee: 35000 });
const done = (await owner('admin')).orders.find((x) => x.id === o.id);
assert.equal(done.ops.actualFee, 35000);
assert.equal(done.ops.cost, 43210);
assert.equal(done.ops.ready, true);
await staff('cod-check', { id: o.id, amount: done.total }, 400);
await accountant('cod-check', { id: o.id, amount: done.total + 1 }, 400);
{
  const before = await owner('admin');
  const day = before.careToday;
  for (const call of [staff, production, warehouse, marketing]) {
    await call('closing-preview', { day }, 400);
    await call('closing', { day, action: 'close' }, 400);
  }
  await owner('closing-preview', { day: '2099-02-30' }, 400);
  const draft = await manager('closing-preview', { day });
  const row = draft.rows.find((r) => r.code === o.number);
  assert.equal(row.pending, done.total);
  assert.equal(draft.rows.filter((r) => r.code === o.number).length, 1);
  const ownerId = draft.owners.find((x) => x.name === 'qa-accountant').id;
  const issue = { day, key: row.key, owner: ownerId, reason: '=QA+1', revision: draft.revision, action: 'follow' };
  await manager('closing', { ...issue, done: true }, 400);
  await manager('closing', { ...issue, owner: 'bad' }, 400);
  const save = await manager('closing', issue);
  await accountant('closing', issue, 400);
  const result = await accountant('closing', { ...issue, revision: save.revision, done: true, evidence: '+QA<1>' });
  assert.equal(result.rows.find((r) => r.key === row.key).pending, done.total);
  assert.equal(result.events.length, 2);
  const closing = {
    day,
    shift: row.shift,
    revision: result.revision,
    action: 'close',
    owner: ownerId,
    reason: 'QA',
    cash: 0,
    bank: 0,
    cod: done.total - 1,
  };
  const saved = await owner('closing', closing);
  await manager('closing', closing, 400);
  assert.equal(saved.history[0].rows.find((r) => r.key === row.key).pending, done.total);
  const after = await owner('admin');
  for (const key of ['orders', 'products', 'mill', 'shipping']) assert.deepEqual(after[key], before[key]);
  await accountant('cod-check', { id: o.id, amount: done.total });
  await owner('closing', { ...closing, revision: saved.revision }, 400);
  const latest = await accountant('closing-preview', { day });
  assert.equal(latest.rows.find((r) => r.code === o.number).pending, undefined);
  assert.deepEqual(latest.history, saved.history);
  console.log('PASS closing permissions, evidence, stale versions, COD history and source immutability');
}
const checked = (await owner('admin')).orders.find((x) => x.id === o.id);
assert.equal(checked.ops.codCheck.amount, done.total);
assert.equal(checked.paymentStatus, done.paymentStatus);
console.log('PASS box limit, packing replay and COD reconciliation');
const member = (await owner('admin')).team.find((x) => x.role === 'staff');
await owner('team', { ...member, active: false });
await staff('admin', undefined, 403);
assert.equal((await staff('session')).role, null);
assert.ok((await owner('admin')).audit.some((row) => row.actor === 'qa-staff' && row.action.includes(o.number)));
console.log(
  'PASS six roles, session revocation, mode switch, POS contention, CRM, cost privacy, production, failed delivery, retry, reconciliation, audit',
);
