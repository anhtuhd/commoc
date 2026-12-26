'use client';
import { useState } from 'react';
import { reasons, splitQuote, type Stop, type Slot } from '../../lib/shop/followup';
import type { RequestGift } from './pos';
import { money, api, errorMessage } from './context';
const demo: Slot[] = [
  { date: 'Mẫu', slot: 'Sáng', remaining: 2, boxesLeft: 20 },
  { date: 'Mẫu', slot: 'Chiều', remaining: 2, boxesLeft: 30 },
];
export function Simulation({
  i,
  run,
  busy,
}: {
  i: RequestGift;
  busy: boolean;
  run: (path: string, b: unknown) => void;
}) {
  const g = i.gifts?.[0];
  const [slots, setSlots] = useState<Slot[]>([]),
    [sample, setSample] = useState(false),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false);
  const [stops, setStops] = useState<Stop[]>([
    { point: 'A', boxes: 0, fee: NaN, slot: '' },
    { point: 'B', boxes: 0, fee: NaN, slot: '' },
  ]);
  if (!g || g.number) return null;
  const options = sample ? demo : slots;
  const result = splitQuote(g.boxes, stops, options);
  const change = (idx: number, patch: Partial<Stop>) =>
    setStops(stops.map((s, j) => (idx === j ? { ...s, ...patch } : s)));
  async function refresh() {
    setLoading(true);
    setError('');
    setSample(false);
    setSlots([]);
    try {
      const r = await api<Slot[]>('simulation-slots');
      setSlots(r);
      if (!r.length) setError('Lịch đang tắt hoặc hết ca. Có thể thử với hai ca mẫu.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <form
        key={i.blocker?.id || 'none'}
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          run('quote-reason', {
            inquiry: i.id,
            gift: g.id,
            previous: i.blocker?.id,
            reason: new FormData(e.currentTarget).get('reason'),
          });
        }}
      >
        <label>
          Lý do chưa chốt
          <select name="reason" required defaultValue={i.blocker?.reason || ''}>
            <option value="">Chọn lý do</option>
            {Object.entries(reasons).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
            {i.blocker && <option value="clear">Xóa lý do</option>}
          </select>
        </label>
        <button disabled={busy} className="button small outline">
          Ghi lý do
        </button>
      </form>
      <details>
        <summary>
          Mô phỏng giao nhiều điểm · V{g.version} · {g.boxes} hộp
        </summary>
        <div className="stack">
          <small>
            Chỉ tính thử. Mỗi điểm dùng một lượt giao. Nhập tên gợi nhớ và phí dự kiến từng điểm. Không lưu địa chỉ, tạo
            đơn, giữ chỗ hoặc thu tiền.
          </small>
          <div className="retail-actions">
            <button className="button small" disabled={loading} onClick={refresh}>
              Tải lịch hiện tại
            </button>
            <button
              className="button small outline"
              disabled={loading}
              onClick={() => {
                setSample(true);
                setError('');
              }}
            >
              Dùng ca mẫu
            </button>
          </div>
          {error && <p>{error}</p>}
          {sample && <strong>Đang dùng dữ liệu mẫu, không phản ánh lịch cửa hàng.</strong>}
          {stops.map((s, j) => (
            <fieldset key={j}>
              <legend>Điểm {j + 1}</legend>
              <div className="form-grid">
                <label>
                  Tên điểm
                  <input maxLength={80} value={s.point} onChange={(e) => change(j, { point: e.target.value })} />
                </label>
                <label>
                  Số hộp
                  <input
                    type="number"
                    min="1"
                    value={s.boxes || ''}
                    onChange={(e) => change(j, { boxes: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Phí dự kiến (đồng)
                  <input
                    type="number"
                    min="0"
                    max="10000000"
                    value={Number.isNaN(s.fee) ? '' : s.fee}
                    onChange={(e) => change(j, { fee: e.target.valueAsNumber })}
                  />
                </label>
                <label>
                  Ca giao
                  <select
                    value={options.some((o) => o.date + ' ' + o.slot === s.slot) ? s.slot : ''}
                    onChange={(e) => change(j, { slot: e.target.value })}
                  >
                    <option value="">Chọn ca</option>
                    {options.map((o) => (
                      <option key={o.date + o.slot} value={o.date + ' ' + o.slot}>
                        {o.date} · {o.slot} · {o.remaining} lượt · {o.boxesLeft ?? 'Không giới hạn'} hộp
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {stops.length > 2 && (
                <button className="text-link" onClick={() => setStops(stops.filter((_, k) => j !== k))}>
                  Bỏ điểm
                </button>
              )}
            </fieldset>
          ))}
          <button
            className="button outline small"
            disabled={stops.length >= g.boxes}
            onClick={() => setStops([...stops, { point: '', boxes: 0, fee: NaN, slot: '' }])}
          >
            Thêm điểm giao
          </button>
          <strong>
            Đã phân {result.boxes}/{g.boxes} hộp
          </strong>
          {result.errors.length ? (
            <p role="status">{result.errors.join(' ')}</p>
          ) : (
            <div className="notice">
              Tổng phí dự kiến {money(result.fee)} · Chênh so với phí cũ {money(result.fee - g.price.shipping)} · Tổng
              ước tính {money(g.price.total - g.price.shipping + result.fee)}
            </div>
          )}
        </div>
      </details>
    </>
  );
}
