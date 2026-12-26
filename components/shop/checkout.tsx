'use client';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import type { Order, TrackedOrder } from '../../lib/shop/types';
import { cartKey, itemPrice, selectedChoices } from '../../lib/shop/product-options';
import { ValidatedForm, FormInput, FormTextarea, FormSelect, showServerErrors } from './form';
import { OrderReviews } from './reviews';
import { CartOptionsEditor } from './cart-options-editor';
import { bankQr } from '../../lib/shop/payment';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ShoppingBag, Check, Package, ShieldCheck, Trash2 } from 'lucide-react';
import { useShop, money, api, errorMessage, track } from './context';
type Quote = Pick<Order, 'items' | 'subtotal' | 'shipping' | 'discount' | 'total'> & { quoteRevision: string };
type Delivery = NonNullable<Order['delivery']> & { remaining: number; boxesLeft?: number };

export function useDelivery(enabled: boolean, pickup = false) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ attempt: number; options: Delivery[]; error: string }>();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    api<Delivery[]>(pickup ? 'pickup-options' : 'delivery-options')
      .then((options) => {
        if (active) setResult({ attempt, options, error: '' });
      })
      .catch(() => {
        if (active) setResult({ attempt, options: [], error: 'Không tải được lịch giao hàng. Vui lòng thử lại.' });
      });
    return () => {
      active = false;
    };
  }, [enabled, attempt, pickup]);
  const current = result?.attempt === attempt ? result : null;
  return {
    options: current?.options ?? [],
    deliveryLoading: enabled && !current,
    deliveryError: current?.error ?? '',
    loadDelivery: () => retry((n) => n + 1),
  };
}

export function Checkout({ cartOnly = false }: { cartOnly?: boolean }) {
  const router = useRouter();
  const { cart, setCart, data } = useShop();
  const [pickup, setPickup] = useState(false);
  const scheduled = pickup || !!data.shipping.scheduleEnabled;
  const { options, deliveryLoading, deliveryError, loadDelivery } = useDelivery(scheduled, pickup);
  const [delivery, setDelivery] = useState('');
  const key = useRef('');
  const [customer, setCustomer] = useState({ name: '', phone: '', address: '', region: 'hanoi', note: '' }),
    [payment, setPayment] = useState('cod'),
    [coupon, setCoupon] = useState(''),
    [couponDraft, setCouponDraft] = useState(''),
    [couponError, setCouponError] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [quoteAttempt, setQuoteAttempt] = useState(0),
    [priceNotice, setPriceNotice] = useState('');

  // Only the latest cart, shipping region and coupon can authorize a submission.
  const request = useMemo(
    () => ({ items: cart, region: pickup ? 'pickup' : customer.region, coupon }),
    [cart, customer.region, coupon, pickup],
  );
  const [result, setResult] = useState<{ request: typeof request; attempt: number; quote: Quote | null }>();
  const current = result?.request === request && result.attempt === quoteAttempt;
  const quote = current ? result.quote : null;
  const quoteBusy = !!cart.length && !current;
  useEffect(() => {
    if (!cartOnly) track('begin_checkout');
  }, [cartOnly]);
  useEffect(() => {
    if (!request.items.length) return;
    let active = true;
    api<Quote>('quote', request)
      .then((quote) => {
        if (!active) return;
        setResult({ request, attempt: quoteAttempt, quote });
        setError('');
      })
      .catch((e: unknown) => {
        if (!active) return;
        if (request.coupon) {
          setCouponError(errorMessage(e) + ' Đơn hàng sẽ tính lại không áp dụng mã.');
          setCoupon('');
        } else {
          setResult({ request, attempt: quoteAttempt, quote: null });
          setError(errorMessage(e));
        }
      });
    return () => {
      active = false;
    };
  }, [request, quoteAttempt]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!quote || busy || quoteBusy) return;
    setBusy(true);
    setError('');
    setPriceNotice('');
    try {
      key.current ||= crypto.randomUUID();
      const order = await api<TrackedOrder>('orders', {
        items: cart,
        customer: pickup ? { ...customer, region: 'pickup', address: '' } : customer,
        payment: pickup && payment === 'cod' ? 'cash' : payment,
        coupon,
        key: key.current,
        quoteRevision: quote.quoteRevision,
        delivery: delivery ? JSON.parse(delivery) : undefined,
        utm: sessionStorage.getItem('mocvi-source') || 'direct',
      });
      sessionStorage.setItem('mocvi-last-order', JSON.stringify(order));
      sessionStorage.setItem('mocvi-last-phone', customer.phone);
      setCart([]);
      localStorage.removeItem('mocvi-cart');
      router.push('/dat-hang-thanh-cong');
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof Error && 'code' in e && e.code === 'quote_changed')
        setPriceNotice(
          'Đơn chưa được tạo. Giá hoặc lựa chọn đã thay đổi. Vui lòng kiểm tra tổng mới rồi xác nhận lại.',
        );
      setQuoteAttempt((n) => n + 1);
      showServerErrors(form, e);
      setBusy(false);
      if (scheduled) void loadDelivery();
    }
  }
  return (
    <main className="shell section">
      <div className="page-heading">
        <span className="eyebrow">GÓI GHÉM CHO BẠN</span>
        <h1>{cartOnly ? 'Giỏ thức quà' : 'Thông tin đặt hàng'}</h1>
        <p>Thêm một chút thương vào ngày của bạn.</p>
      </div>
      {!cart.length ? (
        <div className="empty">
          <ShoppingBag size={44} />
          <h2>Giỏ hàng chưa có thức quà nào</h2>
          <Link href="/san-pham" className="button">
            Khám phá gian hàng
          </Link>
        </div>
      ) : (
        <ValidatedForm onSubmit={submit} className="checkout-layout" aria-busy={busy}>
          <div>
            {cartOnly ? (
              <div className="panel">
                <h2>Những thức quà đã chọn</h2>
                {cart.map((i) => {
                  const p = data.products.find((p) => p.id === i.id);
                  return (
                    <div className="checkout-item" key={cartKey(i)}>
                      {p?.image && <Image unoptimized width={70} height={80} src={p.image} alt={p.name} />}
                      <div>
                        <strong>{p?.name || 'Sản phẩm ngừng bán'}</strong>
                        <p>{p?.unit}</p>
                        {selectedChoices(p, i).map((c) => (
                          <small key={c.id}>
                            {c.group}: {c.name}{' '}
                          </small>
                        ))}
                        {i.note && <p>Ghi chú: {i.note}</p>}
                        <input
                          aria-label={'Số lượng ' + p?.name}
                          type="number"
                          min="1"
                          max={p?.stock || 99}
                          value={i.quantity}
                          onChange={(e) =>
                            setCart(
                              cart.map((x) =>
                                cartKey(x) === cartKey(i)
                                  ? { ...x, quantity: Math.max(1, Math.min(99, Number(e.target.value))) }
                                  : x,
                              ),
                            )
                          }
                        />
                      </div>
                      <b>{money(itemPrice(p, i) * i.quantity)}</b>
                      <button
                        type="button"
                        aria-label="Xóa"
                        onClick={() => setCart(cart.filter((x) => cartKey(x) !== cartKey(i)))}
                      >
                        <Trash2 size={17} />
                      </button>
                      {p && (
                        <div className="cart-options-wrap">
                          <CartOptionsEditor product={p} item={i} />
                        </div>
                      )}
                    </div>
                  );
                })}
                <Link href="/san-pham" className="text-link">
                  ← Chọn thêm thức quà
                </Link>
              </div>
            ) : (
              <>
                <div className="panel">
                  <h2>
                    <span className="step">01</span> Thông tin nhận hàng
                  </h2>
                  <div className="form-grid">
                    <label>
                      Họ và tên
                      <FormInput
                        name="name"
                        fieldLabel="Họ và tên"
                        required
                        minLength={2}
                        maxLength={100}
                        autoComplete="name"
                        value={customer.name}
                        onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                      />
                    </label>
                    <label>
                      Số điện thoại
                      <FormInput
                        name="phone"
                        fieldLabel="Số điện thoại"
                        required
                        type="tel"
                        pattern="0[0-9]{9}"
                        title="Số điện thoại Việt Nam gồm 10 số, bắt đầu bằng 0"
                        autoComplete="tel"
                        value={customer.phone}
                        onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
                      />
                    </label>
                    {data.shipping.enabled && data.shipping.pickup?.enabled && (
                      <label className="wide">
                        Cách nhận hàng
                        <select
                          value={pickup ? 'pickup' : 'delivery'}
                          onChange={(e) => {
                            setPickup(e.target.value === 'pickup');
                            setDelivery('');
                            loadDelivery();
                          }}
                        >
                          <option value="delivery">Giao tận nơi</option>
                          <option value="pickup">Nhận tại quầy · miễn phí</option>
                        </select>
                      </label>
                    )}
                    {pickup ? (
                      <p className="wide">
                        Nhận tại {data.shipping.pickup?.address} · Mang mã đơn và xác nhận số điện thoại khi đến lấy.
                      </p>
                    ) : (
                      <>
                        <label className="wide">
                          Địa chỉ nhận hàng
                          <FormInput
                            name="address"
                            fieldLabel="Địa chỉ nhận hàng"
                            required
                            minLength={8}
                            maxLength={300}
                            autoComplete="street-address"
                            placeholder="Số nhà, đường, phường/xã"
                            value={customer.address}
                            onChange={(e) => setCustomer({ ...customer, address: e.target.value })}
                          />
                        </label>
                        <label className="wide">
                          Khu vực giao hàng
                          <FormSelect
                            name="region"
                            fieldLabel="Khu vực"
                            value={customer.region}
                            onChange={(e) => setCustomer({ ...customer, region: e.target.value })}
                          >
                            <option value="hanoi">Hà Nội</option>
                            <option value="other">Khu vực khác — cần tư vấn</option>
                          </FormSelect>
                        </label>
                      </>
                    )}
                    {scheduled && (
                      <label className="wide">
                        {pickup ? 'Lịch nhận tại quầy' : 'Lịch giao hàng'} (giờ Việt Nam)
                        <FormSelect
                          name="delivery"
                          fieldLabel="Lịch giao hàng"
                          required
                          disabled={deliveryLoading || !!deliveryError}
                          value={delivery}
                          onChange={(e) => setDelivery(e.target.value)}
                        >
                          <option value="">Chọn ngày và khung giờ</option>
                          {options.map((o) => (
                            <option key={o.date + o.slot} value={JSON.stringify({ date: o.date, slot: o.slot })}>
                              {o.date} · {o.slot}
                            </option>
                          ))}
                        </FormSelect>
                        {deliveryLoading ? (
                          <small role="status">Đang tải lịch…</small>
                        ) : deliveryError ? (
                          <span role="alert" className="field-error">
                            {deliveryError}
                            <button type="button" className="text-link" onClick={() => void loadDelivery()}>
                              Thử lại
                            </button>
                          </span>
                        ) : (
                          !options.length && <small>Chưa có lịch còn chỗ. Vui lòng liên hệ cửa hàng.</small>
                        )}
                      </label>
                    )}
                    <label className="wide">
                      Lời nhắn cho cửa hàng <small>(không bắt buộc)</small>
                      <FormTextarea
                        name="note"
                        fieldLabel="Lời nhắn"
                        maxLength={1000}
                        placeholder="Thời gian nhận mong muốn, lời nhắn quà tặng..."
                        value={customer.note}
                        onChange={(e) => setCustomer({ ...customer, note: e.target.value })}
                      />
                    </label>
                  </div>
                </div>
                <div className="panel">
                  <h2>
                    <span className="step">02</span> Phương thức thanh toán
                  </h2>
                  <label className="radio-card">
                    <input type="radio" name="payment" checked={payment === 'cod'} onChange={() => setPayment('cod')} />
                    <span>
                      <strong>{pickup ? 'Tiền mặt khi lấy hàng' : 'Thanh toán khi nhận hàng (COD)'}</strong>
                      <small>
                        {pickup
                          ? 'Chỉ thanh toán khi nhận tại quầy.'
                          : 'Cửa hàng sẽ liên hệ xác nhận đơn trước khi giao.'}
                      </small>
                    </span>
                  </label>
                  {data.brand.bankAccount && data.brand.bankName && data.brand.bankHolder ? (
                    <label className="radio-card">
                      <input
                        type="radio"
                        name="payment"
                        checked={payment === 'bank'}
                        onChange={() => setPayment('bank')}
                      />
                      <span>
                        <strong>Chuyển khoản ngân hàng</strong>
                        <small>Thông tin và nội dung chuyển khoản hiển thị sau khi đặt.</small>
                      </span>
                    </label>
                  ) : (
                    <p className="muted">Chuyển khoản chưa được cửa hàng kích hoạt.</p>
                  )}
                </div>
              </>
            )}
          </div>
          <aside className="panel order-summary">
            <h2>Đơn hàng của bạn</h2>
            {cart.map((i, index) => {
              const p = data.products.find((p) => p.id === i.id),
                priced = quote?.items?.[index];
              return (
                <div className="summary-line" key={cartKey(i)}>
                  {p?.image && <Image unoptimized width={56} height={62} src={p.image} alt="" />}
                  <span>
                    {p?.name || 'Sản phẩm ngừng bán'}
                    <small>
                      {priced?.options
                        ? priced.options.map((c) => c.groupName + ': ' + c.name).join(' · ')
                        : selectedChoices(p, i)
                            .map((c) => c.group + ': ' + c.name)
                            .join(' · ')}
                      {(priced?.note || i.note) && ' · ' + (priced?.note || i.note)}
                    </small>
                    <small>
                      {i.quantity} × {money(priced?.price ?? itemPrice(p, i))}
                    </small>
                  </span>
                  <b>{money((priced?.price ?? itemPrice(p, i)) * i.quantity)}</b>
                </div>
              );
            })}
            <div className="coupon">
              <label>
                Mã ưu đãi
                <input
                  aria-describedby={couponError ? 'coupon-error' : undefined}
                  placeholder="Nhập mã ưu đãi"
                  value={couponDraft}
                  maxLength={30}
                  onChange={(e) => {
                    setCouponDraft(e.target.value.toUpperCase());
                    setCouponError('');
                  }}
                />
              </label>
              <div className="review-actions">
                <button
                  type="button"
                  className="button outline small"
                  disabled={quoteBusy || busy || !couponDraft.trim()}
                  onClick={() => {
                    setCouponError('');
                    setCoupon(couponDraft.trim().toUpperCase());
                  }}
                >
                  Áp dụng
                </button>
                {coupon && (
                  <button
                    type="button"
                    className="text-link"
                    disabled={busy || quoteBusy}
                    onClick={() => {
                      setCoupon('');
                      setCouponDraft('');
                      setCouponError('');
                    }}
                  >
                    Bỏ mã {coupon}
                  </button>
                )}
              </div>
              {couponError && (
                <p id="coupon-error" className="error" role="alert">
                  {couponError}
                </p>
              )}
              {quoteBusy && <p role="status">Đang cập nhật tổng tiền…</p>}
            </div>
            {quote && (
              <>
                <div className="totals">
                  <div>
                    <span>Tạm tính</span>
                    <b>{money(quote.subtotal)}</b>
                  </div>
                  <div>
                    <span>Giao hàng</span>
                    <b>{quote.shipping === 0 ? 'Miễn phí' : money(quote.shipping)}</b>
                  </div>
                  {quote.discount > 0 && (
                    <div>
                      <span>Ưu đãi</span>
                      <b>−{money(quote.discount)}</b>
                    </div>
                  )}
                  <div className="grand-total">
                    <span>Tổng cộng</span>
                    <b>{money(quote.total)}</b>
                  </div>
                </div>
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {priceNotice && (
              <p className="notice" role="status">
                {priceNotice}
              </p>
            )}
            {cartOnly ? (
              <Link className="button full" href="/thanh-toan">
                Tiếp tục đặt hàng <ArrowRight size={17} />
              </Link>
            ) : (
              <>
                <button
                  className="button full"
                  disabled={
                    busy ||
                    !quote ||
                    quoteBusy ||
                    (scheduled && (deliveryLoading || !!deliveryError || !options.length))
                  }
                >
                  {busy
                    ? 'Đang ghi nhận đơn…'
                    : priceNotice && quote
                      ? 'Xác nhận lại ' + money(quote.total)
                      : 'Xác nhận đặt hàng'}{' '}
                  <ArrowRight size={17} />
                </button>
                <p className="fine-print">
                  Bằng việc đặt hàng, bạn đồng ý với <Link href="/chinh-sach/giao-hang">chính sách giao hàng</Link> và{' '}
                  <Link href="/chinh-sach/bao-mat">bảo mật</Link>.
                </p>
              </>
            )}
            <div className="secure-note">
              <ShieldCheck size={17} /> Thông tin được dùng để xử lý đơn hàng
            </div>
          </aside>
        </ValidatedForm>
      )}
    </main>
  );
}
export function OrderSuccess() {
  const [order, setOrder] = useState<TrackedOrder | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const saved = JSON.parse(sessionStorage.getItem('mocvi-last-order') || 'null'),
          phone = sessionStorage.getItem('mocvi-last-phone');
        if (!saved?.number || !phone) {
          if (active) {
            setOrder(null);
            setLoading(false);
          }
          return;
        }
        const verified = await api<TrackedOrder>('track-order', { number: saved.number, phone });
        if (active) {
          setOrder(verified);
          setError('');
        }
      } catch {
        if (active) setError('Chưa xác minh được đơn hàng. Vui lòng tra cứu bằng mã đơn và số điện thoại.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  return (
    <main className="shell section success">
      {loading ? (
        <>
          <h1>Đang kiểm tra đơn hàng…</h1>
          <p role="status">Vui lòng chờ trong giây lát.</p>
        </>
      ) : order ? (
        <>
          <span className="success-mark">
            <Check size={36} />
          </span>
          <h1>Đơn hàng đã được ghi nhận.</h1>
          <p>
            Đơn <strong>{order.number}</strong> tại {order.brand.name}. Cửa hàng sẽ liên hệ xác nhận trước khi giao.
            {order.paymentStatus === 'unpaid' && ' Việc ghi nhận đơn chưa đồng nghĩa đã thanh toán.'}
          </p>
          <div className="panel">
            <div className="summary-line">
              <Package />
              <span>Tổng giá trị đơn hàng</span>
              <strong>{money(order.total)}</strong>
            </div>
            {order.items?.map((i, index) => (
              <p key={index}>
                {i.quantity} × {i.name}
                {i.options?.map((o) => ' · ' + o.groupName + ': ' + o.name)}
                {i.note && ' · Ghi chú: ' + i.note}
              </p>
            ))}
            <p role="status">
              Trạng thái: {statusLabels[order.status]} · {statusLabels[order.paymentStatus]}
            </p>
            <PaymentDetails order={order} />
          </div>
        </>
      ) : (
        <>
          <h1>Chưa có đơn hàng để hiển thị</h1>
          <p>Hãy tra cứu nếu bạn đã có mã đơn, hoặc quay lại gian hàng để chọn sản phẩm.</p>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="button-row">
        <Link className="button" href="/tra-cuu">
          Tra cứu đơn hàng
        </Link>
        <Link className="button outline" href="/san-pham">
          Về gian hàng
        </Link>
      </div>
    </main>
  );
}
export const statusLabels: Record<string, string> = {
  new: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  preparing: 'Đang chuẩn bị',
  shipping: 'Đang giao',
  delivery_failed: 'Giao chưa thành công',
  completed: 'Hoàn tất',
  cancelled: 'Đã hủy',
  unpaid: 'Chưa thanh toán',
  paid: 'Đã thanh toán',
  refunded: 'Đã hoàn tiền',
  processing: 'Đang xử lý',
  closed: 'Đã đóng',
};
export function TrackOrder() {
  const [credentials, setCredentials] = useState({ number: '', phone: '' });
  const [order, setOrder] = useState<TrackedOrder | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (
      !credentials.number ||
      order?.payment !== 'bank' ||
      order?.paymentStatus !== 'unpaid' ||
      !['new', 'confirmed'].includes(order?.status)
    )
      return;
    let active = true;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void api<TrackedOrder>('track-order', credentials)
        .then((next) => {
          if (active) {
            setOrder(next);
            setError('');
          }
        })
        .catch(() => {
          if (active)
            setError(
              'Chưa cập nhật được trạng thái. Hệ thống sẽ thử lại sau. Nếu đã chuyển tiền, không chuyển lần nữa.',
            );
        });
    }, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [credentials, order?.payment, order?.paymentStatus, order?.status]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setError('');
    setOrder(null);
    try {
      const lookup = { number: String(f.get('number')), phone: String(f.get('phone')) };
      setOrder(await api<TrackedOrder>('track-order', lookup));
      setCredentials(lookup);
    } catch (e) {
      setError(errorMessage(e));
      showServerErrors(form, e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="shell section narrow">
      <span className="eyebrow">ĐỒNG HÀNH CÙNG BẠN</span>
      <h1>Thức quà đang ở đâu?</h1>
      <p>Nhập mã đơn và số điện thoại đã dùng khi đặt hàng.</p>
      <ValidatedForm className="panel stack" onSubmit={submit}>
        <label>
          Mã đơn
          <FormInput name="number" fieldLabel="Mã đơn" required placeholder="MV-XXXXXXXX" />
        </label>
        <label>
          Số điện thoại
          <FormInput name="phone" fieldLabel="Số điện thoại" required type="tel" pattern="0[0-9]{9}" />
        </label>
        <button className="button" disabled={busy}>
          {busy ? 'Đang tra cứu…' : 'Tra cứu đơn hàng'}
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </ValidatedForm>
      {order && (
        <div className="panel">
          <h2>{order.number}</h2>
          <p>
            <span className="badge">{statusLabels[order.status]}</span> · {statusLabels[order.paymentStatus]}
          </p>
          {(order.carrier || order.tracking) && (
            <p>
              Vận chuyển · {order.carrier} {order.tracking}
            </p>
          )}
          {order.items.map((i, index) => (
            <p key={index}>
              {i.quantity} × {i.name}
              {i.options?.map((o) => ' · ' + o.groupName + ': ' + o.name)}
              {i.note && ' · Ghi chú: ' + i.note}
            </p>
          ))}
          <strong>{money(order.total)}</strong>
          <PaymentDetails order={order} />
          <OrderReviews key={order.number} order={order} credentials={credentials} />
        </div>
      )}
    </main>
  );
}

function PaymentDetails({ order }: { order: TrackedOrder }) {
  const [now, setNow] = useState(() => Date.now()),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  const qr = bankQr(order, now);
  const expired = order.paymentExpiresAt && Date.parse(order.paymentExpiresAt) <= now;
  return (
    <>
      {order.delivery && (
        <p>
          {order.pickupAddress || 'Lịch giao'}: {order.delivery.date} · {order.delivery.slot} (giờ Việt Nam)
        </p>
      )}
      {order.pickupAddress && order.payment === 'cash' && order.status !== 'cancelled' && (
        <p>
          {order.paymentStatus === 'unpaid'
            ? 'Thanh toán tiền mặt khi đến lấy. Mang theo mã đơn và xác nhận số điện thoại.'
            : statusLabels[order.paymentStatus]}
        </p>
      )}
      {order.payment === 'bank' && (
        <div className="bank-details">
          <h3>Chuyển khoản theo đơn</h3>
          {order.status === 'cancelled' || (expired && order.paymentStatus === 'unpaid') ? (
            <p>Đơn đã hủy hoặc hết hạn thanh toán. Không chuyển tiền; nếu đã chuyển, liên hệ cửa hàng để đối soát.</p>
          ) : order.paymentStatus === 'unpaid' ? (
            <>
              <p>
                {order.brand.bankName} · {order.brand.bankAccount}
                <br />
                {order.brand.bankHolder}
              </p>
              <p>
                Nội dung: <strong>{order.paymentCode || order.number}</strong>
              </p>
              {order.paymentExpiresAt && (
                <p>
                  Thanh toán trước{' '}
                  {new Date(order.paymentExpiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (giờ Việt
                  Nam).
                </p>
              )}
              {qr && !failed && (
                <Image
                  unoptimized
                  loading="eager"
                  src={qr}
                  alt="QR chuyển khoản theo số tiền và mã đơn"
                  width={280}
                  height={340}
                  referrerPolicy="no-referrer"
                  onError={() => setFailed(true)}
                />
              )}
              <p>
                Kiểm tra tên người nhận và số tiền trong ứng dụng ngân hàng. Giữ đúng nội dung chuyển khoản. Trạng thái
                được cập nhật khi hệ thống hoặc cửa hàng xác nhận đã nhận tiền.
              </p>
              {qr && <small>Ảnh QR do VietQR cung cấp, dùng thông tin tài khoản cửa hàng, số tiền và mã đơn.</small>}
            </>
          ) : (
            <p>{statusLabels[order.paymentStatus]}</p>
          )}
        </div>
      )}
    </>
  );
}
