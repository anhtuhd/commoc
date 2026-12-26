import type { Sale } from './retail';
import { kitchenShifts } from './kitchen.ts';
export type Lot = {
  baseline?: number;
  moves?: { kind: 'received' | 'issued' | 'returned' | 'adjust'; delta: number; at: string }[];
  counts?: { shift?: string; amount: number; balance: number; index: number; by: string; at: string }[];
  code: string;
  material?: string;
  product?: string;
  recipe?: string;
  live?: boolean;
  remaining: number;
  qty: number;
  waste?: number;
  cost?: number;
  expiry: string;
  revision: string;
  used?: { code: string; qty: number }[];
};
export type Mill = {
  today: string;
  active: Record<string, boolean>;
  materials: { code: string; name: string; unit: string }[];
  recipes: { code: string; product: string; variant: string; yield: number; inputs: Record<string, number> }[];
  lots: Lot[];
  log: {
    code: string;
    kind: string;
    at: string;
    by: string;
    reason: string;
    old?: number;
    qty?: number;
    recipe?: string;
    lot?: string;
  }[];
};
export function shortage(m: Mill, id: string, need: number) {
  const available = m.lots.filter((l) => l.material === id && l.expiry >= m.today).reduce((a, l) => a + l.remaining, 0);
  return { available, missing: Math.max(0, need - available) };
}
export function demand(m: Mill, orders: Sale[], product: string, slots?: { label: string; start: string }[]) {
  const free = m.lots
    .filter((l) => l.product === product && !l.live && l.expiry >= m.today)
    .map((l) => ({ ...l }))
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  const byId = new Map(orders.map((o) => [o.id, o]));
  return kitchenShifts(orders, slots)
    .map((s) => {
      let need = 0,
        covered = 0;
      for (const t of s.orders) {
        if (t.stage === 'ready') continue;
        const o = byId.get(t.id)!;
        const count = o.items.filter((i) => i.id === product).reduce((n, i) => n + i.quantity, 0);
        need += count;
        if (m.active[product])
          for (const ref of o.ops?.lots || []) {
            if (
              m.lots.some(
                (l) => l.code === ref.code && l.product === product && l.expiry >= m.today && l.expiry >= s.date,
              )
            )
              covered += ref.qty;
          }
      }
      for (const l of free) {
        if (l.expiry < s.date) continue;
        const take = Math.min(l.remaining, Math.max(0, need - covered));
        covered += take;
        l.remaining -= take;
      }
      return {
        key: s.key,
        label: s.date ? s.date + ' · ' + s.slot : 'Chưa xếp ca',
        need,
        covered,
        missing: Math.max(0, need - covered),
      };
    })
    .filter((s) => s.need);
}

export function expiryBand(expiry: string, today: string) {
  const delta = Date.parse(expiry) - Date.parse(today);
  return delta < 0
    ? 'Quá hạn'
    : delta === 0
      ? 'Hết hạn hôm nay'
      : delta === 86400000
        ? 'Hết hạn ngày mai'
        : 'Còn hạn dài hơn';
}
export function lotSummary(l: Lot, index = l.counts?.length || 0) {
  const last = index ? l.counts?.[index - 1] : undefined;
  const end = l.counts?.[index];
  const opening = last?.balance ?? l.baseline ?? (l.moves?.length ? 0 : l.remaining);
  const moves = (l.moves || []).slice(last?.index || 0, end?.index);
  const sums = { received: 0, issued: 0, returned: 0, adjust: 0 };
  for (const m of moves) sums[m.kind] += m.delta;
  const closing = opening + sums.received + sums.issued + sums.returned + sums.adjust;
  return { opening, ...sums, issued: Math.abs(sums.issued), closing, difference: (end?.balance ?? l.remaining) - closing };
}
