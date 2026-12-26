'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, RefreshCw } from 'lucide-react';
import { kitchenShifts, type KitchenOrder, type KitchenShift } from '../../lib/shop/kitchen';
import './kitchen.css';

type Props = {
  initialDay?: string;
  initialSlot?: string;
  data: { orders: KitchenOrder[]; shipping: { slots?: { label: string; start: string }[] } };
  busy: boolean;
  run: (path: string, body: unknown) => void;
  refresh: () => void;
};
const stages = { waiting: 'Chưa làm', working: 'Đang làm', ready: 'Chờ giao' };
const dateLabel = (date: string) => (date ? date.split('-').reverse().join('/') : 'Chưa xếp ca');
function DishLabel({ line }: { line: Pick<KitchenShift['dishes'][number], 'name' | 'unit' | 'note' | 'choices'> }) {
  return (
    <div className="kitchen-label">
      <strong>{line.name}</strong>
      {line.unit && <span> · {line.unit}</span>}
      {line.choices.length > 0 && <small>{line.choices.join(' / ')}</small>}
      {line.note && <em>Ghi chú món · {line.note}</em>}
    </div>
  );
}
function Shift({ shift, busy, run }: { shift: KitchenShift } & Pick<Props, 'busy' | 'run'>) {
  const { date, slot, orders, dishes } = shift;
  const title = date ? dateLabel(date) + ' · ' + slot : 'Chưa xếp ca';
  const remaining = orders.filter((o) => o.stage !== 'ready').length;
  return (
    <section className="panel kitchen-shift" aria-label={title}>
      <header className="kitchen-heading">
        <h3>{title}</h3>
        <span>
          {remaining} đơn chưa xong · {orders.length - remaining} đơn chờ giao
        </span>
      </header>
      <table className="kitchen-dishes">
        <caption className="kitchen-screen-reader">Số lượng theo món · {title}</caption>
        <colgroup>
          <col className="kitchen-product-col" />
          <col span={4} />
        </colgroup>
        <thead>
          <tr className="kitchen-on-paper">
            <th colSpan={5}>
              Phiếu bếp · {title} · In lúc <time /> (giờ Việt Nam)
            </th>
          </tr>
          <tr>
            <th scope="col">Món và quy cách</th>
            <th scope="col">Chưa làm</th>
            <th scope="col">Đang làm</th>
            <th scope="col">Chưa xong</th>
            <th scope="col">Chờ giao</th>
          </tr>
        </thead>
        <tbody>
          {dishes.map((d) => (
            <tr key={d.key}>
              <th scope="row">
                <DishLabel line={d} />
                <div className="kitchen-codes">
                  {d.refs.map((ref) => (
                    <a
                      key={ref.id}
                      href={'#kitchen-' + ref.id}
                      aria-label={'Đơn ' + ref.number + ', ' + ref.quantity + ' · ' + stages[ref.stage]}
                    >
                      {ref.number} × {ref.quantity} · {stages[ref.stage]}
                    </a>
                  ))}
                </div>
              </th>
              <td data-label="Chưa làm">{d.waiting}</td>
              <td data-label="Đang làm">{d.working}</td>
              <td data-label="Chưa xong">{d.remaining}</td>
              <td data-label="Chờ giao">{d.ready}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="kitchen-tickets">
        <h4>Đơn trong ca</h4>
        {orders.map((o) => (
          <article id={'kitchen-' + o.id} key={o.id} tabIndex={-1}>
            <div>
              <b>{o.number}</b> · {stages[o.stage]}
              {o.packing && (
                <p>
                  {o.packing.boxes} hộp · {o.packing.pack}
                </p>
              )}
              {o.items.map((line, n) => (
                <div className="kitchen-ticket-line" key={n}>
                  <b>{line.quantity} × </b>
                  <DishLabel line={line} />
                </div>
              ))}
            </div>
            {o.stage === 'ready' ? (
              <span className="badge">Đã chuẩn bị xong</span>
            ) : (
              <button
                type="button"
                className="button small"
                disabled={busy}
                onClick={() => run('prepare', { id: o.id, status: o.status })}
              >
                {o.stage === 'waiting' ? 'Bắt đầu chuẩn bị' : 'Báo đã chuẩn bị xong'}
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

export function Production({ initialDay = 'all', initialSlot = '', data, busy, run, refresh }: Props) {
  const shifts = useMemo(() => kitchenShifts(data.orders, data.shipping.slots), [data.orders, data.shipping.slots]);
  const [day, setDay] = useState(initialDay);
  const [slot, setSlot] = useState(initialSlot);
  const sheet = useRef<HTMLDivElement>(null);
  const days = Array.from(new Set(shifts.map((s) => s.date)));
  const inDay = shifts.filter((s) => day === 'all' || s.date === day);
  const slots = Array.from(new Set(inDay.map((s) => s.slot).filter(Boolean)));
  const visible = inDay.filter((s) => !slot || s.slot === slot);
  const count = visible.reduce((n, s) => n + s.orders.length, 0);
  useEffect(() => {
    // Capture the actual print time for the toolbar button and the browser's print shortcut.
    function stamp() {
      const now = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      sheet.current?.querySelectorAll('thead time').forEach((t) => {
        t.textContent = now;
      });
    }
    window.addEventListener('beforeprint', stamp);
    return () => window.removeEventListener('beforeprint', stamp);
  }, []);
  return (
    <div className="kitchen" ref={sheet}>
      <section className="panel kitchen-tools">
        <div className="kitchen-heading">
          <h2>Phiếu bếp theo ca</h2>
          <div className="retail-actions">
            <button type="button" className="button outline small" onClick={refresh} disabled={busy}>
              <RefreshCw size={15} />
              Làm mới
            </button>
            <button type="button" className="button small" onClick={() => window.print()} disabled={!count || busy}>
              <Printer size={16} />
              In phiếu bếp
            </button>
          </div>
        </div>
        <div className="form-grid">
          <label>
            Ngày giao
            <select
              aria-label="Ngày giao"
              value={day}
              onChange={(e) => {
                setDay(e.target.value);
                setSlot('');
              }}
            >
              <option value="all">Tất cả ngày giao</option>
              {Array.from(new Set([...days, ...(day !== 'all' ? [day] : [])])).map((d) => (
                <option key={d} value={d}>
                  {dateLabel(d)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Ca giao
            <select
              aria-label="Ca giao"
              value={slot}
              onChange={(e) => setSlot(e.target.value)}
              disabled={!slots.length && !slot}
            >
              <option value="">Tất cả các ca</option>
              {Array.from(new Set([...slots, ...(slot ? [slot] : [])])).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p aria-live="polite">
          <strong>{count} đơn</strong> · Chưa xong gồm chưa làm và đang làm. Chọn mã đơn dưới món để cập nhật cả đơn.
        </p>
        <small>Tự cập nhật mỗi 30 giây. Ghi chú món sẽ in trên phiếu, chỉ ghi hướng dẫn chế biến.</small>
      </section>
      {visible.map((shift) => (
        <Shift key={shift.key} shift={shift} run={run} busy={busy} />
      ))}
      {!count && <p className="panel">Không có đơn cần chuẩn bị hoặc chờ giao trong nhóm này.</p>}
    </div>
  );
}
