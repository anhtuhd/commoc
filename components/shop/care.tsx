'use client';
import { useState } from 'react';
import { dayVN, type RetailData } from '../../lib/shop/retail';
import { followupRate, type Care } from '../../lib/shop/followup';
type Props = { data: RetailData; busy: boolean; run: (p: string, v: unknown) => void };
const outcomes = { reached: 'Đã liên hệ được', missed: 'Không liên hệ được', cancelled: 'Hủy việc' };
export function Agenda({ data, select }: { data: RetailData; select: (phone: string, task: string) => void }) {
  const [who, setWho] = useState('');
  const today = data.careToday || dayVN();
  const metric = followupRate(data.orders, data.care || []);
  const open = (data.care || [])
    .filter((t) => !t.closedAt && (!who || who === t.owner))
    .sort((a, b) => a.due.localeCompare(b.due));
  return (
    <section className="panel stack">
      <h2>Lịch chăm sóc · {open.length} việc</h2>
      <label>
        Phụ trách
        <select value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Tất cả</option>
          {data.careOwners?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      {open.map((t) => (
        <button key={t.id} className="text-link" onClick={() => select(t.phone, t.id)}>
          {t.due < today ? 'Quá hẹn' : t.due === today ? 'Hôm nay' : 'Sắp tới'} · {t.due} · {t.ownerName} · {t.title} ·{' '}
          {t.phone}
        </button>
      ))}
      <b>
        Mua lại sau chăm sóc · {metric.percent === null ? 'Chưa đủ dữ liệu' : metric.percent + '%'} ({metric.repeat}/
        {metric.eligible})
      </b>
      <small>
        Khách còn đồng ý, đã mua trước lần liên hệ thành công đầu tiên và đã đủ 30 ngày theo dõi. Chỉ tính đơn hoàn tất
        đã thanh toán trong 30 ngày sau liên hệ. Số liệu không chứng minh việc chăm sóc tạo ra đơn hàng.
      </small>
    </section>
  );
}
export function CareForms({ data, phone, busy, run }: Props & { phone: string }) {
  const profile = data.crm?.[phone];
  if (!profile?.consent) return null;
  const base = { phone, revision: profile.revision };
  const editor = (t?: Care) => (
    <form
      className="stack"
      key={t?.version || 'add'}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run('care', {
          ...base,
          id: t?.id,
          version: t?.version,
          action: 'save',
          title: f.get('title'),
          due: f.get('due'),
          owner: f.get('owner'),
        });
      }}
    >
      <label>
        Nội dung hẹn
        <input name="title" required minLength={2} maxLength={250} defaultValue={t?.title} />
      </label>
      <div className="form-grid">
        <label>
          Người phụ trách
          <select name="owner" required defaultValue={t?.owner || ''}>
            <option value="">Chọn người</option>
            {data.careOwners?.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ngày hẹn
          <input type="date" name="due" required min={data.careToday} defaultValue={t?.due} />
        </label>
      </div>
      <button className="button small" disabled={busy}>
        {t ? 'Lưu lịch mới' : 'Tạo việc chăm sóc'}
      </button>
    </form>
  );
  return (
    <section className="stack">
      <h3>Chăm sóc thủ công</h3>
      <small>Không tự gửi tin. Kiểm tra lại đồng ý trước khi liên hệ.</small>
      {(data.care || [])
        .filter((t) => t.phone === phone)
        .map((t) => (
          <article key={t.version}>
            <b>
              {t.due} · {t.ownerName} · {t.title}
            </b>
            {t.result ? (
              <p>
                {outcomes[t.result]} · {t.closedBy} · {dayVN(t.closedAt)} · {t.note}
              </p>
            ) : (
              <>
                <details>
                  <summary>Đổi lịch hoặc giao lại</summary>
                  {editor(t)}
                </details>
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    run('care', {
                      ...base,
                      id: t.id,
                      version: t.version,
                      action: 'finish',
                      result: f.get('result'),
                      note: f.get('note'),
                    });
                  }}
                >
                  <label>
                    Kết quả
                    <select name="result" required defaultValue="">
                      <option value="">Chọn kết quả</option>
                      {Object.entries(outcomes).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Ghi chú kết quả
                    <input name="note" maxLength={500} />
                  </label>
                  <button disabled={busy} className="button small">
                    Ghi kết quả
                  </button>
                </form>
              </>
            )}
          </article>
        ))}
      <details key={data.care?.length}>
        <summary>Thêm lịch hẹn</summary>
        {editor()}
      </details>
    </section>
  );
}
