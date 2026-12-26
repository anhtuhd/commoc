import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { workbook } from '../lib/shop/workbook.ts';
import { closingSheet, filterClosing, summarize, vnStamp, type Row } from '../lib/shop/closing.ts';
const rows = [
  { kind: 'order', date: '2026-01-01', at: '2025-12-31T17:00:00Z', code: 'A', shift: 'A', cash: 100, sales: 100 },
  { kind: 'order', code: 'B', shift: 'B', bank: 200, refund: 50 },
  {
    kind: 'order',
    code: 'C',
    shift: 'C',
    cod: 300,
    pending: 300,
    issue: 'COD chưa khớp',
    follow: { owner: 'boss', name: '=SUM(1,2)', evidence: '+1&<2', at: '2026-01-01T16:59:59Z' },
  },
  { kind: 'count', code: 'D', shift: 'C', issue: 'Lệch kiểm kho', delta: -1 },
] as Row[];
test('cash movements, pending COD and stock have distinct totals', () => {
  assert.deepEqual(summarize(rows), {
    sales: 100,
    cash: 100,
    bank: 200,
    cod: 300,
    pending: 300,
    refund: 50,
    net: 550,
    issues: 2,
  });
  assert.deepEqual(filterClosing(rows, 'C', 'boss'), [rows[2]]);
  assert.deepEqual(filterClosing(rows, '', 'unassigned'), [rows[3]]);
  assert.equal(vnStamp(rows[0].at), '2026-01-01 00:00:00.000');
});
test('closing workbook keeps evidence as literal text and exact numeric amounts', () => {
  const sheet = closingSheet('2026-01-01', rows);
  const xml = strFromU8(unzipSync(workbook(sheet))['xl/worksheets/sheet1.xml']);
  assert.doesNotMatch(xml, /<f[ >]/);
  assert.match(xml, />=SUM\(1,2\)</);
  assert.match(xml, /\+1&amp;&lt;2/);
  assert.match(xml, /2026-01-01 23:59:59.000/);
  assert.match(xml, /<v>550<\/v>/);
  assert.deepEqual(
    sheet.slice(2, -1).map((r) => r[2]),
    ['A', 'B', 'C', 'D'],
  );
});
