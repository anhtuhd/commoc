'use client';
import { ClosingPanel } from './closing';
import { useState } from 'react';
import {
  canContact,
  codReport,
  codSheet,
  retention,
  customers,
  type Sale,
  report,
  rangeVN,
  dayVN,
  source,
  roles,
  margin,
  earned,
  type RetailData,
  type Member,
} from '../../lib/shop/retail';
import type { Brand, ShopState } from '../../lib/shop/types';
import { Agenda, CareForms } from './care';
import { money } from './context';
import { statusLabels } from './checkout';
import './retail.css';

type Props = { data: RetailData; run: (path: string, payload: unknown) => void; busy: boolean };
export function Customers({
  initialPhone = '',
  data,
  run,
  busy,
  again,
  checkTask,
}: Props & {
  initialPhone?: string;
  checkTask: (phone: string, task: string, open: () => void) => void;
  again: (o: Sale) => void;
}) {
  const [query, setQuery] = useState(initialPhone),
    [segment, setSegment] = useState('');
  const [focus, setFocus] = useState(initialPhone);
  const [care, setCare] = useState(false);
  const metric = retention(data.orders);
  const rows = customers(data.orders).filter(
    (c) =>
      (!care || canContact(data.crm, c.phone)) &&
      (!segment || c.segments.includes(segment)) &&
      (c.name + ' ' + c.phone).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="retail">
      <section className="panel stack">
        <h2>Mua lần hai trong 30 ngày · {metric.percent === null ? 'Chưa đủ dữ liệu' : metric.percent + '%'}</h2>
        <small>
          {metric.repeat}/{metric.eligible} khách có lần mua đầu cách đây ít nhất 30 ngày. Chỉ tính đơn hoàn tất đã
          thanh toán.
        </small>
        <label className="option-choice">
          <input type="checkbox" checked={care} onChange={(e) => setCare(e.target.checked)} />
          Danh sách chăm sóc · Chỉ khách đồng ý liên hệ
        </label>
        <div className="form-grid">
          <label>
            Tìm khách hàng
            <input
              type="search"
              placeholder="Tên hoặc số điện thoại"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label>
            Nhóm khách
            <select value={segment} onChange={(e) => setSegment(e.target.value)}>
              <option value="">Tất cả</option>
              {['Mới', 'Quay lại', 'VIP', 'Lâu chưa mua', 'Chưa mua'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <small>
          {rows.length} khách · VIP từ 5 lần mua hoặc 2 triệu đồng. Lâu chưa mua từ 60 ngày. Chỉ tính đơn hoàn tất đã
          thanh toán.
        </small>
      </section>
      <Agenda
        data={data}
        select={(phone, task) =>
          checkTask(phone, task, () => {
            setQuery(phone);
            setSegment('');
            setFocus(phone);
          })
        }
      />
      {rows.map((c) => {
        const profile = data.crm?.[c.phone];
        return (
          <details
            className="panel"
            key={c.phone}
            open={focus === c.phone}
            onToggle={(e) => {
              if (e.currentTarget.open) setFocus(c.phone);
              else if (focus === c.phone) setFocus('');
            }}
          >
            <summary>
              <strong>
                {c.name} · {c.phone}
              </strong>
              　{c.count} lần · {money(c.spent)}　<span className="badge">{c.segments.join(' · ')}</span>
            </summary>
            <p>
              Mua gần nhất {c.last || '—'} · Món thường mua {c.favorite}
            </p>
            {c.addresses.map((a) => (
              <p key={a}>{a}</p>
            ))}
            <form
              className="stack"
              key={profile?.revision || profile?.updatedAt}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                run('crm', {
                  revision: profile?.revision,
                  phone: c.phone,
                  note: f.get('note'),
                  consent: f.has('consent'),
                });
              }}
            >
              <label>
                Ghi chú chăm sóc
                <textarea name="note" maxLength={2000} defaultValue={profile?.note} />
              </label>
              <label className="option-choice">
                <input type="checkbox" name="consent" defaultChecked={profile?.consent} />
                Khách đã đồng ý nhận thông tin ưu đãi
              </label>
              <button disabled={busy} className="button small">
                Lưu hồ sơ
              </button>
            </form>
            <CareForms data={data} phone={c.phone} busy={busy} run={run} />
            <h3>Lịch sử đơn hàng</h3>
            {c.orders.map((o) => (
              <p key={o.id}>
                {dayVN(o.createdAt)} · {o.number} · {source(o)} ·{' '}
                {o.items.map((i) => i.quantity + ' × ' + i.name).join(', ')} · {money(o.total)} ·{' '}
                {statusLabels[o.status]} · {statusLabels[o.paymentStatus]}{' '}
                <button className="button outline small" onClick={() => again(o)}>
                  Đặt lại
                </button>
              </p>
            ))}
          </details>
        );
      })}
    </div>
  );
}

export function Inventory({ data, run, busy, cost = false }: Props & { cost?: boolean }) {
  return (
    <section className="panel retail">
      <h2>{cost ? 'Giá vốn mỗi đơn vị' : 'Kiểm kê tồn kho'}</h2>
      <p>
        {cost
          ? 'Giá vốn cơ sở áp dụng cho cả các tùy chọn của món và chỉ lưu vào đơn tạo sau khi cập nhật. Để trống nếu chưa biết.'
          : 'Nhập số tồn thực tế còn có thể bán, đã trừ đơn đang giữ hàng.'}
      </p>
      {data.products.map((p) => {
        if (!cost && data.mill?.active[p.id])
          return (
            <p key={p.id}>
              {p.name} · {p.stock} · Điều chỉnh tại sổ lô
            </p>
          );
        const initial = cost ? data.costs?.[p.id] : p.stock;
        return (
          <form
            className="retail-row"
            key={p.id + '-' + p.productRevision + '-' + initial}
            onSubmit={(e) => {
              e.preventDefault();
              const amount = Number(new FormData(e.currentTarget).get('value'));
              if (cost || confirm('Đặt tồn kho ' + p.name + ' thành ' + amount + '?'))
                run(cost ? 'cost' : 'stock', { id: p.id, productRevision: p.productRevision, amount });
            }}
          >
            <span>
              {p.name} · {p.sku} / {p.unit}
            </span>
            <input
              type="number"
              name="value"
              min={0}
              max={cost ? 100000000 : 1000000}
              defaultValue={initial}
              required
              placeholder="Chưa có"
              aria-label={(cost ? 'Giá vốn ' : 'Tồn ') + p.name}
            />
            <button className="button outline small" disabled={busy}>
              Lưu
            </button>
          </form>
        );
      })}
    </section>
  );
}

function Bars({ values }: { values: [string, number][] }) {
  const max = values.reduce((m, [, n]) => Math.max(m, n), 1);
  return (
    <div className="retail-bars">
      {!values.length && <small>Chưa có doanh thu</small>}
      {values.map(([s, n]) => (
        <div key={s}>
          <span>{s}</span>
          <meter value={n} max={max} aria-label={s} />
          <b>{money(n)}</b>
        </div>
      ))}
    </div>
  );
}

export function Reports(
  props: Props & {
    initialRange?: [string, string];
    initialDate?: string;
    initialNumber?: string;
    dirtyChanged: (dirty: boolean) => void;
    openLot: (code: string) => void;
    openOrder: (number: string) => void;
  },
) {
  const { data } = props;
  const [[from, to], setRange] = useState(() =>
    props.initialDate
      ? ([props.initialDate, props.initialDate] as [string, string])
      : (props.initialRange ?? rangeVN('month')),
  );
  const [shift, setShift] = useState('');
  const pickups = data.orders.filter(
    (o) =>
      o.ops?.channel === 'pickup' &&
      o.ops.handover &&
      dayVN(o.ops.handover.at) >= from &&
      dayVN(o.ops.handover.at) <= to,
  );
  const cod = codReport(data.orders, from, to, shift);
  const shifts = [...new Set(codReport(data.orders, from, to).rows.map((r) => r.shift))];
  async function downloadCOD() {
    const { workbook } = await import('../../lib/shop/workbook');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([new Uint8Array(workbook(codSheet(cod)))], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    a.download = 'cod-' + from + '-' + to + '.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  const valid = from && to && from <= to;
  const r = report(data.orders, data.products, from, to);
  async function download() {
    const { workbook } = await import('../../lib/shop/workbook');
    const sheet = workbook([
      [
        'Ngày tạo',
        'Mã đơn',
        'Kênh bán',
        'Trạng thái',
        'Thanh toán',
        'Tiền hàng',
        'Giảm giá',
        'Phí thu khách',
        'Tổng đơn',
        'Doanh thu',
        'Giá vốn',
        'Phí giao thực tế',
        'Lãi sau giao',
        'Hoàn tiền',
        'Lô xuất',
      ],
      ...r.inRange.map((o) => [
        dayVN(o.createdAt),
        o.number,
        source(o),
        statusLabels[o.status],
        statusLabels[o.paymentStatus],
        o.subtotal,
        o.discount,
        o.shipping,
        o.total,
        earned(o) ? o.total : 0,
        o.ops?.cost ?? '',
        o.ops?.actualFee ?? '',
        margin(o) ?? '',
        o.paymentStatus === 'refunded' ? o.total : 0,
        o.ops?.lots?.map((l) => l.code + ' × ' + l.qty).join(', ') || '',
      ]),
    ]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([new Uint8Array(sheet)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    );
    a.download = 'moc-vi-' + from + '-' + to + '.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return (
    <div className="retail">
      <ClosingPanel dirtyChanged={props.dirtyChanged} openLot={props.openLot} openOrder={props.openOrder} />
      <section className="panel stack">
        <div className="retail-actions">
          {[
            ['day', 'Hôm nay'],
            ['week', 'Tuần này'],
            ['month', 'Tháng này'],
          ].map(([p, t]) => (
            <button className="button outline small" key={p} onClick={() => setRange(rangeVN(p))}>
              {t}
            </button>
          ))}
          <button className="button small" disabled={!valid} onClick={download}>
            Xuất Excel
          </button>
        </div>
        <div className="form-grid">
          <label>
            Từ ngày
            <input type="date" value={from} onChange={(e) => setRange([e.target.value, to])} />
          </label>
          <label>
            Đến ngày
            <input type="date" value={to} onChange={(e) => setRange([from, e.target.value])} />
          </label>
        </div>
        <small>
          Theo ngày tạo đơn, giờ Việt Nam. Doanh thu gồm phí thu khách sau giảm giá, chỉ tính đơn hoàn tất đã thu tiền.
          Khách quay lại đã mua trước kỳ. Lãi gộp tính trên tiền hàng sau giảm giá, trừ giá vốn. Lãi sau giao cộng thêm
          phí thu khách và trừ phí vận chuyển thực tế. Chưa trừ chi phí vận hành và tổn thất của đơn hủy, hoàn.
        </small>
      </section>
      {!valid ? (
        <p role="alert">Chọn lại khoảng ngày.</p>
      ) : (
        <>
          <details className="panel">
            <summary>Nhận tại quầy · {pickups.length} đơn đã bàn giao</summary>
            <p>Theo ngày bàn giao. Đã loại đơn hoàn tiền khỏi tổng thu.</p>
            {(['cash', 'bank'] as const).map((method) => (
              <p key={method}>
                {method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'} ·{' '}
                {money(pickups.filter((o) => o.payment === method && earned(o)).reduce((a, o) => a + o.total, 0))}
              </p>
            ))}
            {pickups.map((o) => (
              <p key={o.id}>
                <button className="text-link" onClick={() => props.openOrder(o.number)}>
                  {o.number}
                </button>{' '}
                · {o.ops?.handover?.by} · {dayVN(o.ops!.handover!.at)} · {statusLabels[o.paymentStatus]} ·{' '}
                {money(o.total)}
              </p>
            ))}
          </details>
          <details open={!!props.initialNumber} className="panel">
            <summary>Đối soát COD · {cod.rows.length} đơn</summary>
            <div className="stack">
              <p>
                Theo ngày giao dự kiến, dùng ngày tạo cho đơn chưa xếp ca. Đã thu gồm cả khoản chưa đối soát. Giao thất
                bại là trạng thái hiện tại, có thể trùng với tiền đã thu. Không cộng các cột với nhau.
              </p>
              <label>
                Ca đối soát
                <select value={shift} onChange={(e) => setShift(e.target.value)}>
                  <option value="">Tất cả ca</option>
                  {[...new Set([...shifts, ...(shift ? [shift] : [])])].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <div className="retail-stats">
                {['Phải thu', 'Đã thu', 'Hoàn tiền', 'Giao thất bại', 'Chưa đối soát'].map((title, i) => (
                  <div key={title}>
                    {title}
                    <strong>{money(cod.totals[i])}</strong>
                  </div>
                ))}
              </div>
              <button className="button outline small" onClick={downloadCOD}>
                Tải bảng COD
              </button>
              {cod.rows
                .filter((r) => !props.initialNumber || props.initialNumber === r.o.number)
                .map(({ o, date, shift, pending }) => (
                  <div key={o.id}>
                    <button className="text-link" onClick={() => props.openOrder(o.number)}>
                      {o.number}
                    </button>{' '}
                    · {date} · {shift} · {statusLabels[o.status]} · {statusLabels[o.paymentStatus]} · {money(o.total)}
                    {o.ops?.codCheck && <p>Đã khớp · {o.ops.codCheck.by}</p>}
                    {pending > 0 && o.status === 'completed' && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const amount = Number(new FormData(e.currentTarget).get('amount'));
                          if (confirm('Xác nhận đã đối chiếu ' + o.number + ' với ' + money(amount) + '?'))
                            props.run('cod-check', { id: o.id, amount });
                        }}
                      >
                        <label>
                          Tiền thực nhận
                          <input type="number" name="amount" required min={0} />
                        </label>
                        <button disabled={props.busy} className="button small">
                          Xác nhận khớp COD
                        </button>
                      </form>
                    )}
                  </div>
                ))}
            </div>
          </details>
          <div className="retail-stats">
            {[
              ['Doanh thu', money(r.revenue)],
              ['Lãi gộp tiền hàng', r.gross == null ? 'Chưa đủ dữ liệu' : money(r.gross)],
              ['Đã hoàn tiền', money(r.refundAmount)],
              ['Lãi sau giá vốn và phí giao', r.profit == null ? 'Chưa đủ dữ liệu' : money(r.profit)],
              ['Đã bán / tổng đơn', r.count + ' / ' + r.inRange.length],
              ['Giá trị đơn trung bình', r.count ? money(r.revenue / r.count) : '—'],
              ['Khách mới / quay lại', r.first + ' / ' + r.returning],
              ['Đơn hủy / hoàn tiền', r.cancelled + ' / ' + r.refunds],
            ].map(([label, v]) => (
              <section key={label}>
                <small>{label}</small>
                <strong>{v}</strong>
              </section>
            ))}
          </div>
          {r.unknown > 0 && (
            <section className="panel cost-gaps">
              <h2>{r.unknown} đơn thiếu dữ liệu chi phí</h2>
              <p>
                Chỉ tính đơn hoàn tất đã thu tiền trong kỳ. Phí 0 đồng là dữ liệu hợp lệ. Ô trống trong Excel là khoản
                chưa có số liệu.
              </p>
              <div className="gap-list">
                {r.gaps.map(({ order, missing }) => (
                  <div className="gap-entry" key={order.id}>
                    <span>
                      <b>{order.number}</b>
                      <small>
                        {dayVN(order.createdAt)} · {source(order)}
                      </small>
                    </span>
                    <span>Thiếu {missing.join(' và ').toLowerCase()}</span>
                    <button
                      type="button"
                      className="text-link"
                      aria-label={'Tìm đơn ' + order.number}
                      onClick={() => props.openOrder(order.number)}
                    >
                      Xem đơn →
                    </button>
                  </div>
                ))}
              </div>
              <small>
                Điền phí giao thực tế trong Đơn hàng. Giá vốn được chốt lúc tạo đơn. Cập nhật giá vốn bên dưới chỉ áp
                dụng cho đơn mới.
              </small>
            </section>
          )}
          <div className="retail-grid">
            <section className="panel">
              <h2>Doanh thu theo ngày</h2>
              <Bars values={r.days} />
            </section>
            <section className="panel">
              <h2>Kênh bán</h2>
              <Bars values={r.sources} />
            </section>
            {['Bán chạy', 'Bán chậm'].map((t, n) => (
              <section key={t} className="panel">
                <h2>{t}</h2>
                {(n ? [...r.products].reverse() : r.products.filter((p) => p.quantity)).slice(0, 5).map((p) => (
                  <p key={p.name}>
                    {p.name} · <b>{p.quantity}</b> · {money(p.value)}
                  </p>
                ))}
                <small>Tiền hàng trước ưu đãi</small>
              </section>
            ))}
          </div>
        </>
      )}
      <Inventory {...props} cost />
    </div>
  );
}

export function Team({ data, run, busy }: Props) {
  const form = (m?: Member) => (
    <form
      key={m?.id || 'new'}
      className="panel stack"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run('team', { ...Object.fromEntries(f), active: f.has('active'), id: m?.id });
      }}
    >
      <h3>{m ? m.name + ' · ' + (m.active ? 'Đang hoạt động' : 'Đã khóa') : 'Thêm nhân sự'}</h3>
      <div className="form-grid">
        <label>
          Tài khoản
          <input
            name="login"
            required
            readOnly={!!m}
            pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{2,49}"
            defaultValue={m?.login}
          />
        </label>
        <label>
          Họ tên
          <input name="name" required maxLength={80} defaultValue={m?.name} />
        </label>
        <label>
          Vai trò
          <select name="role" defaultValue={m?.role || 'staff'}>
            {Object.entries(roles)
              .filter(([r]) => !['owner', 'editor'].includes(r))
              .map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
          </select>
        </label>
        <label>
          {m ? 'Đổi mật khẩu nếu cần' : 'Mật khẩu từ 12 ký tự'}
          <input
            type="password"
            autoComplete="new-password"
            name="password"
            required={!m}
            minLength={12}
            maxLength={256}
          />
        </label>
      </div>
      <label className="option-choice">
        <input name="active" type="checkbox" defaultChecked={m?.active ?? true} />
        Cho phép đăng nhập
      </label>
      <button className="button small" disabled={busy}>
        {m ? 'Lưu và thu hồi phiên cũ' : 'Tạo tài khoản'}
      </button>
    </form>
  );
  return (
    <div className="retail">
      {data.team?.map(form)}
      <div key={data.team?.length}>{form()}</div>
    </div>
  );
}

export function Opening({
  data,
  run,
  busy,
  go,
}: {
  data: RetailData & { brand: Brand; shipping: ShopState['shipping'] };
  go: (tab: 'brand' | 'shipping' | 'payments' | 'team') => void;
} & Omit<Props, 'data'>) {
  const r = data.readiness,
    b = data.brand;
  const live = !!(r?.live && r.auto && r.sepay && r.webhook);
  const canShip = r?.cod ?? data.shipping.enabled;
  const mode =
    data.salesMode === 'paused'
      ? 'Tạm dừng nhận đơn web'
      : data.salesMode === 'open'
        ? 'Mở bán chính thức'
        : 'Thử nghiệm';
  const checks = [
    [
      'Bán hàng',
      [
        [
          'brand',
          'Thương hiệu và liên hệ',
          !!(b.name && b.phone && b.email && !b.demo),
          'Bổ sung liên hệ và hoàn tất thương hiệu',
        ],
        ['shipping', 'Giao hàng và COD', canShip, 'Bật giao hàng để nhận COD trên website'],
      ],
    ],
    [
      'Chuyển khoản',
      [
        ['brand', 'Tài khoản nhận tiền', r?.bank, 'Nhập ngân hàng, chủ tài khoản và số tài khoản'],
        ['brand', 'VietQR', r?.qr, 'Kiểm tra tài khoản và BIN 6 số'],
        ['payments', 'Khóa webhook SePay', r?.webhook, 'Chưa cấu hình khóa trên máy chủ'],
        ['payments', 'Tài khoản SePay', r?.matched, 'Kiểm tra gateway, số tài khoản và BIN'],
        [
          'payments',
          'Tự đối soát SePay',
          live,
          !r?.live ? 'Chưa ở chế độ thật' : !r.auto ? 'Máy chủ đang tắt tự đối soát' : 'Chưa bật hoặc cấu hình chưa đủ',
        ],
      ],
    ],
    [
      'Thông báo Zalo',
      [
        ['team', 'Kết nối Zalo', r?.zalo === 'connected', 'Cần kết nối bằng QR'],
        ['team', 'Gửi thông báo', r?.notifications, 'Kiểm tra số nhận và bật gửi'],
      ],
    ],
  ] as const;
  return (
    <section className="panel retail opening">
      <h2>Sẵn sàng mở bán</h2>
      <p>
        <b>{mode}</b> ·{' '}
        {data.salesMode === 'paused' || !canShip
          ? 'Website chưa nhận đơn mới.'
          : r?.bank
            ? 'Website nhận COD và chuyển khoản.'
            : 'Website nhận COD. Chuyển khoản chưa được cấu hình.'}
      </p>
      <div className="opening-groups">
        {checks.map(([group, rows]) => (
          <section key={group}>
            <h3>{group}</h3>
            {rows.map(([tab, title, ok, hint]) => (
              <button type="button" key={title} onClick={() => go(tab)} className="opening-step">
                <span aria-hidden="true">{ok ? '✓' : '○'}</span>
                <span>
                  {title}
                  <small>{ok ? 'Đã cấu hình' : hint}</small>
                </span>
                <span aria-hidden="true">→</span>
              </button>
            ))}
          </section>
        ))}
      </div>
      <p>COD hoạt động độc lập với SePay và Zalo. Trạng thái cấu hình không xác nhận giao dịch hay tin nhắn đã đến.</p>
      <p>
        Thử nghiệm vẫn nhận đơn. Tạm dừng chỉ chặn đơn mới từ website. Bán tại quầy và tra cứu đơn cũ vẫn hoạt động.
      </p>
      <form
        className="retail-actions"
        key={data.salesMode}
        onSubmit={(e) => {
          e.preventDefault();
          const mode = new FormData(e.currentTarget).get('mode');
          if (confirm('Áp dụng chế độ nhận đơn này cho website ngay?')) run('sales-mode', { mode });
        }}
      >
        <select aria-label="Chế độ nhận đơn" name="mode" defaultValue={data.salesMode || 'trial'}>
          <option value="trial">Thử nghiệm</option>
          <option value="paused">Tạm dừng</option>
          <option value="open">Mở bán chính thức</option>
        </select>
        <button className="button small" disabled={busy}>
          Áp dụng
        </button>
      </form>
    </section>
  );
}
