import { dayVN, earned, margin, report, source, codReport, type Sale } from './retail.ts';

export type Period = 1 | 7 | 30;
const offset = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
export function change(now: number | null, before: number | null) {
  if (now === null || before === null || before <= 0) return null;
  return Math.round((1000 * (now - before)) / before) / 10;
}
export function insights(orders: Sale[], period: Period, today = dayVN()) {
  const start = offset(today, 1 - period);
  const previousStart = offset(start, -period),
    previousEnd = offset(start, -1);
  const current = report(orders, [], start, today),
    previous = report(orders, [], previousStart, previousEnd);
  const paid = current.inRange.filter(earned);
  const groups = new Map<string, Sale[]>();
  for (const order of paid) {
    const date = dayVN(order.createdAt);
    const group = groups.get(date) ?? [];
    group.push(order);
    groups.set(date, group);
  }
  const calendar = Array.from({ length: period }, (_, i) => offset(start, i));
  const days = calendar.map((day) => {
    const sales = groups.get(day) ?? [];
    const revenue = sales.reduce((n, o) => n + o.total, 0);
    const profit = sales.reduce<number | null>((n, o) => {
      const m = margin(o);
      return n === null || m === null ? null : n + m;
    }, 0);
    return { day, revenue, profit, sales };
  });
  const channels = current.sources.map(([name, revenue]) => ({ name, revenue }));
  const losses = paid.filter((o) => (margin(o) ?? 0) < 0);
  const pending = codReport(orders, '0001-01-01', today).rows.filter((r) => r.pending > 0);
  const alerts = [
    { label: 'Đơn lỗ sau giá vốn và phí giao', orders: losses },
    { label: 'Thiếu giá vốn hoặc phí giao', orders: current.gaps.map((g) => g.order) },
    {
      label: 'Đã hoàn tiền cho đơn tạo trong kỳ',
      orders: current.inRange.filter((o) => o.paymentStatus === 'refunded'),
    },
    {
      label: 'Giao thất bại với đơn tạo trong kỳ',
      orders: current.inRange.filter((o) => o.status === 'delivery_failed'),
    },
    { label: 'COD còn treo đến hôm nay', orders: pending.map((p) => p.o) },
  ].filter((a) => a.orders.length);
  // Never compare a partial day with a full day for anomaly detection.
  const lastWeek = { count: 0, revenue: 0 },
    baseWeek = { count: 0, revenue: 0 };
  const since = offset(today, -14),
    cut = offset(today, -7);
  for (const o of orders) {
    if (!earned(o)) continue;
    const date = dayVN(o.createdAt);
    if (date < since || date >= today) continue;
    const bucket = date < cut ? baseWeek : lastWeek;
    bucket.count++;
    bucket.revenue += o.total;
  }
  const drop = baseWeek.count >= 5 && baseWeek.revenue > 0 && lastWeek.revenue * 10 <= baseWeek.revenue * 7;
  return {
    start,
    today,
    previousStart,
    previousEnd,
    current,
    previous,
    paid,
    days,
    channels,
    alerts,
    pending: pending.reduce((n, r) => n + r.pending, 0),
    decline: drop
      ? {
          percent: change(lastWeek.revenue, baseWeek.revenue),
          from: offset(today, -7),
          to: offset(today, -1),
          before: baseWeek.revenue,
          now: lastWeek.revenue,
        }
      : null,
  };
}
export function byChannel(rows: Sale[], channel: string) {
  return rows.filter((o) => source(o) === channel);
}
