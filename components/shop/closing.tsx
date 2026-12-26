'use client';
import { useUnsavedChanges, discardDraft } from './unsaved';
import { useState, type FormEvent } from 'react';
import { api, errorMessage, money } from './context';
import { dayVN } from '../../lib/shop/retail';
import {
  closingSheet,
  filterClosing,
  labels,
  methods,
  summarize,
  vnStamp,
  type Closing,
  type Snapshot,
  type Row,
} from '../../lib/shop/closing';

async function download(day: string, rows: Row[], saved?: Snapshot) {
  const { workbook } = await import('../../lib/shop/workbook');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(workbook(closingSheet(day, rows, saved)))], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
  a.download = 'doi-chieu-' + day + (saved ? '-' + saved.id.slice(0, 8) : '') + '.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function Totals({ rows, saved }: { rows: Row[]; saved?: Snapshot }) {
  const t = summarize(rows);
  return (
    <div className="stack">
      <strong>Doanh thu đơn hoàn tất · {money(t.sales)}</strong>
      <div className="form-grid">
        {methods.map((m) => (
          <div key={m}>
            {labels[m]} · {money(t[m])}
            {saved && (
              <p>
                Thực thu {money(saved[m])} · Lệch {money(saved[m] - t[m])}
              </p>
            )}
          </div>
        ))}
      </div>
      <p>
        Hoàn {money(t.refund)} · Thu ròng {money(t.net)} · COD chưa khớp {money(t.pending)}
      </p>
      <small>
        {rows.length} dòng · {t.issues} dòng cần đối chiếu theo chứng từ nguồn
      </small>
    </div>
  );
}

export function ClosingPanel({
  openOrder,
  openLot,
  dirtyChanged,
}: {
  dirtyChanged: (dirty: boolean) => void;
  openLot: (code: string) => void;
  openOrder: (number: string) => void;
}) {
  const [day, setDay] = useState(() => dayVN()),
    [shift, setShift] = useState(''),
    [owner, setOwner] = useState('');
  const [report, setReport] = useState<Closing>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const [target, setTarget] = useState<Row>();
  const [query, setQuery] = useState(''),
    [issue, setIssue] = useState('');
  const [resetId, setResetId] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const draftKey = JSON.stringify([day, shift, target?.key]);
  const draft = drafts[draftKey];
  const dirty = Object.keys(drafts).length > 0;
  useUnsavedChanges(dirty);
  const filtered = !!(owner || query.trim() || issue);
  const rows = filterClosing(report?.rows || [], shift, owner, query, issue);
  const totals = summarize(rows);
  const scope = filterClosing(report?.rows || [], shift, owner);
  function resetFilters() {
    setIssue('');
    setQuery('');
    setOwner('');
    setTarget(undefined);
  }
  function remember(form: HTMLFormElement) {
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setDrafts({ ...drafts, [draftKey]: values });
    dirtyChanged(true);
  }
  function forget() {
    const next = { ...drafts };
    delete next[draftKey];
    setDrafts(next);
    dirtyChanged(Object.keys(next).length > 0);
  }
  function leave(fn: () => void) {
    if (!dirty || discardDraft()) {
      dirtyChanged(false);
      fn();
    }
  }

  const owners = new Map(report?.owners.map((o) => [o.id, o.name]));
  for (const r of report?.rows || []) if (r.follow) owners.set(r.follow.owner, r.follow.name);
  async function request(body?: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api<Closing>(body ? 'closing' : 'closing-preview', { day, ...body });
      setReport(result);
      setTarget(undefined);
      if (body) forget();
      if (body) setMessage(body.action === 'close' ? 'Đã lưu bản chốt và bàn giao.' : 'Đã ghi lịch sử theo dõi.');
      else {
        if (!result.rows.some((r) => r.shift === shift)) setShift('');
        resetFilters();
        if (dirty) setMessage('Đã tải lại. Kiểm tra số liệu mới trước khi lưu bản nháp.');
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const common = {
      reason: f.get('reason'),
      evidence: f.get('evidence'),
      owner: f.get('owner'),
      revision: report?.revision,
    };
    if (target) void request({ ...common, action: 'follow', key: target.key, done: f.get('done') === 'on' });
    else if (
      !filtered &&
      confirm('Lưu bản chốt ' + (shift || 'cả ngày') + ' và bàn giao? Các khoản còn treo vẫn được giữ.')
    )
      void request({
        ...common,
        action: 'close',
        shift,
        ...Object.fromEntries(methods.map((m) => [m, Number(f.get(m))])),
      });
  }
  return (
    <details
      className="panel"
      style={{ minWidth: 0, overflowWrap: 'anywhere' }}
      onToggle={(e) => {
        if (e.currentTarget.open && !report && !busy) void request();
      }}
    >
      <summary>Đối chiếu cuối ngày và bàn giao ca</summary>
      <div className="stack">
        <p>
          Giờ Việt Nam. Doanh thu theo ngày giao hoặc ngày tạo nếu chưa xếp lịch. Tiền theo ngày thu và ngày hoàn. COD
          chưa khớp đã nằm trong tiền thu nếu thu cùng ngày. Các việc cũ còn treo được đưa sang để theo dõi.
        </p>
        <div className="form-grid">
          <label>
            Ngày đối chiếu
            <input
              type="date"
              disabled={busy}
              max={dayVN()}
              value={day}
              onChange={(e) => {
                setDay(e.target.value);
                resetFilters();
                setShift('');
                setReport(undefined);
                setTarget(undefined);
                setMessage('');
                setError('');
              }}
            />
          </label>
          <button type="button" className="button outline small" disabled={!day || busy} onClick={() => void request()}>
            {busy ? 'Đang tải…' : 'Tải lại đối chiếu'}
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        {report && (
          <>
            <div className="form-grid">
              <label>
                Ca đối chiếu
                <select
                  value={shift}
                  disabled={busy}
                  onChange={(e) => {
                    setShift(e.target.value);
                    setIssue('');
                    setTarget(undefined);
                  }}
                >
                  <option value="">Cả ngày</option>
                  {[...new Set(report.rows.map((r) => r.shift))].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                Lọc người theo dõi
                <select
                  disabled={busy}
                  value={owner}
                  onChange={(e) => {
                    setOwner(e.target.value);
                    setIssue('');
                    setTarget(undefined);
                  }}
                >
                  <option value="">Tất cả</option>
                  <option value="unassigned">Chưa phân công</option>
                  {[...owners].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="form-grid">
              <label>
                Tìm chứng từ
                <input
                  type="search"
                  placeholder="Mã đơn, lô, người phụ trách…"
                  disabled={busy}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setTarget(undefined);
                  }}
                />
              </label>
              <label>
                Loại việc
                <select
                  value={issue}
                  disabled={busy}
                  onChange={(e) => {
                    setIssue(e.target.value);
                    setTarget(undefined);
                  }}
                >
                  <option value="">Mọi chứng từ</option>
                  <option value="open">Cần đối chiếu</option>
                  {[...new Set(scope.map((r) => r.issue).filter(Boolean))].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
            {filtered && (
              <button type="button" disabled={busy} className="text-link" onClick={resetFilters}>
                Bỏ lọc trong ca
              </button>
            )}
            {dirty && (
              <small role="status">
                Có bản nháp chưa lưu trong phiên này. Chọn lại đúng ngày, ca hoặc việc để tiếp tục.
              </small>
            )}
            <Totals rows={rows} />
            {rows.some((r) => r.issue) && (
              <div className="retail-actions">
                {[...new Set(rows.map((r) => r.issue).filter(Boolean))].map((issue) => (
                  <span className="badge" key={issue}>
                    {issue} · {rows.filter((r) => r.issue === issue).length}
                  </span>
                ))}
              </div>
            )}
            <button
              type="button"
              className="button outline small"
              disabled={!rows.length}
              onClick={() => void download(day, rows)}
            >
              Tải Excel đối chiếu
            </button>
            {!rows.length && <p>Không có chứng từ phù hợp.</p>}
            <div style={{ maxHeight: 420, overflow: 'auto' }}>
              {[...rows]
                .sort((a, b) => Number(!!b.issue) - Number(!!a.issue) || a.date.localeCompare(b.date))
                .map((r) => (
                  <details key={r.key}>
                    <summary>
                      {r.date} · {r.shift} · {r.code} ·{' '}
                      {r.issue || (r.kind === 'count' ? 'Kiểm khớp' : r.kind === 'waste' ? 'Hao hụt' : 'Đơn hàng')}{' '}
                      {r.follow && ' · ' + r.follow.name + (r.follow.done ? ' · Đã ghi xử lý' : '')}
                    </summary>
                    {r.kind === 'order' ? (
                      <>
                        <p>
                          {r.method && r.method in labels ? labels[r.method as keyof typeof labels] : ''} · Giá trị{' '}
                          {money(r.total || 0)} · Thu {money((r.cash || 0) + (r.bank || 0) + (r.cod || 0))} · Hoàn{' '}
                          {money(r.refund || 0)} · COD treo {money(r.pending || 0)}
                        </p>
                        <button type="button" className="text-link" onClick={() => leave(() => openOrder(r.code))}>
                          Mở đơn {r.code}
                        </button>
                      </>
                    ) : (
                      <p>
                        {r.scope} · {r.product || r.material} ·{' '}
                        {r.kind === 'count'
                          ? 'Sổ ' + r.balance + ' · Kiểm ' + r.actual + ' · Lệch ' + r.delta + ' · ' + r.by
                          : 'Loại bỏ ' + r.waste}{' '}
                        · {vnStamp(r.at)}{' '}
                        <button type="button" className="text-link" onClick={() => leave(() => openLot(r.code))}>
                          Mở lô {r.code}
                        </button>
                      </p>
                    )}
                    {r.follow && (
                      <p>
                        {r.follow.reason} · {r.follow.evidence}
                      </p>
                    )}
                    {r.issue && (
                      <button
                        type="button"
                        className="button outline small"
                        disabled={busy}
                        onClick={() => setTarget(r)}
                      >
                        Theo dõi {r.code}
                      </button>
                    )}
                  </details>
                ))}
            </div>
            {target || (!filtered && rows.length) ? (
              <form
                key={report.revision + draftKey + resetId}
                onChange={(e) => remember(e.currentTarget)}
                onSubmit={submit}
                className="stack"
              >
                <strong>
                  {target ? 'Theo dõi ' + target.code + ' · ' + target.issue : 'Chốt ' + (shift || 'cả ngày')}
                </strong>
                {!target && (
                  <>
                    <small>
                      Nhập thực thu trước hoàn. Đơn không có ca thuộc nhóm Chưa xếp ca. Không cộng bản chốt ngày với các
                      bản chốt ca.
                    </small>
                    <div className="form-grid">
                      {methods.map((m) => (
                        <label key={m}>
                          Thực thu {labels[m]}
                          <input
                            aria-label={'Thực thu ' + labels[m]}
                            disabled={busy}
                            defaultValue={draft?.[m]}
                            required
                            type="number"
                            min={0}
                            max={1e15}
                            name={m}
                          />
                          <small>
                            Sổ {money(totals[m])}
                            {draft?.[m] && ' · Lệch ' + money(Number(draft[m]) - totals[m])}
                          </small>
                        </label>
                      ))}
                    </div>
                  </>
                )}
                <label>
                  {target ? 'Giao người theo dõi' : 'Người nhận bàn giao'}
                  <select
                    disabled={busy}
                    name="owner"
                    required
                    defaultValue={draft?.owner ?? target?.follow?.owner ?? ''}
                  >
                    <option value="">Chọn người phụ trách</option>
                    {report.owners.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Lý do hoặc nội dung bàn giao
                  <textarea disabled={busy} defaultValue={draft?.reason} name="reason" required maxLength={500} />
                </label>
                <label>
                  Bằng chứng hoặc mã chứng từ
                  <input disabled={busy} defaultValue={draft?.evidence} name="evidence" maxLength={500} />
                </label>
                {target && (
                  <>
                    <label>
                      <input disabled={busy} defaultChecked={draft?.done === 'on'} type="checkbox" name="done" />
                      Đã xử lý, bắt buộc có bằng chứng
                    </label>
                    <button type="button" disabled={busy} className="text-link" onClick={() => setTarget(undefined)}>
                      Quay lại chốt ca
                    </button>
                  </>
                )}
                {draft && (
                  <button
                    className="text-link"
                    disabled={busy}
                    type="button"
                    onClick={() => {
                      if (confirm('Bỏ bản nháp đang mở?')) {
                        setResetId((n) => n + 1);
                        forget();
                      }
                    }}
                  >
                    Bỏ bản nháp này
                  </button>
                )}
                <small>Chỉ ghi nhận đối chiếu. Tồn, trạng thái đơn và thanh toán giữ nguyên.</small>
                <button className="button small" disabled={busy}>
                  {target ? 'Lưu theo dõi' : 'Chốt và bàn giao'}
                </button>
              </form>
            ) : filtered ? (
              <p>Bỏ lọc trong ca để chốt đủ chứng từ.</p>
            ) : null}
            <details>
              <summary>Lịch sử bàn giao · {report.history.length}</summary>
              {[...report.history].reverse().map((h) => (
                <details key={h.id}>
                  <summary>
                    {vnStamp(h.at)} · {h.shift || 'Cả ngày'} · {h.by} → {h.name}
                  </summary>
                  <p>
                    {h.reason} · {h.evidence}
                  </p>
                  <Totals rows={h.rows} saved={h} />
                  <button className="text-link" type="button" onClick={() => void download(day, h.rows, h)}>
                    Tải bản chốt
                  </button>
                </details>
              ))}
            </details>
            <details>
              <summary>Lịch sử xử lý · {report.events.length}</summary>
              {[...report.events].reverse().map((e) => (
                <p key={e.id}>
                  {vnStamp(e.at)} · {e.shift} · {e.code} · {e.issue} · {e.by} → {e.name} ·{' '}
                  {e.done ? 'Đã xử lý' : 'Theo dõi'} · {e.reason} · {e.evidence}
                </p>
              ))}
            </details>
          </>
        )}
      </div>
    </details>
  );
}
