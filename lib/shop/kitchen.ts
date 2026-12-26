import type { Order } from './types';

type Item = Order['items'][number];
type Option = NonNullable<Item['options']>[number];
type KitchenItem = Pick<Item, 'id' | 'name' | 'unit' | 'quantity' | 'note'> & {
  options?: Pick<Option, 'groupId' | 'groupName' | 'id' | 'name'>[];
};
// The kitchen API has already filtered unpaid transfers and omits all payment fields.
export type KitchenOrder = Pick<Order, 'id' | 'number' | 'status' | 'delivery'> &
  Partial<Pick<Order, 'payment' | 'paymentStatus' | 'ops'>> & {
    packing?: { boxes: number; pack: string };
    ready?: boolean;
    items: KitchenItem[];
  };
type Stage = 'waiting' | 'working' | 'ready';
type Ref = { id: string; number: string; quantity: number; stage: Stage };
type Line = { key: string; name: string; unit: string; note: string; choices: string[] };
type Dish = Line & Record<Stage, number> & { remaining: number; refs: Ref[] };
type Ticket = Pick<KitchenOrder, 'id' | 'number' | 'status' | 'packing'> & {
  stage: Stage;
  items: (Line & { quantity: number })[];
};
export type KitchenShift = { key: string; date: string; slot: string; dishes: Dish[]; orders: Ticket[] };

function lineOf(item: KitchenItem): Line {
  const options = (item.options || []).map((o) => [o.groupId, o.id, o.groupName, o.name]);
  options.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const note = item.note?.trim() || '';
  const key = JSON.stringify([item.id, item.unit, item.name, options, note]);
  return {
    key,
    name: item.name,
    unit: item.unit,
    note,
    choices: options.map(([, , group, name]) => group + ' · ' + name),
  };
}

export function kitchenShifts(rows: KitchenOrder[], slots: { label: string; start: string }[] = []): KitchenShift[] {
  const start = new Map(slots.map((s) => [s.label, s.start]));

  const byShift = new Map<string, { shift: KitchenShift; lines: Map<string, Dish> }>();
  for (const o of rows) {
    if (!['confirmed', 'preparing'].includes(o.status) || (o.payment === 'bank' && o.paymentStatus !== 'paid'))
      continue;
    const scheduled = o.delivery?.date && o.delivery.slot ? o.delivery : undefined;
    const date = scheduled?.date || '',
      slot = scheduled?.slot || '';
    const key = JSON.stringify([date, slot]);
    if (!byShift.has(key)) byShift.set(key, { shift: { key, date, slot, dishes: [], orders: [] }, lines: new Map() });
    const { shift, lines } = byShift.get(key)!;
    const stage: Stage = o.ready || o.ops?.ready ? 'ready' : o.status === 'confirmed' ? 'waiting' : 'working';
    const gift = o.packing || o.ops?.gift;
    const ticket: Ticket = {
      ...(gift ? { packing: { boxes: gift.boxes, pack: gift.pack } } : {}),
      id: o.id,
      number: o.number,
      status: o.status,
      stage,
      items: [],
    };
    shift.orders.push(ticket);
    const refs = new Map<string, Ref>();
    for (const item of o.items) {
      const line = lineOf(item);
      ticket.items.push({ ...line, quantity: item.quantity });
      let dish = lines.get(line.key);
      if (!dish) {
        dish = { ...line, waiting: 0, working: 0, ready: 0, remaining: 0, refs: [] };
        lines.set(line.key, dish);
        shift.dishes.push(dish);
      }
      dish[stage] += item.quantity;
      dish.remaining = dish.waiting + dish.working;
      let ref = refs.get(line.key);
      if (!ref) {
        ref = { id: o.id, number: o.number, quantity: 0, stage };
        refs.set(line.key, ref);
        dish.refs.push(ref);
      }
      ref.quantity += item.quantity;
    }
  }
  const shifts = Array.from(byShift.values(), ({ shift }) => shift);
  for (const shift of shifts) {
    shift.dishes.sort((a, b) => Number(!a.remaining) - Number(!b.remaining) || a.name.localeCompare(b.name, 'vi'));
    shift.orders.sort((a, b) => Number(a.stage === 'ready') - Number(b.stage === 'ready'));
  }
  return shifts.sort(
    (a, b) =>
      Number(!a.date) - Number(!b.date) ||
      a.date.localeCompare(b.date) ||
      (start.get(a.slot) || '99:99').localeCompare(start.get(b.slot) || '99:99') ||
      a.slot.localeCompare(b.slot, 'vi', { numeric: true }),
  );
}
