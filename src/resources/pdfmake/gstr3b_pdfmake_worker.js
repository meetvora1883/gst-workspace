/* Persistent stdio Node.js worker keeping pdfmake.min.1.2.js + vfs_fonts.js
 * loaded in memory for fast single and bulk GSTR-3B PDF generation.
 */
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

function nval(v) {
  if (v === null || v === undefined || v === '') return 'N/A';
  if (v === '-') return '-';
  var num = Number(v);
  if (isNaN(num)) return 'N/A';
  return num.toFixed(2);
}

function cellNum(v) {
  var s = nval(v);
  return { text: s, alignment: s === '-' ? 'center' : 'right', fontSize: 9 };
}

function subHdr(text) {
  return {
    marginTop: 10,
    layout: 'noBorders',
    table: { widths: ['*'], body: [[{ text: text, style: 'subheader' }]] }
  };
}

function hdrCell(text, extra) {
  var c = { text: text, bold: true, fillColor: '#F2F2F2', fontSize: 9 };
  if (extra) {
    for (var k in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, k)) c[k] = extra[k];
    }
  }
  return c;
}

function makeTable61Rows(rowsObj) {
  var heads = ['Integrated tax', 'Central tax', 'State/UT tax', 'Cess'];
  return heads.map(function (h) {
    var r = rowsObj[h] || {};
    return [
      { text: h, fontSize: 9 },
      cellNum(r.tax_payable),
      cellNum(r.adj_neg),
      cellNum(r.net_payable),
      cellNum(r.itc_i),
      cellNum(r.itc_c),
      cellNum(r.itc_s),
      cellNum(r.itc_cs),
      cellNum(r.cash_tx),
      cellNum(r.cash_intr),
      cellNum(r.cash_fee)
    ];
  });
}

function buildDocDefinition(d) {
  var sup = d.sup || {};
  var eco = d.eco || {};
  var inter = d.inter || {};
  var itc = d.itc || {};
  var inw = d.inw || {};
  var intr = d.intr || {};
  var breakups = d.breakups || [];

  var contents = [
    { text: 'Form GSTR-3B', style: 'header' },
    { text: '[See rule 61(5)]', style: ['italicText', 'centerAlign'] },
    {
      marginTop: 20,
      marginLeft: 360,
      layout: {
        hLineWidth: function () { return 0.5; },
        vLineWidth: function () { return 0.5; }
      },
      table: {
        widths: [75, 100],
        body: [
          [{ text: 'Year', bold: true, fontSize: 9, fillColor: '#FAD2B1' }, { text: d.fy || 'N/A', fontSize: 9 }],
          [{ text: 'Period', bold: true, fontSize: 9, fillColor: '#FAD2B1' }, { text: d.fm || 'N/A', fontSize: 9 }]
        ]
      }
    },
    {
      marginTop: 20,
      layout: {
        hLineWidth: function () { return 0.5; },
        vLineWidth: function () { return 0.5; }
      },
      table: {
        widths: [200, '*'],
        body: [
          [{ text: 'GSTIN of the supplier', style: 'leftAlign', fontSize: 8, fillColor: '#FAD2B1' }, { text: d.gstin || 'N/A', fontSize: 8 }],
          [{ text: '2(a). Legal name of the registered person', style: 'leftAlign', fontSize: 8, fillColor: '#FAD2B1' }, { text: d.lglnm || 'N/A', fontSize: 8 }],
          [{ text: '2(b). Trade name, if any', style: 'leftAlign', fontSize: 8, fillColor: '#FAD2B1' }, { text: d.trdnm || 'N/A', fontSize: 8 }],
          [{ text: '2(c). ARN', style: 'leftAlign', fontSize: 8, fillColor: '#FAD2B1' }, { text: d.arn || 'N/A', fontSize: 8 }],
          [{ text: '2(d). Date of ARN', style: 'leftAlign', fontSize: 8, fillColor: '#FAD2B1' }, { text: d.arnDt || 'N/A', fontSize: 8 }]
        ]
      }
    },
    { marginTop: 5, marginLeft: 440, text: '(Amount in \u20B9 for all tables)', fontSize: 8 },
    subHdr('3.1 Details of Outward supplies and inward supplies liable to reverse charge (other than those covered by Table 3.1.1)'),
    {
      style: 'tableExample',
      table: {
        body: [
          [hdrCell('Nature of Supplies'), hdrCell('Total taxable value'), hdrCell('Integrated tax'), hdrCell('Central tax'), hdrCell('State/UT tax'), hdrCell('Cess')],
          [{ text: '(a) Outward taxable supplies (other than zero rated, nil rated and exempted)', fontSize: 9 }, cellNum(sup.osup_det.txval), cellNum(sup.osup_det.iamt), cellNum(sup.osup_det.camt), cellNum(sup.osup_det.samt), cellNum(sup.osup_det.csamt)],
          [{ text: '(b) Outward taxable supplies (zero rated)', fontSize: 9 }, cellNum(sup.osup_zero.txval), cellNum(sup.osup_zero.iamt), cellNum('-'), cellNum('-'), cellNum(sup.osup_zero.csamt)],
          [{ text: '(c ) Other outward supplies (nil rated, exempted)', fontSize: 9 }, cellNum(sup.osup_nil_exmp.txval), cellNum('-'), cellNum('-'), cellNum('-'), cellNum('-')],
          [{ text: '(d) Inward supplies (liable to reverse charge)', fontSize: 9 }, cellNum(sup.isup_rev.txval), cellNum(sup.isup_rev.iamt), cellNum(sup.isup_rev.camt), cellNum(sup.isup_rev.samt), cellNum(sup.isup_rev.csamt)],
          [{ text: '(e) Non-GST outward supplies', fontSize: 9 }, cellNum(sup.osup_nongst.txval), cellNum('-'), cellNum('-'), cellNum('-'), cellNum('-')]
        ]
      }
    },
    subHdr('3.1.1 Details of Supplies notified under section 9(5) of the CGST Act, 2017 and corresponding provisions in IGST/UTGST/SGST Acts'),
    {
      style: 'tableExample',
      table: {
        body: [
          [hdrCell('Nature of Supplies'), hdrCell('Total taxable value'), hdrCell('Integrated tax'), hdrCell('Central tax'), hdrCell('State/UT tax'), hdrCell('Cess')],
          [{ text: '(i) Taxable supplies on which electronic commerce operator pays tax u/s 9(5) [to be furnished by electronic commerce operator]', fontSize: 9 }, cellNum(eco.eco_sup.txval), cellNum(eco.eco_sup.iamt), cellNum(eco.eco_sup.camt), cellNum(eco.eco_sup.samt), cellNum(eco.eco_sup.csamt)],
          [{ text: '(ii) Taxable supplies made by registered person through electronic commerce operator, on which electronic commerce operator is required to pay tax u/s 9(5) [to be furnished by registered person making supplies through electronic commerce operator]', fontSize: 9 }, cellNum(eco.eco_reg_sup.txval), cellNum('-'), cellNum('-'), cellNum('-'), cellNum('-')]
        ]
      }
    },
    subHdr('3.2 Out of supplies made in 3.1 (a) and 3.1.1 (i) above, details of inter-state supplies made'),
    {
      style: 'tableExample',
      table: {
        widths: ['*', '*', '*'],
        body: [
          [hdrCell('Nature of Supplies'), hdrCell('Total taxable value'), hdrCell('Integrated tax')],
          [{ text: 'Supplies made to Unregistered Persons', fontSize: 9 }, cellNum(inter.unreg_tx), cellNum(inter.unreg_ig)],
          [{ text: 'Supplies made to Composition Taxable Persons', fontSize: 9 }, cellNum(inter.comp_tx), cellNum(inter.comp_ig)],
          [{ text: 'Supplies made to UIN holders', fontSize: 9 }, cellNum(inter.uin_tx), cellNum(inter.uin_ig)]
        ]
      }
    },
    subHdr('4. Eligible ITC'),
    {
      style: 'tableExample',
      table: {
        widths: ['55%', '12%', '12%', '12%', '9%'],
        body: [
          [hdrCell('Details'), hdrCell('Integrated tax'), hdrCell('Central tax'), hdrCell('State/UT tax'), hdrCell('Cess')],
          [{ text: 'A. ITC Available (whether in full or part)', bold: true, fontSize: 9 }, { text: '', fontSize: 9 }, { text: '', fontSize: 9 }, { text: '', fontSize: 9 }, { text: '', fontSize: 9 }],
          [{ text: '(1) Import of goods', fontSize: 9 }, cellNum(itc.impg.iamt), cellNum(itc.impg.camt), cellNum(itc.impg.samt), cellNum(itc.impg.csamt)],
          [{ text: '(2) Import of services', fontSize: 9 }, cellNum(itc.imps.iamt), cellNum(itc.imps.camt), cellNum(itc.imps.samt), cellNum(itc.imps.csamt)],
          [{ text: '(3) Inward supplies liable to reverse charge (other than 1 & 2 above)', fontSize: 9 }, cellNum(itc.isrc.iamt), cellNum(itc.isrc.camt), cellNum(itc.isrc.samt), cellNum(itc.isrc.csamt)],
          [{ text: '(4) Inward supplies from ISD', fontSize: 9 }, cellNum(itc.isd.iamt), cellNum(itc.isd.camt), cellNum(itc.isd.samt), cellNum(itc.isd.csamt)],
          [{ text: '(5) All other ITC', fontSize: 9 }, cellNum(itc.oth.iamt), cellNum(itc.oth.camt), cellNum(itc.oth.samt), cellNum(itc.oth.csamt)],
          [{ text: 'B. ITC Reversed', bold: true, fontSize: 9 }, { text: '', fontSize: 9 }, { text: '', fontSize: 9 }, { text: '', fontSize: 9 }, { text: '', fontSize: 9 }],
          [{ text: '(1) As per rules 38,42 & 43 of CGST Rules and section 17(5)', fontSize: 9 }, cellNum(itc.rev_rul.iamt), cellNum(itc.rev_rul.camt), cellNum(itc.rev_rul.samt), cellNum(itc.rev_rul.csamt)],
          [{ text: '(2) Others', fontSize: 9 }, cellNum(itc.rev_oth.iamt), cellNum(itc.rev_oth.camt), cellNum(itc.rev_oth.samt), cellNum(itc.rev_oth.csamt)],
          [{ text: 'C. Net ITC available (A-B)', bold: true, fontSize: 9 }, cellNum(itc.net.iamt), cellNum(itc.net.camt), cellNum(itc.net.samt), cellNum(itc.net.csamt)],
          [{ text: '(D) Other Details', bold: true, fontSize: 9 }, cellNum(itc.inlg_tot.iamt), cellNum(itc.inlg_tot.camt), cellNum(itc.inlg_tot.samt), cellNum(itc.inlg_tot.csamt)],
          [{ text: '(1) ITC reclaimed which was reversed under Table 4(B)(2) in earlier tax period', fontSize: 9 }, cellNum(itc.inlg_rul.iamt), cellNum(itc.inlg_rul.camt), cellNum(itc.inlg_rul.samt), cellNum(itc.inlg_rul.csamt)],
          [{ text: '(2) Ineligible ITC under section 16(4) & ITC restricted due to PoS rules', fontSize: 9 }, cellNum(itc.inlg_oth.iamt), cellNum(itc.inlg_oth.camt), cellNum(itc.inlg_oth.samt), cellNum(itc.inlg_oth.csamt)]
        ]
      }
    },
    subHdr('5 Values of exempt, nil-rated and non-GST inward supplies'),
    {
      style: 'tableExample',
      table: {
        widths: ['60%', '*', '*'],
        body: [
          [hdrCell('Nature of Supplies'), hdrCell('Inter- State supplies'), hdrCell('Intra- State supplies')],
          [{ text: 'From a supplier under composition scheme, Exempt, Nil rated supply', fontSize: 9 }, cellNum(inw.comp_inter), cellNum(inw.comp_intra)],
          [{ text: 'Non GST supply', fontSize: 9 }, cellNum(inw.nongst_inter), cellNum(inw.nongst_intra)]
        ]
      }
    },
    subHdr('5.1 Interest and Late fee for previous tax period'),
    {
      style: 'tableExample',
      table: {
        widths: ['*', '*', '*', '*', '*'],
        body: [
          [hdrCell('Details'), hdrCell('Integrated tax'), hdrCell('Central tax'), hdrCell('State/UT tax'), hdrCell('Cess')],
          [{ text: 'System computed Interest', fontSize: 9 }, cellNum(intr.sys_iamt), cellNum(intr.sys_camt), cellNum(intr.sys_samt), cellNum(intr.sys_csamt)],
          [{ text: 'Interest Paid', fontSize: 9 }, cellNum(intr.paid_iamt), cellNum(intr.paid_camt), cellNum(intr.paid_samt), cellNum(intr.paid_csamt)],
          [{ text: 'Late fee', fontSize: 9 }, cellNum('-'), cellNum(intr.fee_camt), cellNum(intr.fee_samt), cellNum('-')]
        ]
      }
    },
    subHdr('6.1 Payment of tax'),
    {
      style: 'tableExample',
      table: {
        widths: ['9%', '9%', '10%', '9%', '9%', '9%', '9%', '9%', '9%', '9%', '9%'],
        body: [
          [
            hdrCell('Description', { rowSpan: 2 }),
            hdrCell('Tax payable', { rowSpan: 2 }),
            hdrCell('Adjustment of negative liability of previous tax period', { rowSpan: 2 }),
            hdrCell('Net Tax Payable', { rowSpan: 2 }),
            hdrCell('Tax paid through ITC', { colSpan: 4, alignment: 'center' }),
            {}, {}, {},
            hdrCell('Tax paid in cash', { rowSpan: 2 }),
            hdrCell('Interest paid in cash', { rowSpan: 2 }),
            hdrCell('Late fee paid in cash', { rowSpan: 2 })
          ],
          [
            hdrCell('Description'), hdrCell('Tax payable'), hdrCell('Adjustment of negative liability of previous tax period'), hdrCell('Net Tax Payable'),
            hdrCell('Integrated tax'), hdrCell('Central tax'), hdrCell('State/UT tax'), hdrCell('Cess'),
            hdrCell('Tax paid in cash'), hdrCell('Interest paid in cash'), hdrCell('Late fee paid in cash')
          ],
          [{ text: '(A) Other than reverse charge', style: 'tableHeader', colSpan: 11, alignment: 'left', fontSize: 9 }, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}]
        ].concat(makeTable61Rows(d.m30002 || {})).concat([
          [{ text: '(B) Reverse charge and supplies made u/s 9(5)', style: 'tableHeader', colSpan: 11, alignment: 'left', fontSize: 9 }, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}]
        ]).concat(makeTable61Rows(d.m30003 || {}))
      }
    }
  ];

  var liabBody = [[hdrCell('Period'), hdrCell('Integrated tax'), hdrCell('Central tax'), hdrCell('State/UT tax'), hdrCell('Cess')]];
  if (breakups.length) {
    breakups.forEach(function (b) {
      liabBody.push([
        { text: b.period || 'N/A', alignment: 'left', fontSize: 9 },
        cellNum(b.iamt), cellNum(b.camt), cellNum(b.samt), cellNum(b.csamt)
      ]);
    });
  } else {
    liabBody.push([{ text: 'N/A', colSpan: 5, fontSize: 9 }, {}, {}, {}, {}]);
  }
  contents.push({
    marginTop: 5,
    layout: 'noBorders',
    table: { widths: ['100%'], body: [[{ text: 'Breakup of tax liability declared (for interest computation)', style: 'subheader' }]] }
  });
  contents.push({
    style: 'tableExample',
    table: { widths: ['20%', '20%', '20%', '20%', '20%'], body: liabBody }
  });

  if (d.filedVerified) {
    contents.push({ text: 'Verification:', bold: true, fontSize: 10 });
    contents.push({ text: 'I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my knowledge and belief and nothing has been concealed there from.', fontSize: 9 });
    contents.push({
      marginTop: 10,
      style: 'tableExample',
      layout: 'noBorders',
      table: {
        widths: ['*', '50%'],
        body: [[
          { layout: 'noBorders', table: { widths: ['*'], body: [[{ text: 'Date: ' + (d.arnDt || 'N/A'), fontSize: 9 }]] } },
          {
            layout: 'noBorders',
            table: {
              widths: ['*'],
              body: [
                [{ layout: 'noBorders', table: { widths: ['*', '*'], body: [[{ text: 'Name of Authorized Signatory', fontSize: 9 }, { text: '', fontSize: 9 }], [{ text: d.authSig || 'N/A', fontSize: 9 }, { text: '', fontSize: 9 }]] } }],
                [{ layout: 'noBorders', table: { widths: ['*', '*'], body: [[{ text: 'Designation /Status', fontSize: 9 }, { text: '', fontSize: 9 }], [{ text: d.desig || 'N/A', fontSize: 9 }, { text: '', fontSize: 9 }]] } }]
              ]
            }
          }
        ]]
      }
    });
  }

  var dd = {
    pageSize: 'A4',
    pageOrientation: 'portrait',
    pageMargins: [20, 40],
    content: contents,
    styles: {
      header: { fontSize: 18, bold: true, margin: [10, 0, 0, 10], alignment: 'center' },
      subheader: { fillColor: '#FDE9D9', fontSize: 10, bold: true, marginLeft: 5 },
      tableExample: { margin: [0, 5, 0, 15] },
      italicText: { italics: true },
      centerAlign: { alignment: 'center' },
      rightAlign: { alignment: 'right' },
      leftAlign: { alignment: 'left' },
      tableHeader: { bold: true, fontSize: 9, color: 'black' }
    }
  };
  if (d.filedVerified) {
    dd.watermark = { text: '  FILED ', color: 'grey', opacity: 0.3, fontSize: 150 };
  }
  return dd;
}

var rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', function (line) {
  if (!line || !line.trim()) return;
  var req;
  try {
    req = JSON.parse(line);
  } catch (e) {
    process.stdout.write(JSON.stringify({ ok: false, error: e.message }) + '\n');
    return;
  }
  try {
    var dd = buildDocDefinition(req.payload);
    pdfMake.createPdf(dd).getBase64(function (b64) {
      process.stdout.write(JSON.stringify({ id: req.id, ok: true, b64: b64 }) + '\n');
    });
  } catch (err) {
    process.stdout.write(JSON.stringify({ id: req.id, ok: false, error: err.message }) + '\n');
  }
});
