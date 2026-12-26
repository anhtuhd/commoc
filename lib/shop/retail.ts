import type { Order, Product } from './types';
export type Sale = Omit<Order, 'key' | 'fingerprint'> & { ready?: boolean };
export type Profile = { revision?: string; note: string; consent: boolean; updatedAt: string };
export type Member = { name: string; login: string; role: string; active: boolean; id: string };
export type RetailData = {
  scheduleRevision?: string;
  care?: import('./followup').Care[];
  careOwners?: { id: string; name: string }[];
  careToday?: string;
  mill?: import('./mill').Mill;
  products: (Product & { productRevision?: string })[];
  orders: Sale[];
  team?: Member[];
  costs?: Record<string, number>;
  crm?: Record<string, Profile>;
  readiness?: {
    cod: boolean;
    bank: boolean;
    qr: boolean;
    matched: boolean;
    webhook: boolean;
    live: boolean;
    auto: boolean;
    sepay: boolean;
    zalo?: string;
    notifications: boolean;
  };
  salesMode?: string;
};
export const roles: Record<string, string> = {
  owner: 'Chủ cửa hàng',
  manager: 'Quản lý',
  staff: 'Bán hàng',
  warehouse: 'Kho',
  production: 'Sản xuất',
  accountant: 'Kế toán',
  marketing: 'Marketing',
  editor: 'Biên tập viên',
};
export const channels: Record<string, string> = {
  counter: 'Tại quầy',
  phone: 'Điện thoại',
  zalo: 'Zalo',
  facebook: 'Facebook',
  web: 'Website',
};
export const source = (o: Sale) =>
  o.ops?.channel && o.ops.channel !== 'web'
    ? o.ops.channel === 'pickup'
      ? 'Đặt trước tại quầy'
      : channels[o.ops.channel]
    : o.utm && o.utm !== 'direct'
      ? 'Website · ' + o.utm
      : 'Website';
export function dayVN(iso: string = new Date().toISOString()) {
  return new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 10);
}
const shift = (day: string, n: number) => new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
export function rangeVN(period: string, today = dayVN()): [string, string] {
  const start =
    period === 'month'
      ? today.slice(0, 8) + '01'
      : period === 'week'
        ? shift(today, -((new Date(today).getUTCDay() + 6) % 7))
        : today;
  return [start, today];
}
export const earned = (o: Sale) => o.status === 'completed' && o.paymentStatus === 'paid';
export function customers(orders: Sale[], today = dayVN()) {
  const groups = new Map<string, Sale[]>();
  for (const o of orders) {
    const phone = o.customer.phone;
    if (!groups.has(phone)) groups.set(phone, []);
    groups.get(phone)!.push(o);
  }
  return Array.from(groups, ([phone, history]) => {
    history.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const paid = history.filter(earned);
    const count = paid.length,
      spent = paid.reduce((n, o) => n + o.total, 0);
    const addresses = Array.from(
      new Set(
        history
          .filter((o) => o.customer.region !== 'counter')
          .map((o) => o.customer.address)
          .filter(Boolean),
      ),
    );
    const last = count ? dayVN(paid[0].createdAt) : '';
    const segments = [count > 1 ? 'Quay lại' : count ? 'Mới' : 'Chưa mua'];
    if (count >= 5 || spent >= 2000000) segments.push('VIP');
    if (last && last <= shift(today, -60)) segments.push('Lâu chưa mua');
    const items = new Map<string, number>();
    for (const o of paid) for (const i of o.items) items.set(i.name, (items.get(i.name) || 0) + i.quantity);
    return {
      phone,
      name: history[0].customer.name,
      addresses,
      last,
      spent,
      count,
      segments,
      orders: history,
      favorite: Array.from(items).sort((a, b) => b[1] - a[1])[0]?.[0] || '—',
    };
  });
}
export function margin(o: Sale) {
  const x = o.ops;
  if (!earned(o) || x?.cost == null || x.actualFee == null) return null;
  return o.total - x.cost - x.actualFee;
}
export function report(orders: Sale[], catalog: Pick<Product, 'id' | 'name' | 'active'>[], from: string, to: string) {
  const inRange = orders.filter((o) => {
    const d = dayVN(o.createdAt);
    return d >= from && d <= to;
  });
  const paid = inRange.filter(earned);
  const prior = new Set(orders.filter((o) => earned(o) && dayVN(o.createdAt) < from).map((o) => o.customer.phone));
  const buyers = new Set(paid.map((o) => o.customer.phone));
  let returning = 0,
    revenue = 0,
    gross = 0,
    missingCost = 0,
    profit = 0;
  const gaps: { order: Sale; missing: string[] }[] = [];
  for (const phone of buyers) if (prior.has(phone)) returning++;
  const products = new Map(catalog.filter((p) => p.active).map((p) => [p.id, { name: p.name, quantity: 0, value: 0 }]));
  const days = new Map<string, number>(),
    sources = new Map<string, number>();
  for (const o of paid) {
    const day = dayVN(o.createdAt),
      channel = source(o);
    days.set(day, (days.get(day) || 0) + o.total);
    sources.set(channel, (sources.get(channel) || 0) + o.total);
    revenue += o.total;
    const missing: string[] = [];
    if (o.ops?.cost == null) {
      missingCost++;
      missing.push('Giá vốn');
    } else gross += o.total - o.shipping - o.ops.cost;
    if (o.ops?.actualFee == null) missing.push('Phí giao thực tế');
    const net = margin(o);
    if (net == null) gaps.push({ order: o, missing });
    else profit += net;
    for (const i of o.items) {
      const p = products.get(i.id) || { name: i.name, quantity: 0, value: 0 };
      p.quantity += i.quantity;
      p.value += i.price * i.quantity;
      products.set(i.id, p);
    }
  }
  return {
    inRange,
    count: paid.length,
    revenue,
    gross: missingCost ? null : gross,
    profit: gaps.length ? null : profit,
    gaps,
    unknown: gaps.length,
    first: buyers.size - returning,
    returning,
    cancelled: inRange.filter((o) => o.status === 'cancelled').length,
    refundAmount: inRange.reduce((n, o) => n + (o.paymentStatus === 'refunded' ? o.total : 0), 0),
    refunds: inRange.filter((o) => o.paymentStatus === 'refunded').length,
    products: [...products.values()].sort((a, b) => b.quantity - a.quantity),
    days: [...days].sort(([a], [b]) => a.localeCompare(b)),
    sources: [...sources].sort((a, b) => b[1] - a[1]),
  };
}

// Count each phone once. The full 30-day observation window must have elapsed.
export function retention(orders: Sale[], now = Date.now()) {
  const windowMs = 30 * 86400000;
  let eligible = 0,
    repeat = 0;
  for (const c of customers(orders)) {
    const times = c.orders
      .filter(earned)
      .map((o) => Date.parse(o.createdAt))
      .sort((a, b) => a - b);
    if (!times.length || times[0] + windowMs > now) continue;
    eligible++;
    if (times.length > 1 && times[1] <= times[0] + windowMs) repeat++;
  }
  return { eligible, repeat, percent: eligible ? Math.round((1000 * repeat) / eligible) / 10 : null };
}
export function canContact(profiles: RetailData['crm'], phone: string) {
  return profiles?.[phone]?.consent === true;
}
export function reorder(o: Pick<Sale, 'items'>, products: Product[]) {
  const warnings: string[] = [];
  const items = o.items.flatMap((i) => {
    const p = products.find((x) => x.id === i.id && x.active && x.mode === 'fixed');
    if (!p || !p.stock) {
      warnings.push(i.name + ' đã ngừng bán hoặc hết hàng, không sao chép.');
      return [];
    }
    const choices = (p.optionGroups || []).filter((g) => g.active).flatMap((g) => g.choices.filter((x) => x.active));
    const selected = (i.options || []).flatMap((old) => {
      const x = choices.find((c) => c.id === old.id && c.name === old.name);
      if (!x) warnings.push(i.name + ' · ' + old.name + ' đã thay đổi, hãy chọn lại.');
      return x ? [x] : [];
    });
    const price = p.price + selected.reduce((n, c) => n + c.priceDelta, 0);
    if (price !== i.price)
      warnings.push(
        i.name + ' đổi giá từ ' + i.price.toLocaleString('vi-VN') + ' ₫ sang ' + price.toLocaleString('vi-VN') + ' ₫.',
      );
    if (i.quantity > p.stock) warnings.push(i.name + ' chỉ còn ' + p.stock + '. Hãy sửa số lượng.');
    if (i.unit !== p.unit) warnings.push(i.name + ' đã đổi quy cách thành ' + p.unit);
    return [
      {
        id: i.id,
        quantity: i.quantity,
        optionIds: selected.map((x) => x.id),
        note: p.noteEnabled ? i.note : undefined,
      },
    ];
  });
  return { items, warnings };
}

export function codReport(orders: Sale[], from: string, to: string, slot = '') {
  const rows = orders
    .filter((o) => o.payment === 'cod')
    .map((o) => {
      const date = o.delivery?.date || dayVN(o.createdAt);
      const shift = o.delivery?.slot || 'Chưa xếp ca';
      const refunded = o.paymentStatus === 'refunded';
      const paid = o.paymentStatus === 'paid';
      const failed = o.status === 'delivery_failed';
      const due = !paid && !refunded && !failed && o.status !== 'cancelled';
      const pending = paid && (!o.ops?.codCheck || o.ops.codCheck.amount !== o.total);
      return {
        o,
        date,
        shift,
        due: due ? o.total : 0,
        collected: paid ? o.total : 0,
        refund: refunded ? o.total : 0,
        failed: failed ? o.total : 0,
        pending: pending ? o.total : 0,
      };
    })
    .filter((r) => r.date >= from && r.date <= to && (!slot || slot === r.shift));
  const total = (field: 'due' | 'collected' | 'refund' | 'failed' | 'pending') =>
    rows.reduce((a, r) => a + r[field], 0);
  return { rows, totals: [total('due'), total('collected'), total('refund'), total('failed'), total('pending')] };
}
export function codSheet(report: ReturnType<typeof codReport>) {
  return [
    [
      'Ngày',
      'Ca',
      'Mã đơn',
      'Phải thu',
      'Đã thu',
      'Hoàn tiền',
      'Giao thất bại',
      'Chưa đối soát',
      'Người kiểm',
      'Lúc kiểm',
    ],
    ...report.rows.map((r) => [
      r.date,
      r.shift,
      r.o.number,
      r.due,
      r.collected,
      r.refund,
      r.failed,
      r.pending,
      r.o.ops?.codCheck?.by || '',
      r.o.ops?.codCheck?.at || '',
    ]),
    ['Tổng', '', '', ...report.totals, '', ''],
  ];
}
