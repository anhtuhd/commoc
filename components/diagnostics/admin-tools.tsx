'use client';
import { useEffect, useState } from 'react';
import { SITE_URL } from '../../lib/shop/structured-data';
const labels: Record<string, string> = {
  LCP: 'Nội dung lớn nhất',
  INP: 'Phản hồi thao tác',
  CLS: 'Dịch chuyển bố cục',
  FCP: 'Nội dung đầu tiên',
  TTFB: 'Phản hồi máy chủ',
  NAV: 'Chuyển trang',
  API: 'Phản hồi API',
};
type Report = { total: number; groups: ReturnType<typeof import('../../lib/diagnostics/metrics').summarize> };
type PageReport = ReturnType<typeof import('../../lib/diagnostics/seo').auditHtml> & {
  responseMs: number;
  error?: never;
};
type SeoReport = {
  at: string;
  scope: string;
  files: { path: string; ok: boolean }[];
  pages: (PageReport | { path: string; error: string })[];
};
type Reports = { diagnostics: Report; 'seo-audit': SeoReport };
async function readReport<K extends keyof Reports>(path: K, signal?: AbortSignal): Promise<Reports[K]> {
  const r = await fetch('/api/' + path, { signal });
  if (!r.ok) {
    const failure: { error?: string } = await r.json();
    throw Error(failure.error || 'Không thể tải báo cáo.');
  }
  return r.json();
}
export function AdminTools() {
  const [report, setReport] = useState<Report | null>(null),
    [seo, setSeo] = useState<SeoReport | null>(null),
    [busy, setBusy] = useState<keyof Reports | ''>('diagnostics'),
    [error, setError] = useState('');
  async function load(path: keyof Reports) {
    setBusy(path);
    setError('');
    try {
      if (path === 'diagnostics') setReport(await readReport(path));
      else setSeo(await readReport(path));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể tải.');
    } finally {
      setBusy('');
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    readReport('diagnostics', controller.signal)
      .then(setReport)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không thể tải.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy('');
      });
    return () => controller.abort();
  }, []);
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ performance: report, seo }, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hieu-nang-seo-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <div className="panel stack">
        <h2>Hiệu năng thực tế · 7 ngày gần nhất</h2>
        <p>
          LCP ≤ 2,5 giây · INP ≤ 200 ms · CLS ≤ 0,1. Bảng hiển thị phân vị 75 (p75) theo nhóm trang và thiết bị. NAV là
          thời gian từ bấm liên kết đến khi giao diện trang mới được vẽ; API là thời gian yêu cầu từ trình duyệt. Đây là
          mẫu đo gửi từ trình duyệt, có thể bị chặn hoặc sai lệch, không dùng để đối soát giao dịch.
        </p>
        <p>
          Chỉ lưu đường dẫn mẫu (chi tiết sản phẩm/bài viết được gộp thành :id), loại thiết bị và thời gian; không lưu
          query, điện thoại, nội dung đơn hay định danh người dùng. Tôn trọng Do Not Track. Giữ tối đa 20.000 mẫu/30
          ngày; báo cáo đọc tối đa 10.000 mẫu gần nhất trong 7 ngày.
        </p>
        <div className="review-actions">
          <button className="button small" disabled={!!busy} onClick={() => load('diagnostics')}>
            Làm mới số đo
          </button>
          <button className="button outline small" disabled={!report} onClick={download}>
            Tải báo cáo JSON
          </button>
        </div>
        {report && (
          <>
            <p>
              {report.total} mẫu đo. {report.total < 20 ? 'Chưa đủ mẫu để kết luận xu hướng.' : ''}
            </p>
            {report.groups.length ? (
              <div
                className="table-wrap"
                role="region"
                aria-label="Số đo tốc độ, cuộn ngang để xem đầy đủ"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th>Trang</th>
                      <th>Chỉ số</th>
                      <th>Thiết bị</th>
                      <th>Mẫu</th>
                      <th>p75</th>
                      <th>Mức</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.groups.map((g) => (
                      <tr key={g.name + g.path + g.device}>
                        <td>{g.path}</td>
                        <td>
                          {g.name} · {labels[g.name]}
                        </td>
                        <td>{g.device}</td>
                        <td>{g.count}</td>
                        <td>
                          {g.p75.toFixed(g.name === 'CLS' ? 3 : 0)}
                          {g.name === 'CLS' ? '' : ' ms'}
                        </td>
                        <td>
                          {g.rating === 'good' ? 'Tốt' : g.rating === 'poor' ? 'Chậm / cần sửa' : 'Cần cải thiện'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>
                Chưa có số đo. Dữ liệu xuất hiện sau khi khách tải, tương tác và rời trang. LCP/INP/CLS tính theo vòng
                đời tài liệu; không gán lại Core Web Vitals cho từng lần chuyển trang.
              </p>
            )}
          </>
        )}
      </div>
      <div className="panel stack">
        <h2>Kiểm tra SEO kỹ thuật</h2>
        <p>
          Quét tối đa 40 trang đã xuất bản: HTTP, tiêu đề, mô tả, canonical, H1, robots, viewport, alt và JSON-LD. Báo
          cáo không thay cho Google Rich Results Test hoặc Search Console.
        </p>
        <button className="button small" disabled={!!busy} onClick={() => load('seo-audit')}>
          {busy === 'seo-audit' ? 'Đang kiểm tra các trang…' : 'Chạy kiểm tra SEO'}
        </button>
        {seo && (
          <>
            <p>
              Kiểm tra lúc {new Date(seo.at).toLocaleString('vi-VN')}. {seo.scope}
            </p>
            <div className="review-actions">
              {seo.files.map((f) => (
                <a key={f.path} className="text-link" href={f.path} target="_blank" rel="noreferrer">
                  {f.path} · {f.ok ? 'Đạt' : 'Cần kiểm tra'}
                </a>
              ))}
            </div>
            {seo.pages.map((p) => (
              <details key={p.path}>
                <summary>
                  {p.path} · {'title' in p ? `${p.passed}/${p.total} kiểm tra đạt · ${p.responseMs} ms` : p.error}
                </summary>
                {!('title' in p) ? (
                  <p>{p.error}</p>
                ) : (
                  <>
                    <p>
                      <strong>{p.title}</strong>
                      <br />
                      {p.description}
                    </p>
                    <p>
                      Canonical: {p.canonical}
                      <br />
                      Schema: {p.types.join(', ')}
                    </p>
                    {p.checks.map((c) => (
                      <p key={c.label}>
                        {c.ok ? '✓' : '!'} {c.label}
                      </p>
                    ))}
                  </>
                )}
              </details>
            ))}
          </>
        )}
      </div>
      <div className="panel stack">
        <h2>Công cụ chuyên sâu</h2>
        <a
          className="text-link"
          href={'https://pagespeed.web.dev/analysis?url=' + encodeURIComponent(SITE_URL)}
          target="_blank"
          rel="noreferrer"
        >
          PageSpeed Insights · Lighthouse
        </a>
        <a
          className="text-link"
          href={
            'https://search.google.com/test/rich-results?url=' + encodeURIComponent(SITE_URL + '/san-pham/com-tuoi')
          }
          target="_blank"
          rel="noreferrer"
        >
          Google Rich Results Test
        </a>
        <a
          className="text-link"
          href={'https://validator.schema.org/#url=' + encodeURIComponent(SITE_URL)}
          target="_blank"
          rel="noreferrer"
        >
          Schema.org Validator
        </a>
        <a className="text-link" href="https://search.google.com/search-console" target="_blank" rel="noreferrer">
          Google Search Console
        </a>
        <p>
          Search Console cần xác minh quyền sở hữu bằng tài khoản Google của bạn; website chưa tự kết nối dữ liệu Search
          Console. Lighthouse có thể chạy bằng lệnh npm run audit:web để lưu báo cáo HTML/JSON.
        </p>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {busy && <p role="status">Đang tải báo cáo…</p>}
    </>
  );
}
