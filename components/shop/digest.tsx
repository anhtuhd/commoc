'use client';
import { useState } from 'react';
import { api } from './context';

const labels = {
  sending: 'Đang gửi',
  sent: 'Zalo đã tiếp nhận',
  uncertain: 'Chưa xác định kết quả',
  queued: 'Chờ gửi lại',
  cancelled: 'Đã hủy',
};
type Entry = {
  id: string;
  kind: string;
  state: keyof typeof labels;
  message: string;
  suffix: string;
  attempts: number;
  retryable: boolean;
  updatedAt: string;
};
export type DigestState = {
  config: { phone: string; daily: boolean; alerts: boolean; time: string; revision: string };
  connected: boolean;
  history: Entry[];
};

export function DigestSettings({ data, reload }: { data: DigestState; reload: () => Promise<unknown> }) {
  const [draft, setDraft] = useState(data.config),
    [preview, setPreview] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const stale = draft.revision !== data.config.revision;
  async function run(action: 'preview' | 'save' | 'retry', row?: Entry) {
    if (
      action === 'save' &&
      (draft.daily || draft.alerts) &&
      !confirm('Cho phép gửi số liệu kinh doanh qua Zalo đến ' + draft.phone + '?')
    )
      return;
    if (row && !confirm('Tin có thể đã đến. Bạn đã kiểm tra với người nhận và muốn gửi lại nội dung này?')) return;
    setBusy(true);
    setNotice('');
    try {
      if (action === 'preview') {
        setPreview((await api<{ preview: string }>('digest-preview', {})).preview);
        return;
      }
      const result = await api<DigestState>(
        'digest-config',
        row
          ? { action, revision: data.config.revision, id: row.id, attempts: row.attempts, confirmed: true }
          : { ...draft, action, confirmed: true },
      );
      if (action === 'save') setDraft(result.config);
      setNotice(row ? 'Đã xếp lịch gửi lại.' : 'Đã lưu lịch Zalo quản lý.');
      await reload();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Hãy tải lại để kiểm tra kết quả.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel stack">
      <h2>Báo cáo Zalo cho quản lý</h2>
      <p>
        {data.connected ? 'Đã kết nối' : 'Chưa kết nối, lịch gửi đang tạm dừng'} · Dùng phiên Zalo ở trên. Ngắt kết nối
        thủ công sẽ tắt cả hai lịch.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run('save');
        }}
      >
        <label>
          Số Zalo quản lý
          <input
            type="tel"
            pattern="0[0-9]{9}"
            placeholder="10 chữ số"
            required={draft.daily || draft.alerts}
            value={draft.phone}
            onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={draft.daily}
            onChange={(e) => setDraft({ ...draft, daily: e.target.checked })}
          />{' '}
          Báo cáo cuối ngày
        </label>
        <label>
          Giờ gửi tại Việt Nam
          <input
            type="time"
            required
            value={draft.time}
            onChange={(e) => setDraft({ ...draft, time: e.target.value })}
          />
        </label>
        <small>
          Bật sau giờ gửi sẽ bắt đầu từ ngày mai. Khi kết nối lại, chỉ gửi bù trong ngày. Báo cáo không tự chốt ca.
        </small>
        <label>
          <input
            type="checkbox"
            checked={draft.alerts}
            onChange={(e) => setDraft({ ...draft, alerts: e.target.checked })}
          />{' '}
          Cảnh báo từ 08:00 đến trước 22:00
        </label>
        <small>
          Mỗi nhóm tối đa một lần mỗi ngày, gồm đơn lỗ, thiếu chi phí, giao lỗi, hoàn tiền, COD treo, lệch kho và doanh
          thu 7 ngày giảm từ 30% (kỳ trước có ít nhất 5 đơn hoàn tất đã thu).
        </small>
        {stale ? (
          <button type="button" className="button outline" onClick={() => setDraft(data.config)}>
            Tải lại cấu hình báo cáo đã thay đổi
          </button>
        ) : (
          <button className="button" disabled={busy}>
            Lưu lịch Zalo quản lý
          </button>
        )}
      </form>
      <button className="button outline" disabled={busy} onClick={() => run('preview')}>
        Xem trước báo cáo hôm nay
      </button>
      <p role="status">{notice}</p>
      {preview && <p style={{ whiteSpace: 'pre-line' }}>{preview}</p>}
      <h3>Lịch sử gửi gần nhất</h3>
      {!data.history.length && <small>Chưa có lần gửi nào.</small>}
      {data.history.map((row) => (
        <details key={row.id}>
          <summary>
            {new Date(row.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} ·{' '}
            {row.kind === 'daily' ? 'Báo cáo' : 'Cảnh báo'} · {labels[row.state]}
          </summary>
          <small>
            Số cuối {row.suffix} · {row.attempts} lần thử
          </small>
          <p style={{ whiteSpace: 'pre-line' }}>{row.message}</p>
          {row.retryable && (
            <button
              className="button outline"
              disabled={busy || !data.connected || stale}
              onClick={() => run('retry', row)}
            >
              Kiểm tra và gửi lại
            </button>
          )}
        </details>
      ))}
    </section>
  );
}
