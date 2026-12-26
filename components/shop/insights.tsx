'use client';
import { useMemo, useState } from 'react';
import { insights, change, byChannel, type Period } from '../../lib/shop/insights';
import { dayVN, margin, type Sale } from '../../lib/shop/retail';
import { money } from './context';
import './insights.css';

function delta(now: number | null, before: number | null) {
  const n = change(now, before);
  if (n === null)
    return before === null || now === null ? 'Thiếu dữ liệu so sánh' : before === 0 ? 'Kỳ trước bằng 0' : 'Kỳ trước âm';
  return (n > 0 ? '+' : '') + n.toLocaleString('vi-VN') + '% so với kỳ trước';
}

function Links({ orders, open }: { orders: Sale[]; open: (n: string) => void }) {
  return (
    <div className="cmv-links">
      {orders.map((o) => {
        const m = margin(o);
        return (
          <button type="button" key={o.id} onClick={() => open(o.number)}>
            <span>
              {o.number} · {dayVN(o.createdAt)}
            </span>
            <span>
              {money(o.total)}
              {m !== null && ' · Lãi ' + money(m)} ↗
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Insights({
  orders,
  openOrder,
  openReports,
}: {
  orders: Sale[];
  openOrder: (n: string) => void;
  openReports: (a: string, b: string) => void;
}) {
  const [period, setPeriod] = useState<Period>(7),
    [selection, select] = useState<{ type: 'day' | 'channel'; value: string }>();
  const today = dayVN();
  const view = useMemo(() => insights(orders, period, today), [orders, period, today]);
  const { current: c, previous: p, days, decline } = view;
  const selected =
    selection?.type === 'day'
      ? days.find((d) => d.day === selection.value)?.sales
      : selection
        ? byChannel(view.paid, selection.value)
        : undefined;
  const max = Math.max(0, ...days.map((d) => d.revenue));
  const metrics = [
    ['Doanh thu', c.revenue, p.revenue],
    ['Lãi sau giá vốn và phí giao', c.profit, p.profit],
    ['Đơn hoàn tất đã thu', c.count, p.count],
    [
      'Giá trị đơn trung bình',
      c.count ? Math.round(c.revenue / c.count) : null,
      p.count ? Math.round(p.revenue / p.count) : null,
    ],
  ] as const;
  return (
    <section className="panel cmv-insights" aria-label="Điều hành kinh doanh">
      <div className="cmv-heading">
        <div>
          <h2>Điều hành kinh doanh</h2>
          <small>
            {view.start} – {today} · Ngày tạo đơn, giờ Việt Nam
          </small>
        </div>
        <div role="group" aria-label="Kỳ kinh doanh">
          {([1, 7, 30] as const).map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={period === n}
              onClick={() => {
                setPeriod(n);
                select(undefined);
              }}
            >
              {n === 1 ? 'Hôm nay' : n + ' ngày'}
            </button>
          ))}
        </div>
      </div>
      <div className="cmv-metrics">
        {metrics.map(([label, now, prior]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>
              {now === null
                ? label.startsWith('Lãi')
                  ? 'Chưa đủ dữ liệu'
                  : '—'
                : label.startsWith('Đơn')
                  ? now
                  : money(now)}
            </strong>
            <small>{label.startsWith('Lãi') && c.unknown ? c.unknown + ' đơn thiếu chi phí' : delta(now, prior)}</small>
          </div>
        ))}
      </div>
      <small>
        So với {view.previousStart} – {view.previousEnd}. Hôm nay chưa kết thúc. Lãi chưa trừ chi phí vận hành.
      </small>
      {c.count === 0 ? (
        <p>Chưa có đơn hoàn tất đã thu tiền trong kỳ.</p>
      ) : (
        <>
          <div className="cmv-trend">
            <div>
              <h3>Doanh thu từng ngày</h3>
              <div className="cmv-bars" role="group" aria-label="Chọn ngày xem chi tiết">
                {days.map((d) => (
                  <button
                    type="button"
                    key={d.day}
                    title={d.day + ' · ' + money(d.revenue)}
                    aria-label={d.day + ' · ' + money(d.revenue)}
                    aria-pressed={selection?.type === 'day' && selection.value === d.day}
                    onClick={() => select({ type: 'day', value: d.day })}
                  >
                    <i style={{ height: d.revenue > 0 ? Math.max(2, (d.revenue / max) * 100) : 0 + '%' }} />
                  </button>
                ))}
              </div>
              <div className="cmv-heading">
                <small>{view.start}</small>
                <small>Cao nhất {money(max)}</small>
                <small>{today}</small>
              </div>
            </div>
            <div>
              <h3>Doanh thu theo kênh</h3>
              <div className="cmv-sources">
                {view.channels.map(({ name, revenue }) => (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={selection?.type === 'channel' && selection.value === name}
                    onClick={() => select({ type: 'channel', value: name })}
                  >
                    <span>{name}</span>
                    <b>{money(revenue)}</b>
                  </button>
                ))}
              </div>
            </div>
          </div>
          {selection && selected && (
            <div>
              <div className="cmv-heading">
                <strong>
                  {selection.value} · {selected.length} đơn
                </strong>
                <button className="text-link" onClick={() => select(undefined)}>
                  Đóng chi tiết
                </button>
              </div>
              {selection.type === 'channel' && (
                <p>
                  Doanh thu {money(selected.reduce((n, o) => n + o.total, 0))} · Lãi{' '}
                  {selected.some((o) => margin(o) === null)
                    ? 'chưa đủ dữ liệu'
                    : money(selected.reduce((n, o) => n + (margin(o) ?? 0), 0))}
                </p>
              )}
              {selection.type === 'day' &&
                days
                  .filter((d) => d.day === selection.value)
                  .map((d) => (
                    <p key={d.day}>
                      Doanh thu {money(d.revenue)} · Lãi {d.profit === null ? 'chưa đủ dữ liệu' : money(d.profit)}
                    </p>
                  ))}
              <Links orders={selected} open={openOrder} />
            </div>
          )}
        </>
      )}
      <div className="cmv-heading">
        <h3>Cảnh báo cần kiểm tra</h3>
        <button type="button" className="text-link" onClick={() => openReports(view.start, today)}>
          Mở báo cáo cùng kỳ →
        </button>
      </div>
      {decline && (
        <p className="cmv-flag">
          Doanh thu 7 ngày trọn vẹn ({decline.from} – {decline.to}) giảm {Math.abs(decline.percent || 0)}% từ{' '}
          {money(decline.before)} xuống {money(decline.now)}. Ngưỡng cảnh báo 30%, kỳ trước có ít nhất 5 đơn hoàn tất đã
          thu.
        </p>
      )}
      {!view.alerts.length && !decline && <small>Chưa ghi nhận cảnh báo theo các tiêu chí hiện tại.</small>}
      {view.alerts.map((a) => (
        <details key={a.label}>
          <summary>
            {a.label} · {a.orders.length} đơn {a.label.startsWith('COD') && ' · ' + money(view.pending)}
          </summary>
          <Links orders={a.orders} open={openOrder} />
        </details>
      ))}
      <small>Các nhóm có thể cùng chứa một đơn. Cảnh báo COD tính theo ngày giao đến hôm nay, kể cả khoản cũ.</small>
    </section>
  );
}
