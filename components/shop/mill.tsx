'use client';
import { useState } from 'react';
import { expiryBand, lotSummary, demand, shortage, type Mill } from '../../lib/shop/mill';
import type { RetailData } from '../../lib/shop/retail';
import type { ShopState } from '../../lib/shop/types';
import { money } from './context';
const labels: Record<string, string> = {
  material: 'Nguyên liệu và bao bì',
  receive: 'Nhập nguyên liệu',
  recipe: 'Phiên bản công thức',
  plan: 'Lưu dự tính',
  batch: 'Chốt mẻ',
  opening: 'Lô đầu kỳ',
  activate: 'Bật quản lý lô',
  adjust: 'Điều chỉnh lô',
};
export function MillPanel({
  focusCode,
  data,
  role,
  busy,
  run,
}: {
  focusCode?: string;
  data: RetailData & { mill?: Mill; shipping: ShopState['shipping'] };
  role: string;
  busy: boolean;
  run: (path: string, b: unknown) => void;
}) {
  const [band, setBand] = useState(''),
    [scope, setScope] = useState('');
  const m = data.mill;
  const manage = ['owner', 'manager'].includes(role);
  const actions = Object.keys(labels).filter(
    (k) =>
      role === 'owner' ||
      (manage && !['opening', 'activate'].includes(k)) ||
      (role === 'warehouse' && ['material', 'receive'].includes(k)) ||
      (role === 'production' && ['plan', 'batch'].includes(k)),
  );
  const [kind, setKind] = useState(actions[0] || ''),
    [rid, setRecipe] = useState(''),
    [pid, setProduct] = useState(''),
    [lot, setLot] = useState(''),
    [times, setTimes] = useState(1);
  if (!m) return <p>Chưa có dữ liệu.</p>;
  const recipe = m.recipes.find((r) => r.code === rid) || m.recipes[0];
  const product = data.products.find((p) => p.id === pid) || data.products[0];
  const selected = m.lots.find((l) => l.code === lot) || m.lots[0];
  const name = (id?: string) =>
    data.products.find((p) => p.id === id)?.name || m.materials.find((x) => x.code === id)?.name || id;
  const unit = (id?: string) =>
    m.materials.find((x) => x.code === id)?.unit || data.products.find((p) => p.id === id)?.unit;
  const opening = m.lots
    .filter((l) => l.product === product?.id && l.live && l.expiry >= m.today)
    .reduce((n, l) => n + l.remaining, 0);
  const held = data.orders
    .filter((o) => !['completed', 'cancelled'].includes(o.status))
    .flatMap((o) => o.items)
    .filter((i) => i.id === product?.id)
    .reduce((n, i) => n + i.quantity, 0);
  const field = (key: string, title: string, type = 'text', value?: number) => (
    <label>
      {title}
      <input
        name={key}
        type={type}
        required
        min={type === 'number' ? 0 : undefined}
        step={key === 'qty' && kind === 'receive' ? '0.001' : undefined}
        defaultValue={value}
      />
    </label>
  );
  const units = kind === 'receive' ? ['g', 'kg', 'ml', 'l', 'chiếc'] : ['g', 'ml', 'chiếc'];
  const inputRows = m.materials.filter((x) => kind === 'recipe' || recipe?.inputs[x.code]);
  const pickRecipe = (
    <label>
      Công thức đã lưu
      <select value={recipe?.code || ''} required onChange={(e) => setRecipe(e.target.value)}>
        {m.recipes.map((r) => (
          <option key={r.code} value={r.code}>
            {r.code} · {name(r.product)} · {r.variant} · {r.yield} mỗi mẻ
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="retail">
      <section className="panel stack">
        <h2>Dự tính nguyên liệu</h2>
        {recipe ? (
          <>
            {pickRecipe}
            <label>
              Số mẻ
              <input
                type="number"
                min="1"
                max="1000"
                value={times}
                onChange={(e) => setTimes(Math.min(1000, Math.max(1, Math.floor(Number(e.target.value)))))}
              />
            </label>
            <b>Dự kiến {times * recipe.yield} thành phẩm</b>
            {Object.entries(recipe.inputs).map(([id, n]) => {
              const a = shortage(m, id, n * times);
              return (
                <p key={id}>
                  {name(id)} ({unit(id)}) · Cần {n * times} · Còn hạn {a.available} · Thiếu {a.missing}
                </p>
              );
            })}
            {['owner', 'manager', 'production'].includes(role) && (
              <>
                <h3>Nhu cầu theo ca</h3>
                <small>
                  Tính chung theo sản phẩm. Món chưa bật lô dùng lượng thành phẩm thử còn hạn, món đã bật dùng lô giữ
                  cho từng đơn.
                </small>
                {demand(m, data.orders, recipe.product, data.shipping.slots).map((s) => (
                  <p key={s.key}>
                    {s.label} · Chưa xong {s.need} · Đã phân {s.covered} · Thiếu {s.missing}
                  </p>
                ))}
              </>
            )}
          </>
        ) : (
          <p>Quản lý cần tạo nguyên liệu và công thức đầu tiên.</p>
        )}
      </section>
      {kind && (
        <section className="panel stack">
          <div className="retail-actions">
            {actions.map((k) => (
              <button className={'button small ' + (kind === k ? '' : 'outline')} key={k} onClick={() => setKind(k)}>
                {labels[k]}
              </button>
            ))}
          </div>
          <form
            className="stack"
            key={JSON.stringify([kind, m.log.length, recipe?.code, selected?.revision, product?.id, times])}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const b: Record<string, unknown> = { kind };
              for (const [key, value] of f)
                if (!key.startsWith('use:'))
                  b[key] = ['qty', 'cost', 'waste', 'yield'].includes(key) ? Number(value) : value;
              if (['recipe', 'batch'].includes(kind))
                b.inputs = Object.fromEntries(
                  inputRows.map((x) => [x.code, Number(f.get('use:' + x.code))]).filter(([, n]) => Number(n) > 0),
                );
              if (kind === 'plan') {
                b.recipe = recipe?.code;
                b.qty = times;
              }
              if (kind === 'batch') b.recipe = recipe?.code;
              if (kind === 'activate') b.revision = product?.productRevision;
              if (kind === 'adjust') b.revision = selected?.revision;
              if (confirm('Xác nhận ' + labels[kind].toLowerCase() + ' · ' + b.code + '?')) run('mill', b);
            }}
          >
            <h2>{labels[kind]}</h2>
            <label>
              Mã duy nhất
              <input name="code" required pattern="[A-Za-z0-9][A-Za-z0-9._\-]{0,49}" placeholder="Ví dụ ME-001" />
            </label>
            {kind === 'plan' && (
              <p>
                {recipe?.code} · {times} mẻ theo dự tính ở trên. Không trừ kho.
              </p>
            )}
            {kind === 'material' && field('name', 'Tên nguyên liệu hoặc bao bì')}
            {kind === 'receive' && (
              <label>
                Nguyên liệu
                <select name="material" required>
                  {m.materials.map((x) => (
                    <option key={x.code} value={x.code}>
                      {x.name} ({x.unit})
                    </option>
                  ))}
                </select>
              </label>
            )}
            {['material', 'receive'].includes(kind) && (
              <label>
                Đơn vị
                <select name="unit">
                  {units.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </label>
            )}
            {['recipe', 'opening', 'activate'].includes(kind) && (
              <label>
                Sản phẩm
                <select required name="product" value={product?.id || ''} onChange={(e) => setProduct(e.target.value)}>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.unit}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind === 'recipe' && (
              <>
                {field('yield', 'Sản lượng chuẩn mỗi mẻ', 'number')}
                <label>
                  Quy cách hoặc tùy chọn
                  <input name="variant" maxLength={100} />
                </label>
              </>
            )}
            {kind === 'batch' && (
              <>
                {pickRecipe}
                <p className="notice">
                  {m.active[recipe?.product] ? 'Mẻ chính thức cộng tồn bán.' : 'Mẻ thử không cộng tồn bán.'} Cả hai đều
                  trừ nguyên liệu. Số thực xuất gợi ý theo {times} mẻ.
                </p>
              </>
            )}
            {['recipe', 'batch'].includes(kind) &&
              inputRows.map((x) => (
                <label key={x.code}>
                  {x.name} ({x.unit}) · {kind === 'batch' ? 'Thực xuất' : 'Định mức'}
                  <input
                    type="number"
                    name={'use:' + x.code}
                    min={kind === 'batch' ? 1 : 0}
                    required
                    defaultValue={kind === 'batch' ? recipe.inputs[x.code] * times : 0}
                  />
                </label>
              ))}
            {kind === 'activate' && (
              <p className="notice">
                Tồn vật lý dự kiến {(product?.stock || 0) + held} · Tồn bán {product?.stock} · Đơn đang giữ {held} · Lô
                đầu kỳ {opening} · Chênh lệch {opening - (product?.stock || 0)}. Chỉ bật sau khi kiểm kê và xử lý hết
                đơn đang giữ. Không thể tắt trực tiếp.
              </p>
            )}
            {kind === 'adjust' && (
              <label>
                Lô
                <select required name="lot" value={selected?.code || ''} onChange={(e) => setLot(e.target.value)}>
                  {m.lots.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} · {name(l.product || l.material)} · còn {l.remaining}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!['material', 'recipe'].includes(kind) &&
              field(
                'qty',
                kind === 'batch' ? 'Sản lượng đạt' : kind === 'adjust' ? 'Tồn khả dụng sau điều chỉnh' : 'Số lượng',
                'number',
                kind === 'batch' && recipe ? recipe.yield * times : undefined,
              )}
            {kind === 'batch' && field('waste', 'Số lượng loại bỏ', 'number', 0)}
            {['receive', 'opening'].includes(kind) && field('cost', 'Tổng giá vốn lô (đồng)', 'number')}
            {['receive', 'opening', 'batch'].includes(kind) && field('expiry', 'Hạn dùng', 'date')}
            {['activate', 'adjust', 'batch'].includes(kind) && (
              <label>
                Lý do / ghi chú
                <input name="reason" required={kind !== 'batch'} maxLength={500} />
              </label>
            )}
            <button className="button small" disabled={busy}>
              Ghi phiếu
            </button>
          </form>
        </section>
      )}
      <section className="panel stack">
        <h2>Sổ lô và truy xuất</h2>
        <p>Mốc {m.today} · Giờ Việt Nam. Tải lại sau nửa đêm để cập nhật hạn.</p>
        <div className="form-grid">
          <label>
            Hạn lô
            <select value={band} onChange={(e) => setBand(e.target.value)}>
              <option value="">Tất cả hạn</option>
              {['Quá hạn', 'Hết hạn hôm nay', 'Hết hạn ngày mai', 'Còn hạn dài hơn'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Nhóm lô
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="">Tất cả nhóm</option>
              {['Nguyên liệu', 'Thử', 'Đầu kỳ', 'Chính thức'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </div>
        <small>
          Đối chiếu lượng còn trên sổ sau giữ hàng, gồm cả hàng quá hạn phải tách riêng. Khi kiểm thực tế, loại phần đã
          dành cho đơn. Lô cũ dùng số dư đầu tiên ghi nhận từ khi nâng cấp.
        </small>
        {[...m.lots]
          .reverse()
          .filter(
            (l) =>
              (!focusCode || l.code === focusCode) &&
              (!band || expiryBand(l.expiry, m.today) === band) &&
              (!scope ||
                scope ===
                  (l.material ? 'Nguyên liệu' : !l.live ? 'Thử' : m.active[l.product!] ? 'Chính thức' : 'Đầu kỳ')),
          )
          .map((l) => (
            <details key={l.code} open={focusCode === l.code}>
              <summary>
                <b>
                  {l.code} · {name(l.product || l.material)}
                </b>{' '}
                · {l.remaining}/{l.qty} {unit(l.material || l.product)} ·{' '}
                {l.expiry < m.today ? 'Đã hết hạn' : 'HSD ' + l.expiry}{' '}
                {l.product && (l.live ? (m.active[l.product] ? '· Chính thức' : '· Đầu kỳ') : '· Thử')}·{' '}
                {expiryBand(l.expiry, m.today)}{' '}
                {l.counts?.some((c) => c.amount !== c.balance) && ' · Có chênh lệch đã ghi'}
              </summary>
              {(() => {
                const r = lotSummary(l);
                return (
                  <div className="stack">
                    <b>Từ lần kiểm gần nhất</b>
                    <p>
                      Đầu {r.opening} · Nhập {r.received} · Xuất {r.issued} · Hoàn {r.returned} · Điều chỉnh {r.adjust}{' '}
                      · Cuối {r.closing} · Lệch sổ {r.difference}
                    </p>
                    {['owner', 'manager', 'warehouse'].includes(role) && (
                      <form
                        key={l.revision}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const amount = Number(new FormData(e.currentTarget).get('count'));
                          if (confirm('Ghi kiểm ' + l.code + ' · Lệch ' + (amount - l.remaining) + ' · Không sửa tồn?'))
                            run('lot-count', {
                              code: l.code,
                              revision: l.revision,
                              shift: new FormData(e.currentTarget).get('shift'),
                              amount,
                            });
                        }}
                      >
                        <label>
                          Tên ca (nếu có)
                          <input name="shift" maxLength={80} placeholder="Ví dụ ca sáng" />
                        </label>
                        <label>
                          Số kiểm thực tế
                          <input name="count" type="number" min="0" required />
                        </label>
                        <button disabled={busy} className="button small">
                          Ghi kiểm cuối ca
                        </button>
                      </form>
                    )}
                    {[...(l.counts || [])].reverse().map((c, i) => (
                      <p key={i}>
                        {new Date(c.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} · {c.by} ·{' '}
                        {c.shift || 'Không ghi ca'} · Sổ {c.balance} · Kiểm {c.amount} · Lệch {c.amount - c.balance}
                        {(() => {
                          const saved = lotSummary(l, l.counts!.length - i - 1);
                          return (
                            <small>
                              {' '}
                              · Đầu {saved.opening} · Nhập {saved.received} · Xuất {saved.issued} · Hoàn{' '}
                              {saved.returned} · Điều chỉnh {saved.adjust} · Cuối {saved.closing}
                            </small>
                          );
                        })()}
                      </p>
                    ))}
                  </div>
                );
              })()}
              <p>
                Công thức {l.recipe || '—'} · Loại bỏ {l.waste || 0} · Nguyên liệu{' '}
                {l.used?.map((x) => x.code + ' × ' + x.qty).join(', ') || '—'}
              </p>
              {l.cost != null && (
                <p>
                  Tổng vốn {money(l.cost)} · {l.qty ? money(l.cost / l.qty) + ' mỗi đơn vị' : 'Hao hụt toàn bộ'}
                </p>
              )}
              {data.orders
                .filter((o) => o.ops?.lots?.some((x) => x.code === l.code))
                .map((o) => (
                  <p key={o.id}>
                    {o.number} · {o.status}
                  </p>
                ))}
            </details>
          ))}
      </section>
      <section className="panel">
        <h2>Lịch sử ghi sổ</h2>
        {m.log.map((x) => (
          <p key={x.code}>
            {x.at.slice(0, 10)} · {x.by} · {labels[x.kind]} · {x.code} {x.lot && x.lot + ' ' + x.old + ' → ' + x.qty}{' '}
            {x.reason}
            {x.kind === 'plan' && (
              <button
                className="button small outline"
                onClick={() => {
                  setRecipe(x.recipe || '');
                  setTimes(x.qty || 1);
                  window.scrollTo({ top: 0 });
                }}
              >
                Xem lại {x.recipe} · {x.qty} mẻ
              </button>
            )}
          </p>
        ))}
      </section>
    </div>
  );
}
