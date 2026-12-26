import { earned, type Sale } from './retail.ts';
export type Care = {
  id: string;
  version: string;
  phone: string;
  title: string;
  owner: string;
  ownerName: string;
  due: string;
  closedAt?: string;
  closedBy?: string;
  result?: 'reached' | 'missed' | 'cancelled';
  note?: string;
};
export type Blocker = { id: string; reason: keyof typeof reasons; at: string; by: string };
export const reasons = {
  multi: 'Giao nhiều điểm',
  limit: 'Vượt giới hạn 99 đơn vị',
  price: 'Giá chưa phù hợp',
  schedule: 'Không có ca phù hợp',
  waiting: 'Chờ khách phản hồi',
  other: 'Lý do khác',
};
const windowMs = 30 * 86400000;
export function followupRate(orders: Sale[], tasks: Care[], now = Date.now()) {
  const first = new Map<string, number>();
  for (const t of tasks) {
    if (t.result !== 'reached' || !t.closedAt) continue;
    const at = Date.parse(t.closedAt);
    if (Number.isFinite(at) && at < (first.get(t.phone) ?? Infinity)) first.set(t.phone, at);
  }
  const before = new Set<string>(),
    after = new Set<string>();
  for (const o of orders) {
    const phone = o.customer.phone,
      start = first.get(phone);
    if (start == null || start + windowMs > now || !earned(o)) continue;
    const at = Date.parse(o.createdAt);
    if (at < start) before.add(phone);
    if (at > start && at <= start + windowMs) after.add(phone);
  }
  const eligible = before.size,
    repeat = [...before].filter((p) => after.has(p)).length;
  return { eligible, repeat, percent: eligible ? Math.round((1000 * repeat) / eligible) / 10 : null };
}
export function blockers(rows: { id: string; blocker?: Blocker; gifts?: { number?: string }[] }[], now = Date.now()) {
  const unique = new Map<string, Blocker>();
  for (const i of rows) {
    const b = i.blocker;
    if (!b || !i.gifts?.length || i.gifts[0].number) continue;
    const at = Date.parse(b.at);
    if (at > now - windowMs && at <= now) unique.set(i.id, b);
  }
  return (Object.keys(reasons) as (keyof typeof reasons)[]).map((key) => ({
    key,
    count: [...unique.values()].filter((b) => b.reason === key).length,
  }));
}
export type Slot = { date: string; slot: string; remaining: number; boxesLeft?: number };
export type Stop = { point: string; boxes: number; fee: number; slot: string };
export function splitQuote(total: number, stops: Stop[], slots: Slot[]) {
  const errors: string[] = [];
  const used = new Map<string, { orders: number; boxes: number }>();
  let boxes = 0,
    fee = 0;
  if (stops.length < 2) errors.push('Cần ít nhất hai điểm.');
  for (const [i, s] of stops.entries()) {
    const name = 'Điểm ' + (i + 1);
    if (!s.point.trim()) errors.push(name + ' thiếu tên.');
    if (!Number.isInteger(s.boxes) || s.boxes < 1) errors.push(name + ' cần số hộp nguyên dương.');
    else boxes += s.boxes;
    if (!Number.isInteger(s.fee) || s.fee < 0 || s.fee > 10000000)
      errors.push(name + ' cần phí giao từ 0 đến 10 triệu đồng.');
    else fee += s.fee;
    const row = slots.find((x) => x.date + ' ' + x.slot === s.slot);
    if (!row) {
      errors.push(name + ' cần chọn ca còn hiệu lực.');
      continue;
    }
    const n = used.get(s.slot) || { orders: 0, boxes: 0 };
    n.orders++;
    n.boxes += s.boxes;
    used.set(s.slot, n);
    if (n.orders > row.remaining) errors.push(name + ' vượt số lượt giao của ca.');
    if (row.boxesLeft != null && n.boxes > row.boxesLeft) errors.push(name + ' vượt sức đóng gói của ca.');
  }
  if (boxes !== total) errors.push('Cần phân đúng ' + total + ' hộp.');
  return { boxes, fee, errors };
}
