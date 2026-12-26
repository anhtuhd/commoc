'use client';
import { useState, useRef } from 'react';
import type { Brand, ShopState } from '../../lib/shop/types';
import { reorder, channels, customers, type RetailData, type Sale } from '../../lib/shop/retail';
import { itemPrice, type CartItem } from '../../lib/shop/product-options';
import { api, money, errorMessage } from './context';
import { statusLabels, useDelivery } from './checkout';
import { bankQr } from '../../lib/shop/payment';

type Props = { data: RetailData & { brand: Brand; shipping: ShopState['shipping'] }; reload: () => Promise<void> };
type Price = Pick<Sale, 'subtotal' | 'total' | 'discount' | 'shipping' | 'items'> & { quoteRevision: string };
export function Receipt({ order: o }: { order: Sale }) {
  const qr = bankQr(o);
  return (
    <div className="receipt">
      <h2>
        {o.brand.name} · {o.number}
      </h2>
      <p>
        {new Date(o.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} · {o.customer.name} ·{' '}
        {o.customer.phone}
      </p>
      {o.items.map((i, n) => (
        <p key={n}>
          {i.quantity} × {i.name} {i.options?.map((x) => x.name).join(', ')} · {money(i.price * i.quantity)} {i.note}
        </p>
      ))}
      <p>
        Tiền hàng {money(o.subtotal)} · Giao {money(o.shipping)} · Giảm {money(o.discount)}
      </p>
      <strong>
        Tổng {money(o.total)} · {statusLabels[o.paymentStatus]}
      </strong>
      {o.payment === 'bank' && o.paymentStatus === 'unpaid' && o.status !== 'cancelled' && (
        <p>
          {o.brand.bankName} · {o.brand.bankAccount} · {o.brand.bankHolder} · Nội dung {o.paymentCode}{' '}
          {qr && (
            <a className="text-link" href={qr} target="_blank" rel="noreferrer">
              Mở VietQR
            </a>
          )}
        </p>
      )}
      <p>
        <button
          type="button"
          className="button outline small"
          onClick={(e) => {
            const el = e.currentTarget.closest('.receipt');
            el?.classList.add('receipt-print');
            window.print();
            el?.classList.remove('receipt-print');
          }}
        >
          In phiếu bán hàng
        </button>
      </p>
    </div>
  );
}
export type Gift = {
  id: string;
  version: number;
  expires: string;
  boxes: number;
  pack: string;
  card: string;
  approvedBy?: string;
  by: string;
  number?: string;
  price: Price;
  preliminary?: boolean;
  cart: {
    items: CartItem[];
    channel: string;
    fee: number;
    coupon?: string;
    manualDiscount: number;
    customer: Sale['customer'];
    payment: string;
    delivery?: { date: string; slot: string };
  };
};
export type RequestGift = import('../../lib/shop/types').Inquiry & {
  blocker?: import('../../lib/shop/followup').Blocker;
  gifts?: Gift[];
};
export function POS({
  data,
  reload,
  old,
  gift,
  done,
  settings,
  sourceGift,
}: Props & { settings?: () => void; sourceGift?: Gift; old?: Sale; gift?: RequestGift; done: () => void }) {
  const prior = sourceGift?.cart;
  const [boxes, setBoxes] = useState(sourceGift?.boxes || gift?.quantity || 1);
  const [slot, setSlot] = useState('');
  const original = old || sourceGift?.price;
  const copy = original ? reorder(original, data.products) : undefined;
  const first = data.products.find((p) => p.id === gift?.productId && p.active && p.mode === 'fixed');
  const ship = !!gift || !!(old && old.customer.region !== 'counter');

  const [items, setItems] = useState<CartItem[]>(
    copy?.items || (first ? [{ id: first.id, quantity: gift?.quantity || 1 }] : []),
  );
  const [channel, setChannel] = useState(prior?.channel || (ship ? 'phone' : 'counter')),
    [payment, setPayment] = useState(
      prior?.payment === 'bank' && data.brand.bankAccount ? 'bank' : ship ? 'cod' : 'cash',
    );
  const [customer, setCustomer] = useState({
    name: prior?.customer.name || gift?.name || old?.customer.name || '',
    phone: prior?.customer.phone || gift?.phone || old?.customer.phone || '',
    address: prior?.customer.address || (ship ? old?.customer.address || '' : ''),
    note: '',
  });
  const [query, setQuery] = useState(''),
    [lookup, setLookup] = useState('');
  const [pending, setPending] = useState(false),
    [error, setError] = useState('');
  const [quote, setQuote] = useState<Price>(),
    [receipt, setReceipt] = useState<Sale>();
  const key = useRef(''),
    lock = useRef(false);
  const counter = channel === 'counter';
  const scheduled = !counter && !!data.shipping.scheduleEnabled;
  const { options, deliveryError, loadDelivery, deliveryLoading } = useDelivery(scheduled);
  const matches = lookup
    ? customers(data.orders)
        .filter((c) => (c.name + ' ' + c.phone).toLowerCase().includes(lookup.toLowerCase()))
        .slice(0, 6)
    : [];
  function change(index: number, patch: Partial<CartItem>) {
    setItems(items.map((item, n) => (n === index ? { ...item, ...patch } : item)));
  }
  async function submit(f: FormData) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError('');
    const payload = {
      customer,
      channel,
      payment,
      items,
      delivery: scheduled ? options.find((d) => d.date + ' ' + d.slot === f.get('delivery')) : undefined,
      coupon: f.get('coupon'),
      manualDiscount: Number(f.get('discount')),
      fee: counter ? 0 : Number(f.get('fee')),
    };
    try {
      if (!quote) {
        setQuote(await api<Price>('pos-quote', payload));
        return;
      }
      if (gift) {
        await api('gift', {
          ...payload,
          quoteRevision: quote.quoteRevision,
          inquiry: gift.id,
          preliminary: !payload.delivery,
          previous: gift.gifts?.[0]?.id,
          boxes: Number(f.get('boxes')),
          pack: f.get('pack'),
          card: f.get('card'),
          expires: f.get('expires'),
        });
        await reload();
        done();
        return;
      }
      key.current ||= crypto.randomUUID();
      const sale = await api<Sale>('pos-order', { ...payload, key: key.current, quoteRevision: quote.quoteRevision });
      setReceipt(sale);
      await reload().catch(() => setError('Đã tạo đơn. Hãy tải lại trước khi bán tiếp để cập nhật tồn kho.'));
    } catch (e) {
      setError(errorMessage(e));
      if ((e as { code?: string }).code === 'quote_changed') setQuote(undefined);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  if (receipt)
    return (
      <section className="panel stack">
        <h2>Đã tạo đơn</h2>
        <Receipt order={data.orders.find((o) => o.id === receipt.id) || receipt} />
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <button
            className="button small"
            disabled={pending}
            onClick={() => {
              if (old) {
                done();
                return;
              }
              key.current = '';
              setReceipt(undefined);
              setItems([]);
              setQuote(undefined);
              setCustomer({ name: '', address: '', phone: '', note: '' });
              setLookup('');
              setQuery('');
              setPayment('cash');
              setChannel('counter');
            }}
          >
            Bán đơn tiếp theo
          </button>
        )}
      </section>
    );
  return (
    <form
      className="retail"
      onChange={() => setQuote(undefined)}
      onSubmit={(e) => {
        e.preventDefault();
        void submit(new FormData(e.currentTarget));
      }}
    >
      {old && (
        <div className="notice">
          <b>Đặt lại từ {old.number} · Kiểm tra món, địa chỉ, phí và thanh toán trước khi xác nhận.</b>
          {copy?.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
        </div>
      )}
      {gift && (
        <section className="panel stack">
          <h2>Báo giá quà tặng · {gift.name}</h2>
          {copy?.warnings.map((w, i) => (
            <p key={i} className="notice">
              {w}
            </p>
          ))}
          <p>
            {gift.message}
            {gift.productId && !first && ' · Chọn các món có giá niêm yết bên dưới để tạo combo theo yêu cầu.'}
          </p>
          {sourceGift && (
            <p>
              Sao chép V{sourceGift.version} · Kiểm tra lại món, giá, ưu đãi và chọn lại ca. Bản mới thay thế bản trước
              và cần duyệt lại.
            </p>
          )}
          {!scheduled || !data.shipping.slots?.length || (!deliveryLoading && !deliveryError && !options.length) ? (
            <div className="notice">
              {!scheduled
                ? 'Lịch giao đang tắt. '
                : !data.shipping.slots?.length
                  ? 'Chưa có khung giao. '
                  : 'Không còn ca khả dụng. Các ca đã đầy hoặc quá giờ chốt. '}
              {settings ? (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    if (confirm('Rời báo giá chưa lưu để mở cài đặt giao hàng?')) settings();
                  }}
                >
                  Cài đặt giao hàng
                </button>
              ) : (
                'Liên hệ quản lý để cấu hình lịch.'
              )}
            </div>
          ) : null}
          {!slot && <p>Ước tính sơ bộ chưa xác nhận giao. Cần lập phiên bản có ca trước khi duyệt.</p>}
          <label>
            Số hộp
            <input
              name="boxes"
              type="number"
              min="1"
              max="10000"
              defaultValue={boxes}
              onChange={(e) => {
                setBoxes(Number(e.target.value));
                setSlot('');
              }}
              required
            />
          </label>
          <label>
            Quy cách đóng gói
            <input name="pack" defaultValue={sourceGift?.pack} required maxLength={150} />
          </label>
          <label>
            Nội dung thiệp
            <textarea name="card" defaultValue={sourceGift?.card} maxLength={300} />
          </label>
          <label>
            Hiệu lực đến hết ngày
            <input type="date" name="expires" required />
          </label>
          <small>Giá tính theo số món bên dưới. Số hộp chỉ dùng để đóng gói. Lưu nháp chưa giữ kho hoặc ca giao.</small>
        </section>
      )}
      <fieldset className="editor-fields" disabled={pending}>
        <div className="retail-grid">
          <section className="panel stack">
            <h2>Khách hàng</h2>
            <label>
              Tìm khách cũ
              <input
                type="search"
                placeholder="Tên hoặc số điện thoại"
                value={lookup}
                onChange={(e) => setLookup(e.target.value)}
              />
            </label>
            {matches.map((c) => (
              <button
                className="text-link"
                type="button"
                key={c.phone}
                onClick={() => {
                  setCustomer({ name: c.name, phone: c.phone, address: c.addresses[0] || '', note: '' });
                  setLookup('');
                  setQuote(undefined);
                }}
              >
                {c.name} · {c.phone}
              </button>
            ))}
            <label>
              Kênh bán
              <select
                value={channel}
                onChange={(e) => {
                  setChannel(e.target.value);
                  setPayment(e.target.value === 'counter' ? 'cash' : 'cod');
                }}
              >
                {Object.entries(channels)
                  .filter(([k]) => !gift || k !== 'counter')
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Tên khách
              <input
                required
                minLength={2}
                maxLength={100}
                value={customer.name}
                onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
              />
            </label>
            <label>
              Điện thoại khách
              <input
                type="tel"
                required
                pattern="0[0-9]{9}"
                value={customer.phone}
                onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
              />
            </label>
            {!counter && (
              <>
                <label>
                  Địa chỉ giao tại Hà Nội
                  <input
                    required
                    minLength={8}
                    maxLength={300}
                    value={customer.address}
                    onChange={(e) => setCustomer({ ...customer, address: e.target.value })}
                  />
                </label>
                <label>
                  Phí giao thu khách
                  <input
                    name="fee"
                    type="number"
                    required
                    min={0}
                    max={10000000}
                    defaultValue={prior?.fee ?? data.shipping.fee}
                  />
                </label>
              </>
            )}
            {scheduled && (
              <label>
                Khung giao
                <select name="delivery" required={!gift} value={slot} onChange={(e) => setSlot(e.target.value)}>
                  <option value="">{gift ? 'Chưa chọn · Chỉ lưu sơ bộ' : 'Chọn khung giờ'}</option>
                  {options.map((d) => (
                    <option
                      key={d.date + d.slot}
                      value={d.date + ' ' + d.slot}
                      disabled={!!gift && d.boxesLeft != null && d.boxesLeft < boxes}
                    >
                      {d.date + ' ' + d.slot} · Còn {d.remaining} đơn{' '}
                      {gift && ' · ' + (d.boxesLeft == null ? 'Không giới hạn hộp' : d.boxesLeft + ' hộp')}
                    </option>
                  ))}
                </select>
                {gift && options.some((d) => d.boxesLeft != null && d.boxesLeft < boxes) && (
                  <small>
                    {(() => {
                      const d = [...options]
                        .sort(
                          (a, b) =>
                            a.date.localeCompare(b.date) ||
                            (data.shipping.slots?.find((s) => s.label === a.slot)?.start || '').localeCompare(
                              data.shipping.slots?.find((s) => s.label === b.slot)?.start || '',
                            ),
                        )
                        .find((d) => d.boxesLeft == null || d.boxesLeft >= boxes);
                      return d
                        ? 'Ca đủ chỗ gần nhất · ' + d.date + ' ' + d.slot
                        : 'Không có ca đủ số hộp. Có thể lưu sơ bộ.';
                    })()}
                  </small>
                )}
                {deliveryError && (
                  <button type="button" onClick={loadDelivery}>
                    {deliveryError} · Thử lại
                  </button>
                )}
              </label>
            )}
            <label>
              Ghi chú đơn
              <textarea
                maxLength={1000}
                value={customer.note}
                onChange={(e) => setCustomer({ ...customer, note: e.target.value })}
              />
            </label>
          </section>
          <section className="panel stack">
            <h2>Chọn món</h2>
            <label>
              Tìm sản phẩm
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tên hoặc SKU"
              />
            </label>
            <div className="retail-picks">
              {data.products
                .filter(
                  (p) =>
                    p.active &&
                    p.mode === 'fixed' &&
                    (p.name + ' ' + p.sku).toLowerCase().includes(query.toLowerCase()),
                )
                .map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    disabled={!p.stock}
                    onClick={() => {
                      setItems([...items, { id: p.id, quantity: 1 }]);
                      setQuote(undefined);
                    }}
                  >
                    + {p.name} · {money(p.price)} · Còn {p.stock}
                  </button>
                ))}
            </div>
            {items.map((i, n) => {
              const p = data.products.find((x) => x.id === i.id);
              const ids = i.optionIds || [];
              return (
                <div key={n} className="stack">
                  <div className="retail-row">
                    <b>
                      {p?.name || 'Món đã gỡ'} · {money(itemPrice(p, i) * i.quantity)}
                    </b>
                    <input
                      type="number"
                      required
                      min={1}
                      max={99}
                      value={i.quantity}
                      aria-label="Số lượng"
                      onChange={(e) => change(n, { quantity: Number(e.target.value) })}
                    />
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => {
                        setItems(items.filter((_, index) => index !== n));
                        setQuote(undefined);
                      }}
                    >
                      Bỏ
                    </button>
                  </div>
                  {p?.optionGroups
                    ?.filter((g) => g.active)
                    .map((g) => (
                      <fieldset key={g.id}>
                        <legend>
                          {g.name} · Chọn {g.min}–{g.max}
                        </legend>
                        {g.choices
                          .filter((c) => c.active)
                          .map((c) => (
                            <label key={c.id} className="option-choice">
                              <input
                                type="checkbox"
                                checked={ids.includes(c.id)}
                                onChange={(e) => {
                                  const rest = ids.filter(
                                    (x) => x !== c.id && (g.max !== 1 || !g.choices.some((a) => a.id === x)),
                                  );
                                  change(n, { optionIds: e.target.checked ? [...rest, c.id] : rest });
                                }}
                              />
                              {c.name} · {money(c.priceDelta)}
                            </label>
                          ))}
                      </fieldset>
                    ))}
                  {p?.noteEnabled && (
                    <label>
                      Ghi chú món
                      <small>Phiếu bếp sẽ in nội dung này. Không ghi thông tin liên hệ của khách.</small>
                      <input
                        maxLength={500}
                        value={i.note || ''}
                        onChange={(e) => change(n, { note: e.target.value })}
                      />
                    </label>
                  )}
                </div>
              );
            })}
            <label>
              Mã ưu đãi
              <input name="coupon" defaultValue={prior?.coupon} />
            </label>
            <label>
              Giảm thêm (đồng)
              <input type="number" name="discount" min={0} required defaultValue={prior?.manualDiscount ?? 0} />
            </label>
            <label>
              Hình thức thanh toán
              <select value={payment} onChange={(e) => setPayment(e.target.value)}>
                {counter ? (
                  <option value="cash">Đã thu tiền mặt tại quầy</option>
                ) : (
                  <option value="cod">Thu khi giao (COD)</option>
                )}
                {data.brand.bankAccount && data.brand.bankHolder && data.brand.bankName && (
                  <option value="bank">Chuyển khoản chờ đối soát</option>
                )}
              </select>
            </label>
            {quote && (
              <div className="notice">
                <p>
                  Tiền hàng {money(quote.subtotal)} · Phí giao {money(quote.shipping)} · Giảm {money(quote.discount)}
                </p>
                <strong>Phải thu {money(quote.total)}</strong>
              </div>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="button" disabled={!items.length || pending || deliveryLoading}>
              {pending
                ? 'Đang xử lý…'
                : !quote
                  ? 'Kiểm tra tổng tiền'
                  : gift
                    ? slot
                      ? 'Lưu báo giá nháp'
                      : 'Lưu ước tính sơ bộ'
                    : payment === 'cash'
                      ? 'Xác nhận đã thu tiền và tạo đơn'
                      : 'Xác nhận tạo đơn'}
            </button>
          </section>
        </div>
      </fieldset>
    </form>
  );
}
