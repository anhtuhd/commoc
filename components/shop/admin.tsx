'use client';
import { Insights } from './insights';
import { Packing } from './packing';
import { Simulation } from './simulation';
import { blockers, reasons } from '../../lib/shop/followup';
import { MillPanel } from './mill';
import type { Sale } from '../../lib/shop/retail';
import { giftStatus, printGift } from './gift-print';
import { dayVN as giftDay } from '../../lib/shop/retail';
import { POS, Receipt, type RequestGift } from './pos';
import { Customers, Opening, Inventory, Reports, Team } from './retail';
import { Production } from './kitchen';
import { roles, source, type RetailData } from '../../lib/shop/retail';
import { ChartNoAxesCombined, ScanBarcode, Factory, Boxes } from 'lucide-react';
import { useUnsavedChanges, discardDraft } from './unsaved';
import { AdminTools } from '../diagnostics/admin-tools';
import { AdminReviews } from './reviews';
import { buildDay, homeByRole, type DayItem } from '../../lib/shop/day';
import { checkSchedule } from './shipping-preview';
import { ShippingSettings, OrderAlerts } from './operations';
import { PaymentSettings } from './payment-settings';
import { ZaloSettings } from './zalo-settings';
import { BusinessFields } from './business-fields';
import { ProductOptionsEditor } from './product-options-editor';
import { productOptionsEnabled } from '../../lib/shop/product-options';
import Image from 'next/image';
import type { Session } from '../../lib/go/client';
import type {
  Order,
  ShopState,
  Brand,
  Product,
  Inquiry,
  Collection,
  Campaign,
  Article,
  Coupon,
} from '../../lib/shop/types';
import { productSchema } from '../../lib/shop/validation';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  Leaf,
  Package,
  ShoppingBag,
  MessageSquare,
  Image as ImageIcon,
  Ticket,
  Truck,
  Settings,
  ArrowUpRight,
  Plus,
  X,
  Save,
  Upload,
  Download,
  Search,
  Users,
  BookOpen,
  Layers,
  LogOut,
} from 'lucide-react';
import { api, money, errorMessage } from './context';
import { statusLabels } from './checkout';
const tabs = [
  ['overview', 'Tổng quan', LayoutDashboard],
  ['pos', 'Bán tại quầy', ScanBarcode],
  ['customers', 'Khách hàng', Users],
  ['reports', 'Báo cáo', ChartNoAxesCombined],
  ['inventory', 'Tồn kho', Boxes],
  ['production', 'Sản xuất', Factory],
  ['mill', 'Nguyên liệu & mẻ', Boxes],
  ['brand', 'Thương hiệu', Leaf],
  ['products', 'Sản phẩm', Package],
  ['orders', 'Đơn hàng', ShoppingBag],
  ['reviews', 'Đánh giá', MessageSquare],
  ['inquiries', 'Tư vấn & hỗ trợ', MessageSquare],
  ['collections', 'Bộ sưu tập', Layers],
  ['campaigns', 'Chiến dịch', ImageIcon],
  ['articles', 'Bài viết', BookOpen],
  ['coupons', 'Mã ưu đãi', Ticket],
  ['shipping', 'Giao hàng', Truck],
  ['payments', 'Thanh toán SePay', Settings],
  ['diagnostics', 'Hiệu năng & SEO', Settings],
  ['team', 'Nhân sự & dữ liệu', Users],
] as const;
type AdminData = Pick<
  ShopState,
  | 'brand'
  | 'collections'
  | 'campaigns'
  | 'articles'
  | 'coupons'
  | 'shipping'
  | 'inquiries'
  | 'reviews'
  | 'audit'
  | 'admins'
  | 'events'
> &
  RetailData & {
    products: (Product & { productRevision?: string })[];
    orders: Omit<Order, 'key' | 'fingerprint'>[];
  };
type AdminSession = Session & { setup?: boolean };
type ContentItem = Collection | Campaign | Article | (Omit<Coupon, 'used'> & { used?: number });
type Editor = {
  type: 'product' | 'collection' | 'campaign' | 'article' | 'coupon';
  item: AdminData['products'][number] | ContentItem;
};
type FieldValue = string | number | boolean | string[] | undefined;
type Save = (path: string, body: unknown) => Promise<void>;
type Tab = (typeof tabs)[number][0];
type BrandField = Exclude<keyof Brand, 'business' | 'draft'>;
const brandLabels: Record<BrandField, string> = {
  bankBin: 'BIN ngân hàng (6 số, dùng tạo QR)',
  heroEyebrow: 'Dòng giới thiệu banner',
  heroCta: 'Nhãn nút banner',
  heroCaption: 'Chú thích ảnh banner',
  heroStamp: 'Chữ trên dấu trang trí',
  featuredTitle: 'Tiêu đề sản phẩm nổi bật',
  storyTitle: 'Tiêu đề câu chuyện',
  storyImage: 'Ảnh câu chuyện',
  journalTitle: 'Tiêu đề bài viết',
  benefits: 'Ba cam kết (mỗi dòng một mục)',
  demo: 'Hiển thị nhãn thương hiệu mẫu',
  name: 'Tên thương hiệu',
  tagline: 'Dòng chữ dưới logo',
  description: 'Mô tả thương hiệu',
  logo: 'Logo',
  favicon: 'Biểu tượng trình duyệt',
  shareImage: 'Ảnh chia sẻ mặc định',
  color: 'Màu chủ đạo',
  accent: 'Màu nhấn',
  phone: 'Hotline',
  email: 'Email',
  address: 'Địa chỉ',
  zalo: 'Liên kết Zalo',
  facebook: 'Liên kết Facebook',
  bankName: 'Ngân hàng',
  bankAccount: 'Số tài khoản',
  bankHolder: 'Chủ tài khoản',
  seoTitle: 'Tiêu đề SEO mặc định',
  seoDescription: 'Mô tả SEO',
  heroTitle: 'Tiêu đề banner (xuống dòng để ngắt)',
  heroText: 'Nội dung banner',
  heroImage: 'Ảnh banner',
  story: 'Câu chuyện thương hiệu',
  shippingText: 'Chính sách giao hàng',
  returnsText: 'Chính sách đổi trả',
  privacyText: 'Chính sách bảo mật',
};
const longFields = [
  'benefits',
  'description',
  'seoDescription',
  'heroTitle',
  'heroText',
  'story',
  'shippingText',
  'returnsText',
  'privacyText',
  'body',
  'summary',
  'storage',
  'message',
];
const imageFields = ['image', 'logo', 'favicon', 'shareImage', 'heroImage', 'mobileImage', 'storyImage'];
function Field({
  name,
  label,
  value,
  onChange,
}: {
  name: string;
  label: string;
  value: FieldValue;
  onChange: (v: FieldValue) => void;
}) {
  const [uploading, setUploading] = useState(false),
    [error, setError] = useState('');
  async function upload(file?: File) {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const f = new FormData();
      f.set('file', file);
      const r = await fetch('/api/store/upload', { method: 'POST', body: f });
      const d: { url?: string; error?: string } = await r.json();
      if (!r.ok || !d.url) throw Error(d.error || 'Không thể tải ảnh.');
      onChange(d.url);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUploading(false);
    }
  }
  return (
    <label className={longFields.includes(name) ? 'wide' : ''}>
      {label}
      {imageFields.includes(name) ? (
        <div className="asset-field">
          {typeof value === 'string' && value && (
            <Image unoptimized width={46} height={46} src={value} alt="Xem trước" />
          )}
          <input
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder="/images/... hoặc https://..."
          />
          <span className="upload-button">
            <Upload size={14} />
            {uploading ? 'Đang tải…' : 'Tải ảnh'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={uploading}
              onChange={(e) => upload(e.target.files?.[0])}
            />
          </span>
          {error && <small className="error">{error}</small>}
        </div>
      ) : typeof value === 'boolean' ? (
        <select value={String(value)} onChange={(e) => onChange(e.target.value === 'true')}>
          <option value="true">Bật / hiển thị</option>
          <option value="false">Tắt / ẩn</option>
        </select>
      ) : longFields.includes(name) ? (
        <textarea
          rows={name === 'body' || name === 'story' ? 6 : 3}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : name === 'mode' ? (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="fixed">Bán với giá cố định</option>
          <option value="quote">Liên hệ báo giá</option>
        </select>
      ) : (
        <input
          type={
            typeof value === 'number'
              ? 'number'
              : ['color', 'accent'].includes(name)
                ? 'color'
                : name.endsWith('At')
                  ? 'date'
                  : 'text'
          }
          min={typeof value === 'number' ? 0 : undefined}
          value={Array.isArray(value) ? value.join(', ') : (value ?? '')}
          onChange={(e) =>
            onChange(
              Array.isArray(value)
                ? e.target.value
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean)
                : typeof value === 'number'
                  ? Number(e.target.value)
                  : e.target.value,
            )
          }
        />
      )}
    </label>
  );
}
function EditDialog({ item, type, onClose, onSave }: Editor & { onClose: () => void; onSave: Save }) {
  const [form, setForm] = useState<Editor['item']>(() =>
      type === 'campaign'
        ? { mobileImage: '', ...item }
        : type === 'collection'
          ? { sortOrder: 0, ...item }
          : type === 'product'
            ? { optionGroups: [], noteEnabled: false, ...item }
            : item,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [initial] = useState(() => JSON.stringify(form));
  const lock = useRef(false);
  const dirty = JSON.stringify(form) !== initial;
  useUnsavedChanges(dirty);
  function close() {
    if (!busy && (!dirty || discardDraft())) onClose();
  }
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const labels: Record<string, string> = {
    mobileImage: 'Ảnh điện thoại (tùy chọn)',
    sortOrder: 'Thứ tự hiển thị',
    id: 'Mã URL (chữ thường, số, dấu gạch ngang)',
    name: 'Tên',
    sku: 'SKU',
    category: 'Danh mục',
    collections: 'Mã bộ sưu tập (cách nhau bằng dấu phẩy)',
    price: 'Giá (VND)',
    stock: 'Tồn kho',
    unit: 'Quy cách',
    image: 'Hình ảnh',
    description: 'Mô tả',
    storage: 'Bảo quản & hạn dùng',
    mode: 'Cách bán',
    active: 'Trạng thái',
    featured: 'Sản phẩm nổi bật',
    title: 'Tiêu đề',
    text: 'Nội dung',
    href: 'Đường dẫn đích trong website',
    startsAt: 'Bắt đầu (giờ Việt Nam)',
    endsAt: 'Kết thúc (giờ Việt Nam)',
    summary: 'Tóm tắt',
    body: 'Nội dung bài',
    published: 'Xuất bản',
    code: 'Mã ưu đãi (IN HOA)',
    percent: 'Giảm (%)',
    minimum: 'Giá trị tối thiểu',
    maxDiscount: 'Giảm tối đa (VND)',
    limit: 'Tổng lượt sử dụng',
  };
  return (
    <dialog
      ref={ref}
      className="editor-dialog"
      aria-label="Chỉnh sửa nội dung"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (lock.current) return;
          lock.current = true;
          setBusy(true);
          try {
            if (type === 'product') {
              const result = productSchema.safeParse(form);
              if (!result.success) throw Error(result.error.issues[0]?.message || 'Cấu hình sản phẩm chưa hợp lệ.');
            }
            await onSave(type, form);
            onClose();
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            lock.current = false;
            setBusy(false);
          }
        }}
      >
        <div className="drawer-head">
          <h2>Chỉnh sửa nội dung</h2>
          <button type="button" aria-label="Đóng" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {dirty && (
          <p className="notice" role="status">
            Có thay đổi chưa lưu.
          </p>
        )}
        <fieldset disabled={busy} className="editor-fields">
          <div className="form-grid">
            {Object.entries(form)
              .filter(
                (entry): entry is [string, Exclude<FieldValue, undefined>] =>
                  !['used', 'productRevision', 'optionGroups', 'noteEnabled'].includes(entry[0]),
              )
              .map(([k, v]) =>
                k === 'id' && type === 'product' && 'productRevision' in item && item.productRevision ? (
                  <label key={k}>
                    {labels.id}
                    <input readOnly value={item.id} />
                  </label>
                ) : (
                  <Field
                    key={k}
                    name={k}
                    label={labels[k] || k}
                    value={v}
                    onChange={(v) => setForm({ ...form, [k]: v })}
                  />
                ),
              )}
          </div>
          {type === 'product' && 'price' in form && productOptionsEnabled && (
            <ProductOptionsEditor
              groups={form.optionGroups ?? []}
              noteEnabled={form.noteEnabled ?? false}
              basePrice={form.price}
              onChange={(optionGroups, noteEnabled) => setForm({ ...form, optionGroups, noteEnabled })}
            />
          )}
        </fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="button outline" disabled={busy} onClick={close}>
            Hủy
          </button>
          <button className="button" disabled={busy}>
            <Save size={16} />
            {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
const nextStatuses: Record<string, string[]> = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['shipping', 'cancelled'],
  shipping: ['completed', 'delivery_failed'],
  delivery_failed: ['shipping', 'cancelled'],
  completed: [],
  cancelled: [],
};

function OrderEditor({ o, role, save }: { o: Omit<Order, 'key' | 'fingerprint'>; role: string; save: Save }) {
  const [carrier, setCarrier] = useState(o.carrier || ''),
    [tracking, setTracking] = useState(o.tracking || ''),
    [actual, setActual] = useState(String(o.ops?.actualFee ?? '')),
    [failure, setFailure] = useState(''),
    [restock, setRestock] = useState('');
  const [status, setStatus] = useState(o.status);
  const [paymentStatus, setPayment] = useState(o.paymentStatus);
  const [note, setNote] = useState(o.note);
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const lock = useRef(false);
  const refunded = o.paymentStatus === 'refunded';
  const recordingRefund = !refunded && paymentStatus === 'refunded';
  const cancelling = status === 'cancelled' && o.status !== 'cancelled';
  const collect = o.ops?.channel === 'pickup';
  const counter = collect || o.ops?.channel === 'counter';
  const steps = collect
    ? o.status === 'preparing'
      ? ['completed', 'cancelled']
      : nextStatuses[o.status] || []
    : counter && ['new', 'confirmed', 'preparing'].includes(o.status)
      ? ['completed', 'cancelled']
      : nextStatuses[o.status] || [];
  const statuses = [o.status, ...steps.filter((s) => !refunded || s === 'cancelled')];
  const canRefund = o.paymentStatus === 'paid' && (status === 'cancelled' || o.status === 'completed');
  const payments = [o.paymentStatus];
  if (!refunded && o.status !== 'cancelled') {
    if (o.paymentStatus === 'unpaid' && !(collect && o.payment === 'cash')) payments.push('paid');
    else if (
      role === 'owner' &&
      !o.sepayTransactionId &&
      !counter &&
      o.status !== 'delivery_failed' &&
      status !== 'delivery_failed'
    )
      payments.push('unpaid');
  }
  if (canRefund && role === 'owner') payments.push('refunded');

  async function update() {
    if (lock.current) return;
    if (recordingRefund && (!reason.trim() || !reference.trim())) {
      setError('Nhập lý do và mã tham chiếu của chứng từ hoàn tiền.');
      return;
    }
    if (cancelling && (o.status === 'delivery_failed' || (collect && o.status === 'preparing')) && !restock) {
      setError('Cần xác nhận cách xử lý hàng hoàn.');
      return;
    }
    const handover = collect && status === 'completed' && o.status === 'preparing';
    const question = handover
      ? o.payment === 'cash'
        ? 'Đã kiểm tra mã đơn, số điện thoại và thu đủ ' + money(o.total) + ' tiền mặt?'
        : 'Đã kiểm tra mã đơn và số điện thoại? Đã chuyển khoản, không thu thêm tiền.'
      : recordingRefund
        ? 'Bạn đã hoàn tiền cho khách và kiểm tra chứng từ? Hệ thống chỉ ghi nhận việc hoàn tiền.'
        : cancelling
          ? restock === 'no'
            ? 'Hủy đơn mà không nhập lại kho? Hệ thống không tự hoàn tiền.'
            : 'Hủy đơn và trả lại tồn kho? Hệ thống không tự hoàn tiền.'
          : '';
    if (question && !confirm(question)) return;
    lock.current = true;
    setPending(true);
    setSaved(false);
    setError('');
    try {
      await save('order', {
        handover,
        id: o.id,
        status,
        paymentStatus,
        note,
        carrier,
        tracking,
        failureReason: failure,
        ...(restock ? { restock: restock === 'yes' } : {}),
        ...(actual !== '' && role !== 'staff' ? { actualFee: Number(actual) } : {}),
        ...(recordingRefund ? { refundReason: reason.trim(), refundReference: reference.trim() } : {}),
      });
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể lưu đơn hàng.');
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return (
    <details className="order-detail">
      <summary>
        <span>
          <b>{o.number}</b>
          <small>{new Date(o.createdAt).toLocaleString('vi-VN')}</small>
        </span>
        <span>
          {o.customer.name}
          <small>{o.customer.phone}</small>
        </span>
        <b>{money(o.total)}</b>
        <span className="badge">{statusLabels[o.status]}</span>
      </summary>
      <div className="order-body">
        {o.delivery && (
          <p>
            {collect ? 'Nhận tại quầy' : 'Giao'}: {o.delivery.date} · {o.delivery.slot} (giờ Việt Nam)
          </p>
        )}
        {o.paymentExpiresAt && (
          <p>
            Hạn thanh toán: {new Date(o.paymentExpiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
          </p>
        )}
        <p>
          {o.customer.address} · {o.customer.note || 'Không có ghi chú'}
        </p>
        {o.items.map((i, index) => (
          <p key={index}>
            {i.quantity} × {i.name} ({i.unit}) — {money(i.price * i.quantity)}
            {i.options?.map((option) => ' · ' + option.groupName + ': ' + option.name)}
            {i.note && ' · Ghi chú: ' + i.note}
          </p>
        ))}
        <p>
          Giao hàng {money(o.shipping)} · Giảm {money(o.discount)} ·{' '}
          {o.payment === 'cod' ? 'COD' : o.payment === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}
        </p>
        <p>
          {o.ops?.lots?.map((l) => l.code + ' × ' + l.qty).join(', ')} {source(o)}{' '}
          {o.ops?.operator && ' · ' + o.ops.operator} {o.ops?.ready && ' · Đã chuẩn bị xong'}
        </p>
        {o.ops?.failures?.map((f, n) => (
          <p key={n}>
            Lần {n + 1} · {new Date(f.at).toLocaleString('vi-VN')} · {f.reason}
          </p>
        ))}
        {collect && (
          <p>
            {o.ops?.handover
              ? 'Đã bàn giao · ' +
                o.ops.handover.by +
                ' · ' +
                new Date(o.ops.handover.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
              : o.status === 'cancelled'
                ? 'Đã hủy'
                : o.status === 'preparing'
                  ? 'Chờ khách đến lấy'
                  : 'Đặt trước tại quầy'}
          </p>
        )}
        {o.ops?.gift && (
          <p>
            Quà V{o.ops.gift.version} · {o.ops.gift.boxes} hộp · {o.ops.gift.pack} · Thiệp {o.ops.gift.card}
          </p>
        )}
        {o.ops?.restocked != null && <p>{o.ops.restocked ? 'Đã nhập lại kho' : 'Không nhập lại hàng hoàn'}</p>}
        <div className="form-grid">
          <label>
            Trạng thái đơn
            <select
              value={status}
              disabled={pending || role === 'accountant' || statuses.length === 1}
              onChange={(e) => {
                setStatus(e.target.value);
                if (recordingRefund || e.target.value === 'delivery_failed') setPayment(o.paymentStatus);
                setError('');
                setSaved(false);
              }}
            >
              {statuses.map((s) => (
                <option value={s} key={s}>
                  {collect && s === 'completed' ? 'Xác nhận bàn giao' : statusLabels[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Thanh toán
            <select
              value={paymentStatus}
              disabled={pending || !['accountant', 'owner'].includes(role) || payments.length === 1}
              onChange={(e) => {
                setPayment(e.target.value);
                setError('');
                setSaved(false);
              }}
            >
              {payments.map((s) => (
                <option value={s} key={s}>
                  {statusLabels[s]}
                </option>
              ))}
            </select>
          </label>
          {!counter && role !== 'accountant' && (
            <>
              <label>
                Đơn vị vận chuyển
                <input maxLength={100} value={carrier} onChange={(e) => setCarrier(e.target.value)} />
              </label>
              <label>
                Mã vận đơn
                <input maxLength={100} value={tracking} onChange={(e) => setTracking(e.target.value)} />
              </label>
            </>
          )}
          {!counter && role !== 'staff' && (
            <label>
              Phí giao thực tế (đồng)
              <input type="number" min={0} max={10000000} value={actual} onChange={(e) => setActual(e.target.value)} />
            </label>
          )}
          {status === 'delivery_failed' && o.status === 'shipping' && (
            <label>
              Lý do giao thất bại
              <input value={failure} maxLength={500} onChange={(e) => setFailure(e.target.value)} />
            </label>
          )}
          {cancelling && (o.status === 'delivery_failed' || (collect && o.status === 'preparing')) && (
            <label>
              Hàng hoàn
              <select value={restock} onChange={(e) => setRestock(e.target.value)}>
                <option value="">Chọn cách xử lý</option>
                <option value="yes">Đã nhận hàng, nhập lại kho</option>
                <option value="no">Không thể bán lại, không nhập kho</option>
              </select>
            </label>
          )}
          {recordingRefund && (
            <>
              <p className="wide notice">
                Chỉ ghi nhận sau khi đã hoàn tiền cho khách. Thao tác này không chuyển tiền.
              </p>
              <label>
                Lý do hoàn tiền
                <input disabled={pending} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <label>
                Mã chứng từ hoàn tiền
                <input
                  disabled={pending}
                  maxLength={100}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </label>
            </>
          )}
          {refunded && o.refundedAt && (
            <p className="wide">
              Đã ghi nhận hoàn tiền lúc{' '}
              {new Date(o.refundedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
              {' · '}
              {o.refundedBy} · {o.refundReference} · {o.refundReason}
            </p>
          )}
          {o.paymentStatus === 'paid' && !canRefund && role === 'owner' && (
            <p className="wide">
              Để ghi nhận hoàn tiền, chọn Đã hủy nếu đơn còn được hủy. Đơn đã hoàn tất cũng có thể ghi nhận hoàn tiền.
            </p>
          )}
          <label className="wide">
            Ghi chú nội bộ
            <textarea
              value={note || ''}
              disabled={pending || role === 'accountant'}
              onChange={(e) => {
                setNote(e.target.value);
                setSaved(false);
              }}
            />
          </label>
        </div>
        <button className="button small" disabled={pending} aria-busy={pending} onClick={update}>
          {pending ? 'Đang cập nhật…' : 'Cập nhật đơn'}
        </button>
        {saved && <p role="status">Đã lưu thay đổi.</p>}
        <details>
          <summary>Phiếu bán hàng</summary>
          <Receipt order={o} />
        </details>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
function InquiryEditor({ i, save }: { i: Inquiry; save: Save }) {
  const [status, setStatus] = useState(i.status),
    [assignee, setAssignee] = useState(i.assignee),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false),
    [saved, setSaved] = useState(false);
  const lock = useRef(false);
  return (
    <div className="panel">
      <div className="section-heading">
        <h3>
          {i.name} <small>· {i.type === 'quote' ? 'Báo giá' : i.type === 'after_sales' ? 'Sau mua' : 'Tư vấn'}</small>
        </h3>
        <span className="badge">{statusLabels[i.status] || i.status}</span>
      </div>
      <p>
        {i.phone} {i.email && '· ' + i.email}
      </p>
      <p>{i.message}</p>
      {i.productId && (
        <small>
          Sản phẩm: {i.productId} · Số lượng: {i.quantity || 1}
        </small>
      )}
      {i.orderId && <small>Đơn hàng: {i.orderId}</small>}
      <div className="inline-form">
        <select
          aria-label="Trạng thái yêu cầu"
          value={status}
          disabled={pending}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="new">Mới</option>
          <option value="processing">Đang xử lý</option>
          <option value="closed">Đã đóng</option>
        </select>
        <input
          aria-label="Người phụ trách"
          placeholder="Người phụ trách"
          value={assignee}
          disabled={pending}
          onChange={(e) => setAssignee(e.target.value)}
        />
        <button
          className="button small"
          disabled={pending}
          aria-busy={pending}
          onClick={async () => {
            if (lock.current) return;
            lock.current = true;
            setPending(true);
            setSaved(false);
            setError('');
            try {
              await save('inquiry', { id: i.id, status, assignee });
              setSaved(true);
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              lock.current = false;
              setPending(false);
            }
          }}
        >
          {pending ? 'Đang lưu…' : 'Lưu'}
        </button>
      </div>
      {saved && <p role="status">Đã lưu thay đổi.</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
function download(name: string, data: unknown) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Admin() {
  const [session, setSession] = useState<AdminSession | null>(null),
    [data, setData] = useState<AdminData | null>(null),
    [requested, selectTab] = useState<Tab>('overview'),
    [edit, setEdit] = useState<Editor | null>(null),
    [brand, setBrand] = useState<Partial<Brand> | null>(null),
    [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [search, setSearch] = useState(''),
    [busy, setBusy] = useState(false);
  const [baseline, setBaseline] = useState('');
  const [seed, setSeed] = useState<{ old?: Sale; gift?: RequestGift; sourceGift?: import('./pos').Gift }>({});
  const [businessRange, setBusinessRange] = useState<[string, string]>();
  const closingDirty = useRef(false);
  const [jump, setJump] = useState<DayItem>();
  const actionLock = useRef(false);
  const dirty = !!brand && JSON.stringify(brand) !== baseline;
  useUnsavedChanges(dirty);
  function setTab(next: Tab) {
    if (jump) {
      setJump(undefined);
      setSearch('');
    }
    if (next === requested) return;
    setBusinessRange(undefined);
    setSeed({});
    selectTab(next);
    setSearch('');
    setError('');
    setMessage('');
  }
  function applySnapshot(d: AdminData) {
    setData(d);
    setBaseline(JSON.stringify(d.brand.draft || d.brand));
    setBrand(d.brand.draft || d.brand);
  }
  const handleSession = useCallback(async (s: AdminSession, signal?: AbortSignal) => {
    if (signal?.aborted) return;
    setJump(undefined);
    setSearch('');
    closingDirty.current = false;
    setBusinessRange(undefined);
    setSession(s);
    if (s.role) {
      const d = await api<AdminData>('admin', undefined, signal);
      if (!signal?.aborted) applySnapshot(d);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api<AdminSession>('session', undefined, signal)
      .then((s) => handleSession(s, signal))
      .catch((e) => {
        if (!signal.aborted) setError(errorMessage(e));
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [handleSession]);
  useEffect(() => {
    if (!session?.role) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      void api<AdminData>('admin', undefined, controller.signal)
        .then((d) => {
          if (!controller.signal.aborted) setData(d);
        })
        .catch((e: unknown) => {
          if (!controller.signal.aborted && (e as { code?: string }).code === 'session_expired') {
            setSession(null);
            setData(null);
            setEdit(null);
            setBrand(null);
          }
        });
    }, 30000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [session?.role]);
  async function save(path: string, body: unknown) {
    await api(path, body);
    const d = await api<AdminData>('admin');
    if (path.startsWith('brand')) applySnapshot(d);
    else setData(d);
    setMessage('Đã lưu thay đổi.');
  }
  async function action(fn: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }
  if (loading)
    return (
      <main className="empty">
        <h1>Đang mở cửa hàng…</h1>
      </main>
    );
  if (!session?.role)
    return (
      <main className="shell section narrow">
        <span className="eyebrow">KHU VỰC QUẢN TRỊ</span>
        <h1>Chào người giữ hương vị.</h1>
        <p>Đăng nhập để quản lý thương hiệu, sản phẩm và đơn hàng của bạn.</p>
        {!session?.user ? (
          <a
            className="button"
            href={process.env.NEXT_PUBLIC_RUNTIME === 'vps' ? '/dang-nhap' : '/signin-with-chatgpt?return_to=/quan-tri'}
            target="_top"
          >
            {process.env.NEXT_PUBLIC_RUNTIME === 'vps' ? 'Đăng nhập quản trị' : 'Đăng nhập với ChatGPT'}{' '}
            <ArrowUpRight size={17} />
          </a>
        ) : session.setup ? (
          <div className="panel">
            <p>Website đang ở chế độ riêng tư. Xác nhận tài khoản hiện tại làm chủ cửa hàng để bắt đầu.</p>
            <p>{session.user.email}</p>
            <button
              className="button"
              disabled={busy}
              onClick={() =>
                action(async () => {
                  await api('setup', {});
                  await handleSession(await api<AdminSession>('session'));
                })
              }
            >
              Thiết lập cửa hàng
            </button>
          </div>
        ) : (
          <div className="panel">
            <p>Tài khoản chưa được cấp quyền. Gửi mã tài khoản dưới đây cho chủ cửa hàng:</p>
            <code>{session.user.id}</code>
            <p>{session.user.email}</p>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </main>
    );
  if (!data || !session.user)
    return (
      <main className="empty">
        <p role="alert">{error || 'Không tải được dữ liệu quản trị. Vui lòng tải lại trang.'}</p>
      </main>
    );
  const role = session.role;
  const vps = process.env.NEXT_PUBLIC_RUNTIME === 'vps';
  const rights: Record<string, string[]> = {
    manager: [
      'overview',
      'pos',
      'customers',
      'reports',
      'inventory',
      'production',
      'mill',
      'orders',
      'products',
      'inquiries',
      'shipping',
      'reviews',
      'collections',
      'campaigns',
      'articles',
      'coupons',
    ],
    staff: ['orders', 'inquiries', 'customers', 'pos'],
    production: ['production', 'mill'],
    warehouse: ['inventory', 'mill'],
    accountant: ['reports', 'orders', 'mill'],
    marketing: ['campaigns', 'articles', 'collections', 'coupons'],
    editor: ['products', 'collections', 'campaigns', 'articles'],
  };
  const allowed = tabs.filter(([key]) =>
    vps
      ? role === 'owner' || rights[role]?.includes(key)
      : !['customers', 'pos', 'reports', 'inventory', 'production', 'mill'].includes(key) &&
        (role === 'owner' ||
          (role === 'staff'
            ? ['overview', 'orders', 'inquiries']
            : ['overview', 'products', 'collections', 'campaigns', 'articles']
          ).includes(key)),
  );
  const tab = allowed.find(([k]) => k === requested)?.[0] || allowed[0]?.[0];
  const board = vps && homeByRole[role] === tab && !jump;
  const tasks = board ? buildDay(data, role) : [];
  function openTask(item: DayItem) {
    if (closingDirty.current && !discardDraft()) return;

    void action(async () => {
      const d = await api<AdminData>('admin');
      setData(d);
      const current = buildDay(d, role).find(
        (x) => x.id === item.id && x.group === item.group && x.version === item.version,
      );
      if (!current || !allowed.some(([k]) => k === current.tab))
        throw Error('Việc đã thay đổi. Danh sách vừa được cập nhật.');
      closingDirty.current = false;
      setTab(current.tab);
      setJump(current);
      if (current.tab === 'orders') setSearch(current.id);
    });
  }
  const quoted = data.inquiries.filter((i: RequestGift) => i.gifts?.length);
  const converted = quoted.filter((i: RequestGift) => i.gifts?.[0]?.number).length;
  const props = { data, busy, run: (path: string, body: unknown) => void action(() => save(path, body)) };
  const current = allowed.find(([k]) => k === tab);
  const rows = (data.products || []).filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <Image unoptimized width={40} height={50} src={data.brand.logo || '/logo.svg'} alt="" />
          <div>
            {data.brand.name}
            <small>KHÔNG GIAN QUẢN TRỊ</small>
          </div>
        </div>
        <nav>
          {allowed.map(([key, label, Icon]) => (
            <button
              key={key}
              className={tab === key ? 'selected' : ''}
              onClick={() => {
                if (tab === 'reports' && (key !== tab || jump) && closingDirty.current) {
                  if (!discardDraft()) return;
                  closingDirty.current = false;
                }
                setTab(key);
              }}
            >
              <Icon size={18} />
              {label}
              {key === 'orders' && data.orders.filter((o) => o.status === 'new').length > 0 && (
                <span>{data.orders.filter((o) => o.status === 'new').length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="admin-user">
          <strong>{session.user.name}</strong>
          <small>{roles[role]}</small>
          {process.env.NEXT_PUBLIC_RUNTIME === 'vps' ? (
            <form method="post" action="/api/auth/logout">
              <button>
                <LogOut size={14} /> Đăng xuất
              </button>
            </form>
          ) : (
            <Link prefetch={false} href="/signout-with-chatgpt?return_to=/" target="_top">
              <LogOut size={14} /> Đăng xuất
            </Link>
          )}
        </div>
      </aside>
      <main className="admin-main">
        <div className="admin-topbar">
          <div>
            <span className="eyebrow">GÓC NHỎ ĐIỀU HÀNH</span>
            <h1>{current?.[1] || 'Tổng quan'}</h1>
          </div>
          <Link className="button outline small" href="/" target="_blank">
            Xem cửa hàng <ArrowUpRight size={16} />
          </Link>
        </div>
        {message && (
          <div className="success-message" role="status">
            ✓ {message}
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {vps && tab === 'overview' && (role === 'owner' || role === 'manager') && (
          <Insights
            orders={data.orders}
            openOrder={(number) => {
              setTab('orders');
              setSearch(number);
            }}
            openReports={(from, to) => {
              setTab('reports');
              setBusinessRange([from, to]);
            }}
          />
        )}
        {board && (
          <section
            className="panel stack"
            aria-label="Việc trong ngày"
            style={{ overflowWrap: 'anywhere', minWidth: 0 }}
          >
            <h2>Việc trong ngày</h2>
            {!tasks.length && <p>Chưa có việc cần xử lý.</p>}
            {Array.from(new Set(tasks.map((t) => t.group))).map((group) => {
              const items = tasks.filter((t) => t.group === group);
              return (
                <details key={group}>
                  <summary>
                    {group} · {items.length}
                  </summary>
                  <div className="stack">
                    {items.map((item) => (
                      <button
                        type="button"
                        className="text-link"
                        style={{ whiteSpace: 'normal', textAlign: 'left' }}
                        key={item.id}
                        disabled={busy}
                        onClick={() => openTask(item)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </details>
              );
            })}
          </section>
        )}
        {jump && (
          <div className="panel">
            {jump.group} · {jump.label}{' '}
            <button
              className="button outline small"
              onClick={() => {
                if (closingDirty.current && !discardDraft()) return;
                closingDirty.current = false;
                setTab(tab);
              }}
            >
              Xem tất cả
            </button>
          </div>
        )}
        {['overview', 'orders'].includes(tab) && <OrderAlerts orders={data.orders} />}
        {tab === 'pos' && (
          <POS
            {...seed}
            settings={role === 'owner' || role === 'manager' ? () => setTab('shipping') : undefined}
            done={() => setTab(seed.gift ? 'inquiries' : 'customers')}
            data={data}
            reload={async () => setData(await api<AdminData>('admin'))}
          />
        )}
        {tab === 'customers' && (
          <Customers
            key={jump?.id}
            initialPhone={jump?.phone}
            {...props}
            checkTask={(phone, task, open) =>
              void action(async () => {
                const snapshot = await api<AdminData>('admin');
                setData(snapshot);
                if (
                  !snapshot.crm?.[phone]?.consent ||
                  !snapshot.care?.some((t) => t.phone === phone && t.id === task && !t.closedAt)
                )
                  throw new Error('Việc không còn mở hoặc khách đã rút đồng ý.');
                open();
              })
            }
            again={(old) => {
              setTab('pos');
              setSeed({ old });
            }}
          />
        )}
        {tab === 'reports' && (
          <Reports
            initialRange={businessRange}
            dirtyChanged={(dirty) => {
              closingDirty.current = dirty;
            }}
            key={jump?.id}
            initialDate={jump?.date}
            initialNumber={jump?.id}
            openLot={(code) => {
              setTab('mill');
              setJump({ id: code, tab: 'mill', label: code, group: 'Đối chiếu lô' });
            }}
            {...props}
            openOrder={(number) => {
              if (closingDirty.current && !discardDraft()) return;
              closingDirty.current = false;
              setTab('orders');
              setSearch(number);
            }}
          />
        )}
        {tab === 'mill' && <MillPanel key={jump?.id} focusCode={jump?.id} {...props} role={role} />}
        {tab === 'inventory' && <Inventory {...props} />}
        {tab === 'production' && (
          <Production
            key={jump?.id}
            initialDay={jump?.date}
            initialSlot={jump?.slot}
            {...props}
            refresh={() => void action(async () => setData(await api<AdminData>('admin')))}
          />
        )}
        {tab === 'payments' && <PaymentSettings />}
        {tab === 'overview' && (
          <>
            <div className="admin-welcome">
              <div>
                <span>CHÀO BẠN,</span>
                <h2>
                  Một ngày mới,
                  <br />
                  những lời thương mới.
                </h2>
                <p>Cửa hàng đã sẵn sàng để bạn tạo dấu ấn riêng.</p>
                <button
                  className="button light small"
                  onClick={() =>
                    setTab(session.role === 'owner' ? 'brand' : session.role === 'staff' ? 'orders' : 'products')
                  }
                >
                  Chăm chút cửa hàng →
                </button>
              </div>
              <Image unoptimized width={600} height={315} src="/images/hero.webp" alt="" />
            </div>
            <div className="stats-grid">
              {[
                ['Đơn hàng', data.orders.length, 'Tất cả đơn đã ghi nhận'],
                ['Chờ xác nhận', data.orders.filter((o) => o.status === 'new').length, 'Cần bạn chăm sóc'],
                [
                  'Đã thu tiền',
                  money(data.orders.filter((o) => o.paymentStatus === 'paid').reduce((n: number, o) => n + o.total, 0)),
                  'Không gồm đơn đã hoàn tiền',
                ],
                ['Thức quà', data.products.filter((p) => p.active).length, 'Đang có trong gian hàng'],
              ].map(([title, value, note]) => (
                <div className="stat" key={title}>
                  <small>{title}</small>
                  <strong>{value}</strong>
                  <span>{note}</span>
                </div>
              ))}
            </div>
            {vps && role === 'owner' && <Opening {...props} go={setTab} />}
            <div className="panel">
              <h2>Chuẩn bị thương hiệu của bạn</h2>
              <div className="launch-checklist">
                {[
                  ['Thay logo, tên và màu thương hiệu', data.brand.name !== 'Mộc Vị'],
                  ['Điền hotline và địa chỉ liên hệ', !!data.brand.phone],
                  ['Thêm thông tin ngân hàng nếu nhận chuyển khoản', !!data.brand.bankAccount],
                  ['Rà soát giá, tồn kho, ảnh và chính sách mẫu', data.brand.demo === false],
                ].map(([t, done]) => (
                  <div key={String(t)}>
                    <span>{done ? '✓' : '○'}</span>
                    {t}
                  </div>
                ))}
              </div>
            </div>
            <div className="panel">
              <h2>Đơn hàng gần đây</h2>
              {data.orders.length ? (
                data.orders
                  .slice(0, 4)
                  .map((o) => <OrderEditor key={o.id + o.status + o.paymentStatus} o={o} role={role} save={save} />)
              ) : (
                <p className="muted">Chưa có đơn hàng. Khi khách đặt hàng, đơn sẽ xuất hiện tại đây.</p>
              )}
            </div>
          </>
        )}
        {tab === 'brand' && brand && (
          <>
            {dirty && (
              <p className="notice" role="status">
                Có thay đổi chưa lưu. Lưu bản nháp trước khi rời quản trị.
              </p>
            )}
            <div className="notice">
              Lưu bản nháp để xem trước. Chỉ khi bấm Xuất bản, khách hàng mới thấy thay đổi. Ảnh có logo cũ cần thay
              riêng.
            </div>
            <div className="brand-preview" style={{ background: brand.color }}>
              <Image unoptimized width={80} height={80} src={brand.logo || '/logo.svg'} alt="Logo xem trước" />
              <div>
                <h2>{brand.name}</h2>
                <p>{brand.tagline}</p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void action(() => save('brand', brand));
              }}
            >
              <fieldset disabled={busy} className="editor-fields">
                <div className="panel">
                  <h2>Nhận diện & thông tin cửa hàng</h2>
                  <div className="form-grid">
                    {(Object.keys(brandLabels) as BrandField[]).map((k) => (
                      <Field
                        key={k}
                        name={k}
                        label={brandLabels[k]}
                        value={brand[k]}
                        onChange={(v) => setBrand({ ...brand, [k]: v })}
                      />
                    ))}
                  </div>
                </div>
                <BusinessFields value={brand.business} onChange={(business) => setBrand({ ...brand, business })} />
              </fieldset>
              <div className="sticky-actions">
                <button className="button outline" disabled={busy}>
                  <Save size={16} /> Lưu bản nháp
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Xuất bản thương hiệu và thông tin chính sách cho khách hàng?'))
                      void action(async () => {
                        await save('brand', brand);
                        await save('brand-publish', {});
                      });
                  }}
                >
                  Xuất bản thương hiệu <ArrowUpRight size={16} />
                </button>
                <button
                  type="button"
                  className="text-link"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Khôi phục thương hiệu phiên bản trước? Thay đổi chưa lưu sẽ bị bỏ.'))
                      void action(() => save('brand-restore', {}));
                  }}
                >
                  Khôi phục phiên bản trước
                </button>
              </div>
            </form>
          </>
        )}
        {tab === 'products' && (
          <>
            <div className="admin-toolbar">
              <div className="search-input">
                <Search size={18} />
                <input
                  placeholder="Tìm sản phẩm..."
                  aria-label="Tìm sản phẩm quản trị"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <button
                className="button small"
                onClick={() =>
                  setEdit({
                    type: 'product',
                    item: {
                      id: 'san-pham-' + Date.now(),
                      name: 'Thức quà mới',
                      sku: 'SKU-' + Date.now(),
                      category: 'Cốm & xôi',
                      collections: [],
                      price: 100000,
                      stock: 10,
                      unit: '500g',
                      image: '/images/hero.webp',
                      description: '',
                      storage: '',
                      mode: 'fixed',
                      active: false,
                      featured: false,
                    },
                  })
                }
              >
                <Plus size={16} /> Thêm sản phẩm
              </button>
            </div>
            <div
              className="table-wrap"
              role="region"
              aria-label="Danh sách sản phẩm, cuộn ngang để xem đầy đủ"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Thức quà</th>
                    <th>Danh mục</th>
                    <th>Giá</th>
                    <th>Tồn kho</th>
                    <th>Trạng thái</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="table-product">
                          <Image unoptimized width={50} height={54} src={p.image} alt="" />
                          <span>
                            <b>{p.name}</b>
                            <small>
                              {p.sku} · {p.unit}
                            </small>
                          </span>
                        </div>
                      </td>
                      <td>{p.category}</td>
                      <td>{p.mode === 'quote' ? 'Liên hệ' : money(p.price)}</td>
                      <td>{p.stock}</td>
                      <td>
                        <span className="badge">{p.active ? 'Đang bán' : 'Đang ẩn'}</span>
                      </td>
                      <td>
                        <button className="text-link" onClick={() => setEdit({ type: 'product', item: p })}>
                          Chỉnh sửa
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {tab === 'orders' && (
          <>
            {vps && role !== 'accountant' && <Packing {...props} />}
            <div className="admin-toolbar">
              <input
                aria-label="Lọc đơn"
                placeholder="Tìm mã đơn, tên hoặc điện thoại..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button className="button outline small" onClick={() => download('don-hang.json', data.orders)}>
                <Download size={16} /> Xuất đơn
              </button>
            </div>
            {data.orders
              .filter((o) =>
                (o.number + o.customer.name + o.customer.phone).toLowerCase().includes(search.toLowerCase()),
              )
              .map((o) => (
                <OrderEditor key={o.id + o.status + o.paymentStatus} o={o} role={role} save={save} />
              ))}
            {!data.orders.length && (
              <div className="panel empty">
                <ShoppingBag />
                <h2>Chưa có đơn hàng</h2>
                <p>Đơn đặt từ cửa hàng sẽ tự động xuất hiện tại đây.</p>
              </div>
            )}
          </>
        )}
        {tab === 'reviews' && <AdminReviews reviews={data.reviews || []} products={data.products} save={save} />}
        {tab === 'inquiries' && (
          <>
            {vps && (
              <section className="panel">
                <h2>Báo giá quà tặng</h2>
                <h3>Chưa chốt · 30 ngày qua</h3>
                <p>
                  {blockers(data.inquiries as RequestGift[])
                    .map((r) => reasons[r.key] + ' · ' + r.count)
                    .join(' / ')}
                </p>
                <small>Mỗi yêu cầu tính một lần theo lý do mới nhất, loại yêu cầu đã tạo đơn.</small>
                <p>
                  {quoted.length
                    ? converted +
                      '/' +
                      quoted.length +
                      ' yêu cầu đã chuyển thành đơn · ' +
                      Math.round((1000 * converted) / quoted.length) / 10 +
                      '%'
                    : 'Chưa có báo giá.'}
                </p>
              </section>
            )}
            {data.inquiries
              .filter((i) => !jump || i.id === jump.id)
              .map((i: RequestGift) => (
                <div key={i.id}>
                  <InquiryEditor key={i.id + i.status} i={i} save={save} />
                  {vps && i.type !== 'after_sales' && (
                    <section className="panel stack">
                      {!i.gifts?.[0]?.number && (
                        <button
                          className="button small outline"
                          onClick={() => {
                            setTab('pos');
                            setSeed({ gift: i });
                          }}
                        >
                          Lập báo giá quà tặng
                        </button>
                      )}
                      {i.gifts?.[0] && <Simulation key={i.gifts[0].id} i={i} run={props.run} busy={busy} />}
                      {i.gifts?.map((g, n) => (
                        <details key={g.id} open={n === 0}>
                          <summary>
                            V{g.version} · {money(g.price.total)} · Hạn {g.expires} · {g.number || giftStatus(g, n > 0)}
                          </summary>
                          <p>
                            {g.by} lập · {g.boxes} hộp · {g.pack} · Thiệp {g.card || '—'}
                          </p>
                          {g.price.items.map((x, j) => (
                            <p key={j}>
                              {x.name} {x.options?.map((y) => y.name).join(', ')} {x.note} · {x.quantity} ×{' '}
                              {money(x.price)}
                            </p>
                          ))}
                          <p>
                            {g.cart.delivery
                              ? 'Giao ' + g.cart.delivery.date + ' · ' + g.cart.delivery.slot
                              : 'Chưa chọn ca giao'}{' '}
                            · {g.cart.customer.name} · {g.cart.customer.phone} · {g.cart.customer.address}
                          </p>
                          <p>
                            Phí {money(g.price.shipping)} · Giảm {money(g.price.discount)} ·{' '}
                            {g.cart.payment === 'cod' ? 'Thu khi giao' : 'Chuyển khoản'} ·{' '}
                            {g.approvedBy && 'Duyệt bởi ' + g.approvedBy}
                          </p>
                          <div className="retail-actions">
                            <button
                              className="button outline small"
                              onClick={() => printGift(g, data.brand.name, n > 0)}
                            >
                              In / Lưu PDF
                            </button>
                            {!i.gifts?.[0]?.number && (
                              <button
                                className="button small outline"
                                onClick={() => {
                                  setTab('pos');
                                  setSeed({ gift: i, sourceGift: g });
                                }}
                              >
                                Sao chép V{g.version}
                              </button>
                            )}
                          </div>
                          {!n &&
                            !g.preliminary &&
                            g.expires >= giftDay() &&
                            !g.number &&
                            (g.approvedBy ? (
                              <button
                                className="button small"
                                disabled={busy}
                                onClick={() => {
                                  if (confirm('Khách đã đồng ý báo giá và xác nhận tạo đơn?'))
                                    props.run('pos-order', { gift: g.id, inquiry: i.id });
                                }}
                              >
                                Chuyển thành đơn
                              </button>
                            ) : (
                              role !== 'staff' && (
                                <button
                                  className="button small"
                                  disabled={busy}
                                  onClick={() =>
                                    props.run('gift', { inquiry: i.id, previous: g.id, action: 'approve' })
                                  }
                                >
                                  Duyệt báo giá
                                </button>
                              )
                            ))}
                        </details>
                      ))}
                    </section>
                  )}
                </div>
              ))}
            {!data.inquiries.length && (
              <div className="panel empty">
                <MessageSquare />
                <h2>Chưa có lời nhắn mới</h2>
              </div>
            )}
          </>
        )}
        {(tab === 'collections' || tab === 'campaigns' || tab === 'articles' || tab === 'coupons') && (
          <>
            <div className="admin-toolbar">
              <p className="muted">Chỉnh sửa, xuất bản hoặc ẩn nội dung trong cửa hàng.</p>
              <button
                className="button small"
                onClick={() => {
                  const id = 'moi-' + Date.now();
                  const item =
                    tab === 'collections'
                      ? { id, name: 'Bộ sưu tập mới', description: '', image: '/images/gift.webp' }
                      : tab === 'campaigns'
                        ? {
                            id,
                            title: 'Chiến dịch mới',
                            text: '',
                            image: '/images/gift.webp',
                            href: '/san-pham',
                            startsAt: new Date().toISOString().slice(0, 10),
                            endsAt: '2027-12-31',
                            active: false,
                          }
                        : tab === 'articles'
                          ? {
                              id,
                              title: 'Câu chuyện mới',
                              summary: '',
                              body: '',
                              image: '/images/hero.webp',
                              published: false,
                            }
                          : {
                              code: 'UUDAI' + Date.now().toString().slice(-4),
                              percent: 10,
                              minimum: 200000,
                              maxDiscount: 50000,
                              limit: 100,
                              endsAt: '2027-12-31',
                              active: false,
                            };
                  setEdit({
                    type:
                      tab === 'collections'
                        ? 'collection'
                        : tab === 'campaigns'
                          ? 'campaign'
                          : tab === 'articles'
                            ? 'article'
                            : 'coupon',
                    item,
                  });
                }}
              >
                <Plus size={16} /> Thêm mới
              </button>
            </div>
            <div className="admin-content-grid">
              {data[tab].map((i) => (
                <div className="panel" key={'code' in i ? i.code : i.id}>
                  {'image' in i && i.image && (
                    <Image
                      unoptimized
                      width={600}
                      height={300}
                      style={{ height: 'auto' }}
                      className="admin-card-image"
                      src={i.image}
                      alt=""
                    />
                  )}
                  <h3>{'code' in i ? i.code : 'name' in i ? i.name : i.title}</h3>
                  <p>
                    {'description' in i
                      ? i.description
                      : 'summary' in i
                        ? i.summary
                        : 'text' in i
                          ? i.text
                          : i.percent + '% · Tối đa ' + money(i.maxDiscount)}
                  </p>
                  {'startsAt' in i && i.startsAt && (
                    <small>
                      {i.startsAt} → {i.endsAt} · Giờ Việt Nam
                    </small>
                  )}
                  {'used' in i && i.used !== undefined && (
                    <small>
                      Đã dùng {i.used}/{i.limit}
                    </small>
                  )}
                  <p>
                    <span className="badge">
                      {('active' in i && i.active === false) || ('published' in i && i.published === false)
                        ? 'Bản nháp / đã tắt'
                        : 'Đang hiển thị'}
                    </span>
                  </p>
                  <button
                    className="text-link"
                    onClick={() =>
                      setEdit({
                        type:
                          tab === 'collections'
                            ? 'collection'
                            : tab === 'campaigns'
                              ? 'campaign'
                              : tab === 'articles'
                                ? 'article'
                                : 'coupon',
                        item: i,
                      })
                    }
                  >
                    Chỉnh sửa →
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
        {tab === 'shipping' && (
          <ShippingSettings revision={data.scheduleRevision} vps={vps} shipping={data.shipping} save={save} />
        )}
        {tab === 'diagnostics' && <AdminTools />}
        {tab === 'team' && (
          <>
            {vps && (
              <>
                <ZaloSettings />
                <Team {...props} />
              </>
            )}
            <div className="panel">
              <h2>Nhân sự cửa hàng</h2>
              <p>
                {process.env.NEXT_PUBLIC_RUNTIME === 'vps'
                  ? 'Chủ cửa hàng quản lý tài khoản riêng cho từng nhân viên. Thay đổi quyền sẽ thu hồi phiên cũ.'
                  : 'Người được cấp quyền phải đăng nhập website để lấy mã tài khoản của riêng website này. Quyền truy cập bản riêng tư vẫn do Sites quản lý.'}
              </p>
              {data.admins.map((a) => (
                <p key={a.id}>
                  {a.email} · {a.role}{' '}
                  {a.role !== 'owner' && (
                    <button className="text-link" onClick={() => action(() => save('admins', { ...a, remove: true }))}>
                      Thu hồi quyền
                    </button>
                  )}
                </p>
              ))}
              {process.env.NEXT_PUBLIC_RUNTIME !== 'vps' && (
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void action(() => save('admins', Object.fromEntries(f)));
                  }}
                >
                  <label>
                    Mã tài khoản
                    <input name="id" required />
                  </label>
                  <label>
                    Email
                    <input name="email" type="email" required />
                  </label>
                  <label>
                    Vai trò
                    <select name="role">
                      <option value="staff">Nhân viên xử lý đơn</option>
                      <option value="editor">Biên tập nội dung</option>
                    </select>
                  </label>
                  <button className="button small" disabled={busy}>
                    Cấp quyền
                  </button>
                </form>
              )}
            </div>
            <div className="panel">
              <h2>Dữ liệu & lịch sử</h2>
              <p>
                Bản JSON chứa thông tin khách hàng nhưng không chứa ảnh tải lên. Sao lưu đầy đủ cơ sở dữ liệu và ảnh
                được thực hiện riêng trên VPS. Lưu bản sao ở nơi riêng tư.
              </p>
              <button
                className="button outline small"
                onClick={() =>
                  action(async () =>
                    download('mocvi-backup-' + new Date().toISOString().slice(0, 10) + '.json', await api('backup')),
                  )
                }
              >
                <Download size={16} /> Tải bản sao lưu
              </button>
              <p>
                Khôi phục thương hiệu, nội dung, danh mục và tồn kho từ bản sao lưu. Đơn hàng, khách hàng, mã ưu đãi và
                tài khoản đang có được giữ lại.
              </p>
              <label className="upload-button">
                Khôi phục cấu hình
                <input
                  type="file"
                  accept="application/json"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file)
                      void action(async () => {
                        if (file.size > 1000000) throw Error('Bản sao lưu tối đa 1MB.');
                        const backup = JSON.parse(await file.text());
                        if (!window.confirm('Thay thế cấu hình, nội dung và tồn kho bằng bản sao lưu này?')) return;
                        if (vps) {
                          const ack = await checkSchedule(backup.state.shipping);
                          if (ack === null) return;
                          backup.scheduleAck = ack;
                          backup.scheduleRevision = data.scheduleRevision;
                        }
                        await save('restore', backup);
                      });
                  }}
                />
              </label>
              <div className="audit-list">
                {data.audit.slice(0, 30).map((a, i: number) => (
                  <p key={i}>
                    <small>{new Date(a.at).toLocaleString('vi-VN')}</small> {a.action} · {a.actor}
                  </p>
                ))}
              </div>
              <h3>Phễu mua hàng (sự kiện nội bộ)</h3>
              {['view_product', 'add_to_cart', 'begin_checkout', 'order_created'].map((name) => (
                <p key={name}>
                  {name}: {data.events.filter((e) => e.name === name).length}
                </p>
              ))}
            </div>
          </>
        )}
      </main>
      {edit && <EditDialog item={edit.item} type={edit.type} onClose={() => setEdit(null)} onSave={save} />}
    </div>
  );
}
