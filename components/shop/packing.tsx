'use client';
import { useState } from 'react';
import type { Sale, RetailData } from '../../lib/shop/retail';
import { statusLabels } from './checkout';

function printSlip(title: string, orders: Sale[]) {
  const w = window.open('', '_blank');
  if (!w) {
    alert('Hãy cho phép mở cửa sổ in.');
    return;
  }
  w.opener = null;
  const d = w.document;
  d.title = 'Đóng gói · ' + title;
  function add(tag: string, value: string, parent: HTMLElement = d.body) {
    const el = d.createElement(tag);
    el.textContent = value;
    parent.appendChild(el);
    return el;
  }
  add(
    'style',
    '@page{size:A4;margin:15mm} body{font:11pt/1.4 Arial;color:#183e31;overflow-wrap:anywhere}section{break-inside:avoid;border-bottom:1px dashed;padding:6px}p{margin:5px 0}h2{font-size:14pt}',
    d.head,
  );
  add('h1', d.title);
  for (const o of orders) {
    const row = add('section', '');
    const gift = o.ops?.gift;
    add('h2', o.number + ' · ' + title + ' · ' + statusLabels[o.status], row);
    for (const i of o.items)
      add(
        'p',
        [i.quantity + ' × ' + i.name, i.unit, ...(i.options || []).map((x) => x.name), i.note]
          .filter(Boolean)
          .join(' · '),
        row,
      );
    if (gift) add('p', gift.boxes + ' hộp · ' + gift.pack + ' · Thiệp ' + (gift.card || '—'), row);
    add('p', o.ops?.packed ? 'Đã đóng gói · ' + o.ops.packed.by : 'Người kiểm và bàn giao _____________________', row);
  }
  w.focus();
  w.print();
}

export function Packing({
  data,
  run,
  busy,
}: {
  data: RetailData;
  busy: boolean;
  run: (p: string, b: unknown) => void;
}) {
  const [selected, set] = useState('');
  const groups = new Map<string, Sale[]>();
  for (const o of data.orders) {
    if (
      !['confirmed', 'preparing', 'shipping', 'delivery_failed'].includes(o.status) ||
      (o.payment === 'bank' && o.paymentStatus !== 'paid')
    )
      continue;
    const key = o.delivery?.date ? o.delivery.date + ' · ' + o.delivery.slot : 'Chưa xếp ca';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(o);
  }
  const keys = [...groups.keys()].sort();
  const title = groups.has(selected) ? selected : keys[0];
  const rows = groups.get(title) || [];
  return (
    <details className="panel">
      <summary>Đóng gói và bàn giao · {keys.length} nhóm</summary>
      {rows.length ? (
        <div className="stack">
          <label>
            Ca bàn giao
            <select value={title} onChange={(e) => set(e.target.value)}>
              {keys.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <b>
            {rows.length} đơn · {rows.reduce((a, o) => a + (o.ops?.gift?.boxes || 0), 0)} hộp quà ·{' '}
            {rows.filter((o) => o.ops?.packed).length} đã đóng gói
          </b>
          <button className="button outline small" onClick={() => printSlip(title, rows)}>
            In phiếu đóng gói
          </button>
          {rows.map((o) => (
            <div key={o.id}>
              <b>
                {o.number} · {o.ops?.channel==='pickup'&&o.status==='preparing'?'Chờ khách đến lấy':statusLabels[o.status]}
              </b>
              <p>
                {o.items
                  .map((i) => i.quantity + ' × ' + i.name + ' ' + (i.options || []).map((x) => x.name).join(', '))
                  .join(' · ')}
              </p>
              {o.ops?.gift && (
                <p>
                  {o.ops.gift.boxes} hộp · {o.ops.gift.pack} · Thiệp {o.ops.gift.card || '—'}
                </p>
              )}
              {o.ops?.packed ? (
                <small>
                  Đã đóng gói · {o.ops.packed.by} ·{' '}
                  {new Date(o.ops.packed.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                </small>
              ) : (
                ['confirmed', 'preparing'].includes(o.status) && (
                  <button
                    disabled={busy}
                    className="button small"
                    onClick={() => {
                      if (confirm('Đã kiểm đủ hàng và thiệp cho ' + o.number + '?')) run('pack', { id: o.id });
                    }}
                  >
                    Xác nhận đóng gói
                  </button>
                )
              )}
            </div>
          ))}
        </div>
      ) : (
        <p>Không có đơn đang chuẩn bị hoặc giao.</p>
      )}
    </details>
  );
}
