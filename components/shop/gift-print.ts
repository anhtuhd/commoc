import type { Gift } from './pos';
import { dayVN } from '../../lib/shop/retail';
import { money } from './context';

export function giftStatus(g: Gift, old: boolean) {
  return [
    old ? 'Bản cũ' : g.number ? 'Đã tạo đơn' : g.approvedBy ? 'Đã duyệt' : g.preliminary ? '' : 'Nháp',
    g.preliminary ? 'Sơ bộ · Chưa xác nhận giao' : '',
    g.expires < dayVN() ? 'Hết hạn' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

// Construct a separate document from customer-facing fields only.
export function printGift(g: Gift, brand: string, old: boolean) {
  const w = window.open('', '_blank');
  if (!w) {
    alert('Hãy cho phép mở cửa sổ in.');
    return;
  }
  w.opener = null;
  const d = w.document;
  d.documentElement.lang = 'vi';
  d.title = 'Báo giá ' + brand + ' V' + g.version;
  function add(tag: string, value: string, parent: HTMLElement = d.body) {
    const el = d.createElement(tag);
    el.textContent = value;
    parent.appendChild(el);
    return el;
  }
  add(
    'style',
    `
@page{size:A4;margin:14mm}
body{font:10.5pt/1.38 Arial,sans-serif;max-width:178mm;margin:24px auto;padding:12px;color:#203d32;overflow-wrap:anywhere}
h1{font: bold 24pt Georgia;margin:0;border-bottom:2px solid}
h2{font-size:14pt}table{border-collapse:collapse;width:100%;table-layout:fixed}
td,th{text-align:right;border-bottom:1px solid #bbc9c1;padding:5px 4px}
td:first-child,th:first-child{text-align:left;width:45%}
th:nth-child(2){width:9%}
tr,section{break-inside:avoid}thead{display:table-header-group}
section{text-align:right}button{padding:10px}
@media print{button{display:none}body{margin:0;padding:0}}
`,
    d.head,
  );
  add('button', 'In / Lưu PDF').onclick = () => w.print();
  add('h1', brand);
  add('h2', 'Báo giá quà tặng · V' + g.version);
  add('strong', giftStatus(g, old) + ' · Hạn ' + g.expires);
  const { customer, delivery } = g.cart;
  add('p', customer.name + ' · ' + customer.phone + ' · ' + customer.address);
  add(
    'p',
    (delivery ? delivery.date + ' · ' + delivery.slot : 'Chưa chọn ca giao') + ' · ' + g.boxes + ' hộp · ' + g.pack,
  );
  if (g.card) add('p', 'Thiệp · ' + g.card);
  const table = add('table', '');
  const head = add('tr', '', add('thead', '', table));
  for (const col of ['Sản phẩm và tùy chọn', 'SL', 'Đơn giá', 'Thành tiền']) add('th', col, head);
  const body = add('tbody', '', table);
  for (const i of g.price.items) {
    const row = add('tr', '', body);
    for (const value of [
      [i.name, i.unit, ...(i.options || []).map((x) => x.name)].filter(Boolean).join(' · '),
      String(i.quantity),
      money(i.price),
      money(i.price * i.quantity),
    ])
      add('td', value, row);
  }
  const totals = add('section', '');
  add(
    'p',
    'Tiền hàng ' +
      money(g.price.subtotal) +
      ' · Phí giao ' +
      money(g.price.shipping) +
      ' · Giảm ' +
      money(g.price.discount),
    totals,
  );
  add('h2', 'Tổng cộng ' + money(g.price.total), totals);
  add('p', 'Giá và lịch giao được kiểm tra lại khi xác nhận đơn.', totals);
  w.focus();
  w.print();
}
