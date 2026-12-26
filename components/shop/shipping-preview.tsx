'use client';
import { useState } from 'react';
import type { ShopState } from '../../lib/shop/types';
import { api, errorMessage } from './context';

type Impact = { warnings: string[]; conflicts: string[]; ack: string };
export async function checkSchedule(form: ShopState['shipping']) {
  const result = await api<Impact>('shipping-impact', form);
  if (result.conflicts.length) throw Error(result.conflicts.join(' · '));
  if (
    result.warnings.length &&
    !window.confirm(result.warnings.length + ' báo giá cần xem lại\n' + result.warnings.join('\n') + '\nVẫn lưu?')
  )
    return null;
  return result.ack;
}
type Row = {
  date: string;
  slot: string;
  start: string;
  status: string;
  boxesLeft?: number;
  boxesUsed: number;
  used: number;
  remaining: number;
};
export function ShippingPreview({ form }: { form: ShopState['shipping'] }) {
  const [impact, setImpact] = useState<Impact>();
  const [rows, setRows] = useState<Row[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function preview() {
    setBusy(true);
    setError('');
    setRows([]);
    setImpact(undefined);
    try {
      setImpact(await api<Impact>('shipping-impact', form));
      setRows(await api<Row[]>('shipping-preview', { ...form, scheduleEnabled: !!form.slots?.length }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="stack">
      {impact && (
        <div role="status">
          {impact.conflicts.length} ca xung đột · {impact.warnings.length} báo giá cần xem lại
          {[...impact.conflicts, ...impact.warnings].map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </div>
      )}
      <h3>Xem thử 7 ngày · Giờ Việt Nam</h3>
      <p>
        {!form.scheduleEnabled && 'Lịch đang tắt trong bản nháp. '}
        {!form.slots?.length && !form.pickup?.enabled
          ? 'Thêm ít nhất một khung giao để xem thử.'
          : 'Mô phỏng khi bật lịch theo cấu hình bên trên. Chỉ lưu khi đã kiểm tra giờ và sức nhận.'}
      </p>
      <button
        type="button"
        className="button outline"
        disabled={busy || (!form.slots?.length && !form.pickup?.enabled)}
        onClick={preview}
      >
        {busy ? 'Đang tính…' : 'Xem thử lịch giao'}
      </button>
      {error && <p role="alert">{error}</p>}
      {rows.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table aria-label="Lịch giao dự kiến">
            <thead>
              <tr>
                <th>Ngày</th>
                <th>Ca</th>
                <th>Đã nhận</th>
                <th>Còn nhận</th>
                <th>Hộp đã nhận</th>
                <th>Hộp còn nhận</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.date + r.slot}>
                  <td>{r.date}</td>
                  <td>
                    {r.start} · {r.slot}
                  </td>
                  <td>{r.used}</td>
                  <td>{r.status === 'Còn chỗ' ? r.remaining : 0}</td>
                  <td>{r.boxesUsed}</td>
                  <td>{r.status === 'Còn chỗ' ? (r.boxesLeft ?? 'Không giới hạn') : 0}</td>
                  <td>{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
