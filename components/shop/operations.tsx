'use client';
import { api } from './context';
import { checkSchedule, ShippingPreview } from './shipping-preview';
import type { ShopState, Order } from '../../lib/shop/types';
import { useEffect, useRef, useState } from 'react';
export function ShippingSettings({
  shipping,
  save,
  vps,
  revision,
}: {
  revision?: string;
  vps?: boolean;
  shipping: ShopState['shipping'];
  save: (path: string, b: ShopState['shipping'] & { scheduleRevision?: string; scheduleAck?: string }) => Promise<void>;
}) {
  const [base, setBase] = useState(revision);
  async function reload() {
    const d = await api<{ shipping: ShopState['shipping']; scheduleRevision: string }>('admin');
    setForm({ paymentMinutes: 60, scheduleEnabled: false, leadHours: 4, maxDays: 7, slots: [], ...d.shipping });
    setBase(d.scheduleRevision);
    setError('');
  }
  const [form, setForm] = useState({
      paymentMinutes: 60,
      scheduleEnabled: false,
      leadHours: 4,
      maxDays: 7,
      slots: [],
      ...shipping,
    }),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const exceptions = form.exceptions || [];
  const point = form.pickup;
  function setException(i: number, x: Partial<(typeof exceptions)[number]>) {
    setForm({ ...form, exceptions: exceptions.map((r, n) => (n === i ? { ...r, ...x } : r)) });
  }
  const field = (
    key: 'fee' | 'freeFrom' | 'paymentMinutes' | 'leadHours' | 'maxDays',
    label: string,
    min: number,
    max: number,
  ) => (
    <label>
      {label}
      <input
        required
        type="number"
        min={min}
        max={max}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}
      />
    </label>
  );
  return (
    <form
      className="panel stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          if (vps) {
            const ack = await checkSchedule(form);
            if (ack === null) return;
            await save('shipping', { ...form, scheduleRevision: base, scheduleAck: ack });
            await reload();
          } else await save('shipping', form);
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Không thể lưu.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Giao hàng & thời hạn thanh toán</h2>
      <p>Giờ Việt Nam. Khung đầy hoặc chưa đủ thời gian chuẩn bị sẽ không nhận thêm đơn.</p>
      {field('fee', 'Phí giao hàng (VND)', 0, 1000000)}
      {field('freeFrom', 'Miễn phí từ (VND)', 1, 100000000)}
      {field('paymentMinutes', 'Giữ hàng chờ chuyển khoản (phút)', 15, 1440)}
      <p>
        Đơn chuyển khoản chưa thanh toán sẽ tự hủy khi hết hạn; không áp dụng với COD. Thay đổi chỉ áp dụng cho đơn mới.
      </p>
      {(['enabled', 'scheduleEnabled'] as const).map((key, i) => (
        <label key={key}>
          {i ? 'Cho khách chọn lịch giao' : 'Nhận đơn trực tuyến'}
          <select value={String(form[key])} onChange={(e) => setForm({ ...form, [key]: e.target.value === 'true' })}>
            <option value="true">Bật</option>
            <option value="false">Tắt</option>
          </select>
        </label>
      ))}
      {field('leadHours', 'Thời gian chuẩn bị tối thiểu (giờ)', 1, 168)}
      {field('maxDays', 'Số ngày mở lịch (gồm hôm nay)', 1, 30)}
      {form.slots.map((slot, i) => (
        <fieldset key={i}>
          <legend>Khung giao {i + 1}</legend>
          <label>
            Tên khung
            <input
              required
              maxLength={80}
              value={slot.label}
              onChange={(e) =>
                setForm({ ...form, slots: form.slots.map((s, n) => (n === i ? { ...s, label: e.target.value } : s)) })
              }
            />
          </label>
          <label>
            Giờ bắt đầu
            <input
              type="time"
              required
              value={slot.start}
              onChange={(e) =>
                setForm({ ...form, slots: form.slots.map((s, n) => (n === i ? { ...s, start: e.target.value } : s)) })
              }
            />
          </label>
          <label>
            Số đơn tối đa mỗi ngày
            <input
              type="number"
              required
              min={1}
              max={1000}
              value={slot.capacity}
              onChange={(e) =>
                setForm({
                  ...form,
                  slots: form.slots.map((s, n) => (n === i ? { ...s, capacity: Number(e.target.value) } : s)),
                })
              }
            />
          </label>
          <label>
            Số hộp quà tối đa trong ca
            <input
              type="number"
              min={1}
              max={10000}
              placeholder="Không giới hạn"
              value={slot.boxLimit ?? ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  slots: form.slots.map((s, n) =>
                    n === i ? { ...s, boxLimit: e.target.value ? Number(e.target.value) : undefined } : s,
                  ),
                })
              }
            />
          </label>
          <button type="button" onClick={() => setForm({ ...form, slots: form.slots.filter((_, n) => n !== i) })}>
            Xóa khung
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="button outline"
        disabled={form.slots.length >= 12}
        onClick={() => setForm({ ...form, slots: [...form.slots, { label: '', start: '09:00', capacity: 10 }] })}
      >
        Thêm khung giao
      </button>
      {vps && (
        <>
          <h3>Ngày nghỉ và hạn mức riêng</h3>
          <p>
            Ngày nghỉ toàn cửa hàng chặn cả giao hàng và nhận tại quầy. Đơn cũ vẫn giữ lịch. Để trống hạn mức để dùng
            mức chuẩn.
          </p>
          {exceptions.map((x, i) => (
            <fieldset key={i}>
              <legend>Ngoại lệ {i + 1}</legend>
              <label>
                Ngày áp dụng
                <input
                  required
                  type="date"
                  value={x.date}
                  onChange={(e) => setException(i, { date: e.target.value })}
                />
              </label>
              <label>
                Ca áp dụng
                <select
                  value={x.slot || ''}
                  onChange={(e) =>
                    setException(i, {
                      slot: e.target.value || undefined,
                      closed: true,
                      capacity: undefined,
                      boxLimit: undefined,
                    })
                  }
                >
                  <option value="">Toàn cửa hàng</option>
                  {form.slots.map((s, n) => (
                    <option key={n}>{s.label}</option>
                  ))}
                </select>
              </label>
              {x.slot && (
                <label>
                  <input
                    type="checkbox"
                    checked={x.closed}
                    onChange={(e) => setException(i, { closed: e.target.checked })}
                  />
                  Đóng ca
                </label>
              )}
              {!x.closed &&
                (['capacity', 'boxLimit'] as const).map((k) => (
                  <label key={k}>
                    {k === 'capacity' ? 'Giới hạn đơn' : 'Giới hạn hộp'}
                    <input
                      type="number"
                      min={1}
                      max={k === 'capacity' ? 1000 : 10000}
                      value={x[k] ?? ''}
                      onChange={(e) => setException(i, { [k]: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </label>
                ))}
              <button
                type="button"
                onClick={() => setForm({ ...form, exceptions: exceptions.filter((_, n) => n !== i) })}
              >
                Xóa ngoại lệ
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            className="button outline"
            disabled={exceptions.length >= 120}
            onClick={() => setForm({ ...form, exceptions: [...exceptions, { date: '', closed: true }] })}
          >
            Thêm ngoại lệ
          </button>
          <h3>Đặt trước nhận tại quầy</h3>
          {point ? (
            <fieldset>
              <legend>Một điểm nhận · giờ Việt Nam</legend>
              <label>
                <input
                  type="checkbox"
                  checked={point.enabled}
                  onChange={(e) => setForm({ ...form, pickup: { ...point, enabled: e.target.checked } })}
                />
                Mở nhận tại quầy
              </label>
              <label>
                Địa chỉ nhận tại quầy
                <input
                  required
                  minLength={8}
                  maxLength={80}
                  value={point.address}
                  onChange={(e) => setForm({ ...form, pickup: { ...point, address: e.target.value } })}
                />
              </label>
              {(['start', 'end'] as const).map((k) => (
                <label key={k}>
                  {k === 'start' ? 'Bắt đầu trực' : 'Kết thúc trực'}
                  <input
                    type="time"
                    required
                    value={point[k]}
                    onChange={(e) => setForm({ ...form, pickup: { ...point, [k]: e.target.value } })}
                  />
                </label>
              ))}
              <label>
                Lượt nhận mỗi ngày
                <input
                  type="number"
                  min={1}
                  max={1000}
                  required
                  value={point.capacity}
                  onChange={(e) => setForm({ ...form, pickup: { ...point, capacity: Number(e.target.value) } })}
                />
              </label>
              <button type="button" onClick={() => setForm({ ...form, pickup: undefined })}>
                Xóa điểm nhận
              </button>
            </fieldset>
          ) : (
            <button
              type="button"
              className="button outline"
              onClick={() =>
                setForm({ ...form, pickup: { enabled: false, address: '', start: '09:00', end: '11:00', capacity: 1 } })
              }
            >
              Thiết lập điểm nhận
            </button>
          )}
        </>
      )}
      {vps && <ShippingPreview key={JSON.stringify(form)} form={form} />}
      {vps && (
        <button
          type="button"
          disabled={busy}
          className="button outline"
          onClick={() => {
            if (confirm('Bỏ các thay đổi chưa lưu?')) void reload().catch((e) => setError(e.message));
          }}
        >
          Tải lại cấu hình
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="button" disabled={busy}>
        Lưu cấu hình
      </button>
    </form>
  );
}
export function OrderAlerts({ orders }: { orders: Pick<Order, 'id' | 'status'>[] }) {
  const seen = useRef<Set<string> | null>(null),
    [message, setMessage] = useState(''),
    [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const ids = new Set(orders.map((o) => o.id));
    if (seen.current) {
      const fresh = orders.filter((o) => !seen.current!.has(o.id));
      if (fresh.length) {
        setMessage(`Có ${fresh.length} đơn hàng mới. Mở mục Đơn hàng để xử lý.`);
        if (enabled && 'Notification' in window && Notification.permission === 'granted')
          new Notification('Đơn hàng mới', { body: `Có ${fresh.length} đơn mới trong cửa hàng.`, tag: 'commo-orders' });
      }
    }
    seen.current = ids;
  }, [orders, enabled]);
  return (
    <div className="notice">
      <p role="status">
        {message ||
          `Có ${orders.filter((o) => o.status === 'new').length} đơn đang chờ xác nhận. Tự cập nhật mỗi 30 giây khi mở quản trị.`}
      </p>
      <button
        type="button"
        onClick={async () => {
          if (!('Notification' in window)) {
            setMessage('Trình duyệt không hỗ trợ thông báo.');
            return;
          }
          const permission = await Notification.requestPermission();
          setEnabled(permission === 'granted');
          setMessage(
            permission === 'granted'
              ? 'Đã bật thông báo trên thiết bị khi trang quản trị đang mở.'
              : 'Chưa được cấp quyền thông báo. Vẫn có thông báo trong trang quản trị.',
          );
        }}
      >
        {enabled ? 'Thông báo thiết bị đã bật' : 'Bật thông báo thiết bị'}
      </button>
    </div>
  );
}
