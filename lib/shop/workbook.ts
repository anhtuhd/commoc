import { strToU8, zipSync } from 'fflate';

// Explicit inline strings keep customer-supplied values out of Excel formulas.
export function workbook(rows: (string | number)[][]) {
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  function relationship(type: string, path: string) {
    return strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
        rel +
        '/' +
        type +
        '" Target="' +
        path +
        '"/></Relationships>',
    );
  }
  const content = rows
    .map(
      (row) =>
        '<row>' +
        row
          .map((value) => {
            if (value === '') return '<c/>';
            if (typeof value === 'number' && Number.isFinite(value)) return '<c><v>' + value + '</v></c>';
            const s = String(value)
              .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
              .replaceAll('&', '&amp;')
              .replaceAll('<', '&lt;')
              .replaceAll('>', '&gt;');
            return '<c t="inlineStr"><is><t xml:space="preserve">' + s + '</t></is></c>';
          })
          .join('') +
        '</row>',
    )
    .join('');
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    '_rels/.rels': relationship('officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns="' +
        ns +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="Bán hàng" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': relationship('worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet xmlns="' +
        ns +
        '"><cols><col min="1" max="16" width="20" customWidth="1"/></cols><sheetData>' +
        content +
        '</sheetData></worksheet>',
    ),
  });
}
