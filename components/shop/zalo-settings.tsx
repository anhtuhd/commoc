'use client';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { api } from './context';
import { DigestSettings, type DigestState } from './digest';
type NotificationState = {
  digest?: DigestState;
  config: { phone: string; enabled: boolean };
  status: { state: string; message?: string; qr?: string; expiresAt?: number };
  failed: { id: string; number: string; attempts: number }[];
};
export function ZaloSettings() {
  const [now, setNow] = useState(0);
  const [data, setData] = useState<NotificationState | null>(null),
    [phone, setPhone] = useState(''),
    [enabled, setEnabled] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function refresh() {
    setNow(Date.now());
    const d = await api<NotificationState>('notifications');
    setData(d);
    return d;
  }
  useEffect(() => {
    let active = true;
    api<NotificationState>('notifications')
      .then((d) => {
        if (active) {
          setNow(Date.now());
          setData(d);
          setPhone(d.config.phone);
          setEnabled(d.config.enabled);
        }
      })
      .catch((e) => setError(e.message));
    const timer = setInterval(() => {
      if (active) void refresh().catch(() => {});
    }, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  async function action(path: string, body: Record<string, unknown> = {}) {
    setBusy(true);
    setError('');
    try {
      await api(path, body);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể lưu.');
    } finally {
      setBusy(false);
    }
  }
  if (!data) return <p>{error || 'Đang tải cấu hình Zalo…'}</p>;
  const labels: Record<string, string> = {
    pending: 'Đang chờ xử lý',
    disconnected: 'Chưa kết nối',
    connecting: 'Đang lấy QR',
    qr: 'Chờ quét QR',
    connected: 'Đã kết nối',
    starting: 'Đang khôi phục phiên',
    error: 'Cần kiểm tra',
  };
  return (
    <>
      <section className="panel stack">
        <h2>Thông báo đơn qua Zalo</h2>
        <p>
          Gửi thông tin đơn đến số Zalo của người phụ trách. Chỉ gửi đơn phát sinh sau lần bật đầu tiên; không gửi cho
          số điện thoại của khách hàng.
        </p>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void action('notifications', { phone, enabled });
          }}
        >
          <label>
            Số Zalo nhận đơn
            <input
              type="tel"
              required
              pattern="0[0-9]{9}"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Số Việt Nam gồm 10 số"
            />
          </label>
          <label>
            Gửi thông báo
            <select value={String(enabled)} onChange={(e) => setEnabled(e.target.value === 'true')}>
              <option value="false">Tắt</option>
              <option value="true">Bật</option>
            </select>
          </label>
          <button className="button" disabled={busy}>
            Lưu số nhận & trạng thái
          </button>
        </form>
        <p role="status">
          {labels[data.status.state] || data.status.state} · {data.status.message || ''}
        </p>
        {data.status.state === 'qr' && data.status.qr && (data.status.expiresAt ?? 0) > now && (
          <>
            <Image
              unoptimized
              loading="eager"
              width={240}
              height={240}
              alt="Quét QR bằng ứng dụng Zalo để kết nối tài khoản gửi thông báo"
              src={data.status.qr.startsWith('data:') ? data.status.qr : 'data:image/png;base64,' + data.status.qr}
            />
            <p>Quét bằng tài khoản Zalo dùng để gửi thông báo, rồi xác nhận đăng nhập trên điện thoại.</p>
          </>
        )}
        <div className="button-row">
          <button
            className="button outline"
            disabled={
              busy ||
              (['pending', 'connecting', 'qr'].includes(data.status.state) &&
                (!data.status.expiresAt || (data.status.expiresAt ?? 0) > now))
            }
            onClick={() => action('zalo-connect')}
          >
            Kết nối / tạo QR mới
          </button>
          <button className="button outline" disabled={busy} onClick={() => action('zalo-disconnect')}>
            Ngắt kết nối
          </button>
        </div>
        <small>
          zca-js dùng tài khoản Zalo cá nhân qua giao thức không chính thức. Phiên đăng nhập được lưu riêng trên VPS,
          không trả về trình duyệt.
        </small>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {data.failed.length > 0 && (
          <div>
            <h3>Thông báo chưa gửi thành công</h3>
            {data.failed.map((f) => (
              <p key={f.id}>
                {f.number} · Đã thử {f.attempts} lần{' '}
                <button disabled={busy} onClick={() => action('notification-retry', { id: f.id })}>
                  Thử lại
                </button>
              </p>
            ))}
          </div>
        )}
      </section>
      {data.digest && <DigestSettings data={data.digest} reload={refresh} />}
    </>
  );
}
