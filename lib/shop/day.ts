import { dayVN, codReport, type RetailData } from './retail.ts';
import { kitchenShifts } from './kitchen.ts';
import { expiryBand } from './mill.ts';
import type { Inquiry, ShopState } from './types';

type Quote = { id: string; expires: string; number?: string; approvedBy?: string; preliminary?: boolean };
type Source = RetailData & { shipping?: ShopState['shipping']; inquiries?: (Inquiry & { gifts?: Quote[] })[] };
export type DayItem = {
  tab: 'orders' | 'inquiries' | 'customers' | 'production' | 'mill' | 'reports';
  id: string;
  group: string;
  label: string;
  date?: string;
  slot?: string;
  phone?: string;
  version?: string;
};
export const homeByRole: Record<string, string> = {
  owner: 'overview',
  manager: 'overview',
  staff: 'orders',
  production: 'production',
  warehouse: 'inventory',
  accountant: 'reports',
};
export function buildDay(data: Source, role: string, today = dayVN()) {
  const manage = role === 'owner' || role === 'manager';
  const rows = new Map<string, DayItem>();
  function add(item: DayItem) {
    rows.set(JSON.stringify([item.group, item.id]), item);
  }
  if (manage || role === 'staff') {
    for (const o of data.orders) {
      if (o.ops?.channel === 'pickup' && o.status === 'preparing')
        add({ tab: 'orders', id: o.number, group: 'Chờ khách đến lấy', label: o.number + ' · ' + o.delivery?.date });
      if (o.status === 'delivery_failed' || o.status === 'new')
        add({ tab: 'orders', id: o.number, label: o.number, group: o.status === 'new' ? 'Đơn mới' : 'Giao thất bại' });
    }
    for (const i of data.inquiries || []) {
      const g = i.gifts?.[0];
      if (!g || g.number || g.expires < today) continue;
      const approval = manage && !g.preliminary && !g.approvedBy;
      const row = { id: i.id, version: g.id, label: i.name + ' · ' + (g.preliminary ? 'Sơ bộ' : g.expires) };
      if (g.expires === today) add({ ...row, tab: 'inquiries', group: 'Báo giá hết hạn hôm nay' });
      if (approval) add({ ...row, tab: 'inquiries', group: 'Chờ duyệt báo giá' });
    }
    for (const t of data.care || [])
      if (!t.closedAt && t.due <= today && data.crm?.[t.phone]?.consent)
        add({
          tab: 'customers',
          id: t.id,
          phone: t.phone,
          version: t.version,
          group: t.due < today ? 'Hẹn quá hạn' : 'Hẹn hôm nay',
          label: t.due + ' · ' + t.title,
        });
  }
  if (manage || role === 'production') {
    for (const s of kitchenShifts(data.orders, data.shipping?.slots)) {
      const count = s.orders.filter((o) => o.stage !== 'ready').length;
      const dishes = s.dishes.filter((d) => d.remaining > 0).length;
      if (count && s.date <= today)
        add({
          tab: 'production',
          id: s.key,
          date: s.date,
          slot: s.slot,
          group: 'Bếp chưa xong',
          label: (s.date ? s.date + ' · ' + s.slot : 'Chưa xếp ca') + ' · ' + count + ' đơn · ' + dishes + ' món',
        });
    }
  }
  if (manage || role === 'warehouse') {
    for (const l of data.mill?.lots || []) {
      const band = expiryBand(l.expiry, today);
      if (l.remaining > 0 && band !== 'Còn hạn dài hơn')
        add({
          tab: 'mill',
          id: l.code,
          group: l.material
            ? 'Nguyên liệu'
            : !l.live
              ? 'Lô thử'
              : data.mill?.active[l.product!]
                ? 'Lô chính thức'
                : 'Lô đầu kỳ',
          label: l.code + ' · ' + band,
        });
    }
  }
  if (manage || role === 'accountant') {
    for (const r of codReport(data.orders, '0001-01-01', today).rows)
      if (r.pending > 0)
        add({
          tab: 'reports',
          id: r.o.number,
          date: r.date,
          group: 'COD chờ đối soát',
          label: r.date + ' · ' + r.o.number,
        });
  }
  return [...rows.values()].sort((a, b) => Number(b.group === 'Giao thất bại') - Number(a.group === 'Giao thất bại'));
}
