/* Persistent stdio Node.js worker for GSTR-1 Summary PDF */
'use strict';

var fs = require('fs');
var path = require('path');
var readline = require('readline');
var vm = require('vm');

var baseDir = __dirname;
var sandbox = {
  console: console,
  Buffer: Buffer,
  Uint8Array: Uint8Array,
  ArrayBuffer: ArrayBuffer,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  navigator: { userAgent: 'Mozilla/5.0' },
  document: {}
};
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);

vm.runInContext(fs.readFileSync(path.join(baseDir, 'pdfmake.min.1.2.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(baseDir, 'vfs_fonts.js'), 'utf8'), sandbox);

var pdfMake = sandbox.pdfMake;
var NAVY = '#1F4E78';
var LIGHT_BG = '#EFF6FF';
var BORDER = '#CBD5E1';

function fmtInr(v) {
  var n = Number(v || 0);
  if (isNaN(n)) return '0.00';
  var neg = n < 0;
  var fixed = Math.abs(n).toFixed(2);
  var parts = fixed.split('.');
  var intPart = parts[0];
  var decPart = parts[1];
  if (intPart.length > 3) {
    var last3 = intPart.slice(-3);
    var rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    intPart = rest + ',' + last3;
  }
  return (neg ? '-' : '') + intPart + '.' + decPart;
}

function hdrCell(txt, align) {
  return { text: txt, bold: true, fontSize: 8.5, color: '#FFFFFF', fillColor: NAVY, alignment: align || 'left', margin: [4, 5, 4, 5] };
}

function cell(txt, align, bold, fill) {
  return { text: String(txt == null ? '' : txt), fontSize: 8, bold: !!bold, fillColor: fill || null, alignment: align || 'left', margin: [4, 4, 4, 4] };
}

function buildDocDefinition(payload) {
  var bif = payload.bifurcation || {};
  var totals = payload.totals || {};
  var sections = payload.summary_sections || [];

  var body = [[
    hdrCell('Section / Table', 'left'),
    hdrCell('Records', 'right'),
    hdrCell('Invoice Value (₹)', 'right'),
    hdrCell('Taxable Value (₹)', 'right'),
    hdrCell('IGST (₹)', 'right'),
    hdrCell('CGST (₹)', 'right'),
    hdrCell('SGST (₹)', 'right'),
    hdrCell('Cess (₹)', 'right')
  ]];

  sections.forEach(function (s, idx) {
    var fill = idx % 2 === 1 ? '#F8FAFC' : null;
    body.push([
      cell(s.label || s.sec_name, 'left', false, fill),
      cell(s.ttl_rec || 0, 'right', false, fill),
      cell(fmtInr(s.ttl_val), 'right', false, fill),
      cell(fmtInr(s.ttl_tax), 'right', false, fill),
      cell(fmtInr(s.ttl_igst), 'right', false, fill),
      cell(fmtInr(s.ttl_cgst), 'right', false, fill),
      cell(fmtInr(s.ttl_sgst), 'right', false, fill),
      cell(fmtInr(s.ttl_cess), 'right', false, fill)
    ]);
  });

  body.push([
    cell('Total Outward Supplies', 'left', true, LIGHT_BG),
    cell(totals.records || 0, 'right', true, LIGHT_BG),
    cell(fmtInr(totals.val), 'right', true, LIGHT_BG),
    cell(fmtInr(totals.txval), 'right', true, LIGHT_BG),
    cell(fmtInr(totals.igst), 'right', true, LIGHT_BG),
    cell(fmtInr(totals.cgst), 'right', true, LIGHT_BG),
    cell(fmtInr(totals.sgst), 'right', true, LIGHT_BG),
    cell(fmtInr(totals.cess), 'right', true, LIGHT_BG)
  ]);

  return {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [24, 24, 24, 24],
    defaultStyle: { font: 'Roboto', fontSize: 8.5, color: '#0F172A' },
    content: [
      {
        table: {
          widths: ['*'],
          body: [[{
            text: 'FORM ' + (bif.return_form || 'GSTR-1') + ' — ' + (bif.filing_mode || 'Outward Supplies Summary'),
            bold: true, fontSize: 13, color: '#FFFFFF', fillColor: NAVY, alignment: 'center', margin: [8, 8, 8, 8]
          }]]
        },
        layout: 'noBorders',
        margin: [0, 0, 0, 10]
      },
      {
        table: {
          widths: [110, '*', 110, '*'],
          body: [
            [cell('GSTIN', 'left', true, LIGHT_BG), cell(payload.gstin || 'N/A'), cell('Financial Year', 'left', true, LIGHT_BG), cell(payload.fy || 'N/A')],
            [cell('Legal Name', 'left', true, LIGHT_BG), cell(payload.lglnm || 'N/A'), cell('Return Period', 'left', true, LIGHT_BG), cell((payload.fm || '') + ' (' + (payload.rtn_prd || '') + ')')],
            [cell('Trade Name', 'left', true, LIGHT_BG), cell(payload.trdnm || 'N/A'), cell('Filing Status / ARN', 'left', true, LIGHT_BG), cell((bif.filing_status || 'N/A') + (bif.arn ? ' • ' + bif.arn : ''))]
          ]
        },
        layout: { hLineColor: function () { return BORDER; }, vLineColor: function () { return BORDER; } },
        margin: [0, 0, 0, 12]
      },
      {
        table: {
          headerRows: 1,
          widths: ['*', 44, 72, 72, 64, 64, 64, 52],
          body: body
        },
        layout: { hLineColor: function () { return BORDER; }, vLineColor: function () { return BORDER; } }
      }
    ]
  };
}

var rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', function (line) {
  if (!line || !line.trim()) return;
  try {
    var msg = JSON.parse(line);
    var doc = buildDocDefinition(msg.payload || {});
    pdfMake.createPdf(doc).getBase64(function (b64) {
      process.stdout.write(JSON.stringify({ id: msg.id, ok: true, base64: b64 }) + '\n');
    });
  } catch (err) {
    process.stdout.write(JSON.stringify({ ok: false, error: String(err && err.message || err) }) + '\n');
  }
});
