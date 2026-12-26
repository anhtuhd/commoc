export type Owner = { id: string; name: string };
type RecordBase = {
  id: string;
  day: string;
  shift: string;
  at: string;
  by: string;
  owner: string;
  name: string;
  reason: string;
  evidence: string;
};
export type Follow = RecordBase & { key: string; code: string; issue: string; done: boolean };
export type Row = {
  key: string;
  kind: 'order' | 'count' | 'waste';
  code: string;
  shift: string;
  date: string;
  at: string;
  issue?: string;
  follow?: Follow;
  by?: string;
  scope?: string;
  product?: string;
  material?: string;
  channel?: string;
  status?: string;
  payment?: string;
  method?: string;
  total?: number;
  paidAt?: string;
  refundedAt?: string;
  sales?: number;
  cash?: number;
  bank?: number;
  cod?: number;
  pending?: number;
  refund?: number;
  balance?: number;
  actual?: number;
  delta?: number;
  waste?: number;
};
export const methods = ['cash', 'bank', 'cod'] as const;
export const labels = { cash: 'Tiền mặt', bank: 'Chuyển khoản', cod: 'COD' };
export type Snapshot = RecordBase & Record<(typeof methods)[number], number> & { rows: Row[] };
export type Closing = {
  day: string;
  revision: string;
  rows: Row[];
  owners: Owner[];
  events: Follow[];
  history: Snapshot[];
};

export function summarize(rows: Row[]) {
  const sum = (key: 'sales' | 'cash' | 'bank' | 'cod' | 'pending' | 'refund') =>
    rows.reduce((n, r) => n + (r[key] ?? 0), 0);
  const cash = sum('cash'),
    bank = sum('bank'),
    cod = sum('cod'),
    refund = sum('refund');
  return {
    sales: sum('sales'),
    cash,
    bank,
    cod,
    pending: sum('pending'),
    refund,
    net: cash + bank + cod - refund,
    issues: rows.filter((r) => r.issue).length,
  };
}
export function filterClosing(rows: Row[], shift: string, owner: string, query = '', issue = '') {
  const match = query.trim().toLocaleLowerCase('vi');

  return rows.filter(
    (r) =>
      (!shift || r.shift === shift) &&
      (!issue || (issue === 'open' ? !!r.issue : r.issue === issue)) &&
      (!match ||
        [r.code, r.product, r.material, r.follow?.name, r.follow?.evidence].some((s) =>
          s?.toLocaleLowerCase('vi').includes(match),
        )) &&
      (!owner || (owner === 'unassigned' ? !r.follow && r.issue : r.follow?.owner === owner)),
  );
}
export function vnStamp(value?: string) {
  if (!value) return '';
  const stamp = new Date(Date.parse(value) + 7 * 3600000);
  return Number.isFinite(stamp.valueOf()) ? stamp.toISOString().slice(0, 23).replace('T', ' ') : '';
}
export function closingSheet(day: string, rows: Row[], saved?: Snapshot) {
  const t = summarize(rows);
  const sheet: (number | string)[][] = [
    ['Đối chiếu', day, 'Giờ Việt Nam', saved ? 'Đã chốt' : 'Hiện tại', 'Thu ròng', t.net, 'Cần đối chiếu', t.issues],
    [
      'Ngày nguồn',
      'Ca',
      'Mã',
      'Nhóm',
      'Doanh thu',
      'Tiền mặt',
      'Ngân hàng',
      'COD',
      'Hoàn',
      'COD chưa khớp',
      'Tồn sổ',
      'Kiểm',
      'Lệch',
      'Hao hụt',
      'Mã hàng',
      'Thời điểm nguồn',
      'Thời điểm thu',
      'Thời điểm hoàn',
      'Người kiểm',
      'Phụ trách',
      'Lý do',
      'Bằng chứng',
      'Ghi nhận bởi',
      'Lúc ghi nhận',
      'Theo dõi',
      'Kênh',
      'Trạng thái',
      'Thanh toán',
      'Phạm vi',
    ],
    ...rows.map((r) => [
      r.date,
      r.shift,
      r.code,
      r.issue || r.kind,
      r.sales ?? 0,
      r.cash ?? 0,
      r.bank ?? 0,
      r.cod ?? 0,
      r.refund ?? 0,
      r.pending ?? 0,
      r.balance ?? '',
      r.actual ?? '',
      r.delta ?? '',
      r.waste ?? '',
      r.product || r.material || '',
      vnStamp(r.at),
      vnStamp(r.paidAt),
      vnStamp(r.refundedAt),
      r.by || '',
      r.follow?.name || '',
      r.follow?.reason || '',
      r.follow?.evidence || '',
      r.follow?.by || '',
      vnStamp(r.follow?.at),
      r.follow ? (r.follow.done ? 'Đã xử lý' : 'Đang theo dõi') : '',
      r.channel || '',
      r.status || '',
      r.payment || '',
      r.scope || '',
    ]),
    ['Tổng', '', '', '', t.sales, t.cash, t.bank, t.cod, t.refund, t.pending],
  ];
  if (saved)
    sheet.push(
      ['Bàn giao', saved.shift || 'Cả ngày', vnStamp(saved.at), saved.by, saved.name, saved.reason, saved.evidence],
      ['Thực thu', '', '', '', '', saved.cash, saved.bank, saved.cod],
      ['Lệch', '', '', '', '', saved.cash - t.cash, saved.bank - t.bank, saved.cod - t.cod],
    );
  return sheet;
}
