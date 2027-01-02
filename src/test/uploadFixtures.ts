import { crc32, deflateRawSync } from 'node:zlib';

export function samplePdf(run = 'test') {
  let body = '%PDF-1.4\n';
  const content = [
    'BT /F1 20 Tf 56 720 Td (Northstar School - Permission Form) Tj',
    '/F1 13 Tf 0 -44 Td (Synthetic school trip to Moonstone Museum) Tj',
    '0 -26 Td (Friday, May 14 - 9:00 AM to 2:00 PM) Tj',
    '0 -50 Td (Parent approval: __________________________) Tj',
    '0 -48 Td /F1 10 Tf (Fictional fixture ' + run + ') Tj ET', ''
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let xref = 'xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((object, index) => {
    xref += String(body.length).padStart(10, '0') + ' 00000 n \n';
    body += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  });
  return Buffer.from(body + xref + 'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n' + body.length + '\n%%EOF\n');
}

// Generate a small synthetic ZIP without a runtime spreadsheet writer.
export function sampleWorkbook(extra: Record<string, string> = {}) {
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const sheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const parts = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="' + type + 'sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + type + 'worksheet+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="' + rel + '"><Relationship Id="r1" Type="' + office +
      '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<workbook xmlns="' + sheet + '" xmlns:r="' + office +
      '"><sheets><sheet name="Test" sheetId="1" r:id="r1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="' + rel + '"><Relationship Id="r1" Type="' +
      office + '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="' + sheet + '"><sheetData/></worksheet>',
    ...extra
  };
  const files: Buffer[] = [];
  const entries: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(parts)) {
    const raw = Buffer.from(content);
    const compressed = deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    local.copy(central, 6, 4);
    central.writeUInt32LE(offset, 42);
    entries.push(central, Buffer.from(name));
    files.push(local, Buffer.from(name), compressed);
    offset += local.length + name.length + compressed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length / 2, 8);
  end.writeUInt16LE(entries.length / 2, 10);
  const directory = Buffer.concat(entries);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, directory, end]);
}
