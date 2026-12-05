/* Persistent stdio Node.js worker for Official GST Portal GSTR-2B Summary PDF */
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
var ORANGE = '#C65911';
var PEACH = '#F4B084';
var LIGHT_PEACH = '#FCE4D6';
var GREY = '#D9D9D9';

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

function fmtSlashDate(v) {
  var s = String(v || '').trim();
  if (!s || s === 'N/A') return 'N/A';
  return s.replace(/-/g, '/');
}

function hdrRow() {
  return [
    { text: 'S.no.', bold: true, color: '#FFFFFF', fillColor: NAVY, fontSize: 8.5, alignment: 'center' },
    { text: 'Heading', bold: true, color: '#FFFFFF', fillColor: NAVY, fontSize: 8.5, alignment: 'center' },
    { text: 'GSTR-3\nB table', bold: true, color: '#FFFFFF', fillColor: NAVY, fontSize: 8.5, alignment: 'center' },
    { text: 'Integrated Tax\n(₹)', bold: true, color: '#FFFFFF', fillColor: NAVY, fontSize: 8.5, alignment: 'center' },
    { text: 'Central Tax (₹)', bold: true, color: '#FFFFFF', fillColor: NAVY, fontSize: 8.5, alignment: 'center' },
    { text: 'State/UT Tax (₹)', bold: true, color: '#FFFFFF', fillColor: NAVY, fontSize: 8.5, alignment: 'center' },
    { text: 'Cess (₹)', bold: true, color: '#FFFFFF', fillColor: NAVY, fontSize: 8.5, alignment: 'center' },
    { text: 'Advisory', bold: true, color: '#FFFFFF', fillColor: NAVY, fontSize: 8.5, alignment: 'center' }
  ];
}

function addSection(body, srNo, heading, tbl, rec, advisory, detailsList, showTblOnDetails) {
  var r = rec || {};
  body.push([
    { text: srNo, fontSize: 8.5, alignment: 'center' },
    { text: heading, bold: true, fontSize: 8.5 },
    { text: tbl, bold: true, fontSize: 8.5, alignment: 'center' },
    { text: fmtInr(r.igst), fontSize: 8.5, alignment: 'right' },
    { text: fmtInr(r.cgst), fontSize: 8.5, alignment: 'right' },
    { text: fmtInr(r.sgst), fontSize: 8.5, alignment: 'right' },
    { text: fmtInr(r.cess), fontSize: 8.5, alignment: 'right' },
    { text: advisory || '', fontSize: 8 }
  ]);
  (detailsList || []).forEach(function (det, idx) {
    var dRec = det.rec || {};
    var isFirst = idx === 0;
    var srCell = isFirst
      ? { text: 'Details', rowSpan: detailsList.length, fontSize: 8.5, alignment: 'center' }
      : {};
    var tblCell = showTblOnDetails
      ? { text: det.tbl || '', fontSize: 8.5, alignment: 'center' }
      : { text: '', fillColor: GREY };
    var advCell = isFirst
      ? { text: '', rowSpan: detailsList.length, fillColor: GREY }
      : {};
    body.push([
      srCell,
      { text: det.label, fontSize: 8.5 },
      tblCell,
      { text: fmtInr(dRec.igst), fontSize: 8.5, alignment: 'right' },
      { text: fmtInr(dRec.cgst), fontSize: 8.5, alignment: 'right' },
      { text: fmtInr(dRec.sgst), fontSize: 8.5, alignment: 'right' },
      { text: fmtInr(dRec.cess), fontSize: 8.5, alignment: 'right' },
      advCell
    ]);
  });
}

function buildTableBlock(title, subtitle, body) {
  return [
    { text: title, style: 'subheader', margin: [0, 10, 0, 2] },
    { text: '(Amount in ₹ for all tables)', fontSize: 8.5, alignment: 'right', margin: [0, 0, 0, 4] },
    {
      layout: {
        hLineWidth: function () { return 0.6; },
        vLineWidth: function () { return 0.6; },
        hLineColor: function () { return '#333333'; },
        vLineColor: function () { return '#333333'; }
      },
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [36, 155, 52, 68, 68, 68, 52, '*'],
        body: body
      }
    }
  ];
}

function buildInstructions() {
  var instrRows = [
    [
      { text: 'Table No. and Heading', bold: true, fontSize: 8.5, alignment: 'center' },
      { text: 'Instructions', bold: true, fontSize: 8.5, alignment: 'center' }
    ],
    [{ text: 'ITC Available Summary', colSpan: 2, bold: true, fontSize: 8.5, alignment: 'center' }, {}],
    [
      { text: 'Table 3 Part A Section I\nAll other ITC - Supplies from registered persons other than reverse charge', fontSize: 8 },
      { text: 'i. This section consists of the details of supplies (other than those on which tax is to be paid on reverse charge basis), which have been declared and filed by your suppliers or by ECOs in their FORM GSTR-1/IFF and GSTR-5.\nii. This table displays only the supplies on which input tax credit is available.\niii. Negative credit, if any may arise due to amendment in B2B–Invoices, ECO–Documents and B2B–Debit notes. Such credit shall be net-off in Table 4(A)(5) of FORM GSTR-3B.', fontSize: 8 }
    ],
    [
      { text: 'Table 3 Part A Section II\nInward Supplies from ISD', fontSize: 8 },
      { text: 'i. This section consists of the details of supplies, which have been declared and filed by an input service distributor in their FORM GSTR-6.\nii. This table displays only the supplies on which ITC is available.\niii. Negative credit, if any, may arise due to amendment in ISD Amendments – Invoices. Such credit shall be net-off in table 4(A)(4) of FORM GSTR-3B.', fontSize: 8 }
    ],
    [
      { text: 'Table 3 Part A Section III\nInward Supplies liable for reverse charge', fontSize: 8 },
      { text: 'i. This section consists of the details of supplies on which tax is to be paid on reverse charge basis, which have been declared and filed by your suppliers in their FORM GSTR-1/IFF.\nii. This table provides only the supplies on which ITC is available.\niii. These supplies shall be declared in Table 3.1(d) of FORM GSTR-3B for payment of tax. Credit may be availed under Table 4(A)(3) of FORM GSTR-3B on payment of tax.\niv. Negative credit, if any, may arise due to amendment in B2B - Invoices (Reverse Charge) and B2B - Debit notes (Reverse Charge). Such credit shall be net-off in Table 4(A)(3) of FORM GSTR-3B.', fontSize: 8 }
    ],
    [
      { text: 'Table 3 Part A Section IV\nImport of Goods', fontSize: 8 },
      { text: 'i. This section provides the details of IGST paid by you on import of goods from overseas and SEZ units / developers on bill of entry and amendment thereof. These details are updated on near real time basis from the ICEGATE system.\nii. This table shall consist of data on the imports made by you (GSTIN) in the month for which GSTR-2B is being generated for.\niii. The ICEGATE reference date is the date from which the recipient is eligible to take input tax credit.\niv. The table also provides if the Bill of entry was amended.\nv. Information is provided in the tables based on data received from ICEGATE.', fontSize: 8 }
    ],
    [
      { text: 'Table 3 Part B Section I\nOthers', fontSize: 8 },
      { text: 'i. This section consists of the details of credit notes received and amendment thereof which have been declared and filed by your suppliers in their FORM GSTR-1/IFF and GSTR-5.\nii. This table provides only the credit notes on which ITC is available.\niii. These Credit Notes shall be net-off against relevant ITC available tables [Table 4A(3,4,5)] of FORM GSTR-3B. Liability against Credit Notes (Reverse Charge) shall be net-off in Table 3.1(d).', fontSize: 8 }
    ],
    [{ text: 'ITC Not Available Summary', colSpan: 2, bold: true, fontSize: 8.5, alignment: 'center' }, {}],
    [
      { text: 'Table 4 Part A Section I\nAll other ITC - Supplies from registered persons other than reverse charge', fontSize: 8 },
      { text: 'i. This section consists of the details of supplies (other than those on which tax is to be paid on reverse charge basis), which have been declared and filed by your suppliers or by ECOs in their FORM GSTR-1/IFF and GSTR-5.\nii. This table provides only the supplies on which ITC is not available.\niii. Such credit shall not be taken in FORM GSTR-3B. However, such credit shall be reported as ineligible ITC in Table 4(D)(2) of form GSTR-3B.', fontSize: 8 }
    ],
    [
      { text: 'Table 4 Part A Section II\nInward Supplies from ISD', fontSize: 8 },
      { text: 'i. This section consists of the details supplies, which have been declared and filed by an input service distributor in their FORM GSTR-6.\nii. This table provides only the supplies on which ITC is not available.\niii. Such credit shall not be taken in FORM GSTR-3B. However, such credit shall be reported as ineligible ITC in Table 4(D)(2) of form GSTR-3B.', fontSize: 8 }
    ],
    [
      { text: 'Table 4 Part A Section III\nInward Supplies liable for reverse charge', fontSize: 8 },
      { text: 'i. This section consists of the details of supplies liable for reverse charge, which have been declared and filed by your suppliers in their FORM GSTR-1/IFF.\nii. This table provides only the supplies on which ITC is not available.\niii. These supplies shall be declared in Table 3.1(d) of FORM GSTR-3B for payment of tax. However, credit will not be available on such supplies.\niv. Such credit shall be reported as ineligible ITC in Table 4(D)(2) of form GSTR-3B.', fontSize: 8 }
    ],
    [
      { text: 'Table 4 Part B Section I\nOthers', fontSize: 8 },
      { text: 'i. This section consists details the credit notes received and amendment thereof which have been declared and filed by your suppliers in their FORM GSTR-1/IFF and GSTR-5.\nii. This table provides only the credit notes on which ITC is not available.\niii. Such credit notes shall be net-off from relevant ITC available tables [Table 4A(3,4,5)] of form GSTR-3B.', fontSize: 8 }
    ],
    [
      { text: 'Table 5 Part A Section I\nITC Reversal on account of Rule 37A', fontSize: 8 },
      { text: 'i. Table 5 captures the summary of ITC to be reversed under Rule 37A on or before 30th November following the end of financial year in which the ITC in respect of such invoice or debit note has been availed for which supplier has not furnished FORM GSTR-3B.\nii. Credit auto populated in this table shall be reversed in FORM GSTR-3B and reported as ITC reversed in Table 4(B)(2) of FORM GSTR-3B.', fontSize: 8 }
    ],
    [{ text: 'ITC Rejected', colSpan: 2, bold: true, fontSize: 8.5, alignment: 'center' }, {}],
    [
      { text: 'Table 6 Part A Section I\nAll other ITC - Supplies from registered persons other than reverse charge', fontSize: 8 },
      { text: 'i. This section consists of the details of supplies and amendment thereof (other than those on which tax is to be paid on reverse charge basis), which have been declared and filed by your suppliers or by ECOs in their FORM GSTR-1/IFF, GSTR-1A and GSTR-5.\nii. This table displays the supplies which are rejected by you on IMS dashboard.\niii. ITC related to these records are not eligible to avail or net-off in FORM GSTR-3B.', fontSize: 8 }
    ],
    [
      { text: 'Table 6 Part A Section II\nInward Supplies from ISD', fontSize: 8 },
      { text: 'i. This section consists of the details of supplies and amendment thereof, which have been declared and filed by an input service distributor in their FORM GSTR-6.\nii. This table displays the supplies which are rejected by you on IMS dashboard.\niii. ITC related to these records are not eligible to avail or net-off in FORM GSTR-3B.', fontSize: 8 }
    ],
    [
      { text: 'Table 6 Part B Section I\nOthers', fontSize: 8 },
      { text: 'i. This section consists of the details of credit notes received and amendment thereof which have been declared and filed by your suppliers in their FORM GSTR-1/IFF, GSTR-1A and GSTR-5/ GSTR-6.\nii. This table displays the credit notes and amendment thereof which are rejected by you on IMS dashboard.\niii. ITC related to these credit notes and amendment thereof are not eligible to avail or net-off in FORM GSTR-3B.', fontSize: 8 }
    ]
  ];

  return [
    { text: 'Instructions:', fontSize: 10, bold: true, margin: [0, 14, 0, 6] },
    { text: '1. Terms Used :-', fontSize: 8.5, margin: [0, 0, 0, 3] },
    {
      text: 'a. ITC – Input tax credit\nb. B2B – Business to Business\nc. ISD – Input service distributor\nd. IMPG – Import of goods\ne. IMPGSEZ – Import of goods from SEZ\nf. ECO – E-Commerce Operator',
      fontSize: 8.5,
      margin: [18, 0, 0, 8]
    },
    {
      layout: { hLineWidth: function () { return 0.8; }, vLineWidth: function () { return 0.8; } },
      table: {
        widths: ['*'],
        body: [[{
          text: [
            { text: '2. Important Advisory:\n', bold: true, fontSize: 8.5 },
            { text: 'a. FORM GSTR-2B is a statement which has been generated on the basis of the information furnished by your suppliers or by ECOs in their respective FORMS GSTR-1/IFF, GSTR-1A, 5 and 6. Taxpayers are advised to refer FORM GSTR-2B for availing credit in FORM GSTR-3B. However, in case for additional details, they may refer to their respective FORM GSTR-2A (which is updated on near real time basis) for more details.\n', fontSize: 8 },
            { text: 'b. Input tax credit shall be indicated to be non-available in the following scenarios: -\n    i. Invoice or debit note for supply of goods or services or both where the recipient is not entitled to input tax credit as per the provisions of sub-section (4) of Section 16 of CGST Act, 2017.\n    ii. Invoice or debit note where the Supplier (GSTIN) and place of supply are in the same State while recipient is in another State.\nHowever, there may be other scenarios for which input tax credit may not be available to the taxpayers and the same has not been generated by the system. Taxpayers, should self-assess and reverse such credit in their FORM GSTR-3B.\n', fontSize: 8 },
            { text: 'c. Only those records will be part of FORM GSTR-2B, which are either Accepted or Deemed accepted on IMS dashboard. Records rejected on IMS dashboard will appear under Table 6 (ITC Rejected).', fontSize: 8 }
          ]
        }]]
      },
      margin: [0, 0, 0, 8]
    },
    {
      text: [
        '3. It may be noted that GSTR-2B will consist of all the GSTR-1/IFF and GSTR-1A, 5s and 6s being filed by your respective supplier or by ECOs.\n',
        '4. It also contains information on imports of goods from the ICEGATE system including data on imports from Special Economic Zones Units / Developers.\n',
        '5. It may be noted that reverse charge credit on import of services is not part of this statement and will be continued to be entered by taxpayers in Table 4(A)(2) of FORM GSTR-3B.\n',
        '6. Table 3 captures the summary of ITC available as on the date of generation of FORM GSTR-2B.\n',
        '7. Table 4 captures the summary of ITC not available as on the date of generation of FORM GSTR-2B.\n',
        '8. Table 5 captures the summary of ITC to be reversed under Rule 37A.\n',
        '9. Table 6 captures the summary of ITC rejected as on the date of generation of FORM GSTR-2B.\n',
        '10. Taxpayers are advised to ensure that the data generated in FORM GSTR-2B is reconciled with their own records and books of accounts.\n',
        '11. Details of invoices, credit notes, debit notes, ISD invoices, ISD credit and debit notes, bill of entries etc. will also be made available online and through download facility.\n',
        '12. There may be scenarios where a percentage of the applicable rate of tax may be notified by the Government.\n',
        '13. In case of rejection of Credit notes / amendments on IMS Dashboard, tax amount of such rejected records will be added back as liability in next GSTR-3B/GSTR-5/GSTR-6 of your supplier/distributor.\n',
        '14. Table wise instructions:'
      ],
      fontSize: 8,
      margin: [0, 0, 0, 6]
    },
    {
      layout: { hLineWidth: function () { return 0.6; }, vLineWidth: function () { return 0.6; } },
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [185, '*'],
        body: instrRows
      }
    }
  ];
}

function buildDocDefinition(d) {
  var sum = d.summary || {};
  var avl = sum.itc_available || [];
  var unavl = sum.itc_not_available || [];
  var rev = sum.itc_reversal || [];
  var rej = sum.itc_rejected || [];

  // Table 3: ITC Available
  var b3 = [
    hdrRow(),
    [{ text: 'Credit which may be availed under FORM GSTR-3B', colSpan: 8, bold: true, color: '#FFFFFF', fillColor: ORANGE, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}, {}],
    [{ text: 'Part A', bold: true, fillColor: LIGHT_PEACH, fontSize: 8.5, alignment: 'center' }, { text: 'ITC Available - Credit may be claimed in relevant headings in GSTR-3B', colSpan: 7, bold: true, fillColor: LIGHT_PEACH, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}]
  ];
  addSection(b3, 'I', 'All other ITC - Supplies from registered persons other than reverse charge (IMS)', '4(A)(5)', avl[0], 'Net input tax credit may be availed under Table 4(A)(5) of FORM GSTR-3B.', [
    { label: 'B2B - Invoices (IMS)', rec: avl[0] },
    { label: 'B2B - Debit Notes (IMS)' },
    { label: 'ECO - Documents (IMS)' },
    { label: 'B2B - Invoices (Amendment) (IMS)' },
    { label: 'B2B - Debit Notes (Amendment) (IMS)' },
    { label: 'ECO - Documents (Amendment) (IMS)' }
  ], false);
  addSection(b3, 'II', 'Inward Supplies from ISD', '4(A)(4)', avl[1], 'Net input tax credit may be availed under Table 4(A)(4) of FORM GSTR-3B.', [
    { label: 'ISD - Invoices', rec: avl[1] },
    { label: 'ISD - Invoices (Amendment)' }
  ], false);
  addSection(b3, 'III', 'Inward Supplies liable for reverse charge', '3.1(d)\n4(A)(3)', avl[2], 'These supplies shall be declared in Table 3.1(d) of FORM GSTR-3B for payment of tax.\nNet input tax credit may be availed under Table 4(A)(3) of FORM GSTR-3B on payment of tax.', [
    { label: 'B2B - Invoices', rec: avl[2] },
    { label: 'B2B - Debit Notes' },
    { label: 'B2B - Invoices (Amendment)' },
    { label: 'B2B - Debit Notes (Amendment)' }
  ], false);
  addSection(b3, 'IV', 'Import of Goods', '4(A)(1)', avl[3], 'Net input tax credit may be availed under Table 4(A)(1) of FORM GSTR-3B.', [
    { label: 'IMPG - Import of goods from overseas', rec: avl[3] },
    { label: 'IMPG (Amendment)' },
    { label: 'IMPGSEZ - Import of goods from SEZ' },
    { label: 'IMPGSEZ (Amendment)' }
  ], false);
  b3.push([{ text: 'Part B', bold: true, fillColor: PEACH, fontSize: 8.5, alignment: 'center' }, { text: 'ITC Available – Credit Notes should be net-off against relevant available headings in GSTR-3B', colSpan: 7, bold: true, fillColor: PEACH, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}]);
  addSection(b3, 'I', 'Others', '4(A)', avl[4], 'Credit Notes shall be net-off against relevant ITC available tables [Table 4A(3,4,5)]. Liability against Credit Notes (Reverse Charge) shall be net-off in Table 3.1(d).', [
    { label: 'B2B - Credit Notes (IMS)', tbl: '4(A)(5)', rec: avl[4] },
    { label: 'B2B - Credit Notes (Amendment) (IMS)', tbl: '4(A)(5)' },
    { label: 'B2B - Credit notes (Reverse charge)', tbl: '3.1(d)\n4(A)(3)' },
    { label: 'B2B - Credit notes (Reverse charge) (Amendment)', tbl: '3.1(d)\n4(A)(3)' },
    { label: 'ISD - Credit notes', tbl: '4(A)(4)' },
    { label: 'ISD - Credit Notes (Amendment)', tbl: '4(A)(4)' }
  ], true);

  // Table 4: ITC Not Available
  var b4 = [
    hdrRow(),
    [{ text: 'Credit which may not be availed under FORM GSTR-3B', colSpan: 8, bold: true, color: '#FFFFFF', fillColor: ORANGE, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}, {}],
    [{ text: 'Part A', bold: true, fillColor: LIGHT_PEACH, fontSize: 8.5, alignment: 'center' }, { text: 'ITC Not Available', colSpan: 7, bold: true, fillColor: LIGHT_PEACH, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}]
  ];
  addSection(b4, 'I', 'All other ITC - Supplies from registered persons other than reverse charge', '4(D)(2)', unavl[0], 'Such credit shall not be taken and has to be reported in table 4(D)(2) of FORM GSTR-3B.', [
    { label: 'B2B - Invoices', rec: unavl[0] },
    { label: 'B2B - Debit Notes' },
    { label: 'ECO - Documents' },
    { label: 'B2B - Invoices (Amendment)' },
    { label: 'B2B - Debit Notes (Amendment)' },
    { label: 'ECO - Documents (Amendment)' }
  ], false);
  addSection(b4, 'II', 'Inward Supplies from ISD', '4(D)(2)', unavl[1], 'Such credit shall not be taken and has to be reported in table 4(D)(2) of FORM GSTR-3B.', [
    { label: 'ISD - Invoices', rec: unavl[1] },
    { label: 'ISD - Invoices (Amendment)' }
  ], false);
  addSection(b4, 'III', 'Inward Supplies liable for reverse charge', '3.1(d)\n4(D)(2)', unavl[2], 'These supplies shall be declared in Table 3.1(d) of FORM GSTR-3B for payment of tax.\nHowever, credit will not be available on the same and has to be reported in table 4(D)(2) of FORM GSTR-3B.', [
    { label: 'B2B - Invoices', rec: unavl[2] },
    { label: 'B2B - Debit Notes' },
    { label: 'B2B - Invoices (Amendment)' },
    { label: 'B2B - Debit Notes (Amendment)' }
  ], false);
  b4.push([{ text: 'Part B', bold: true, fillColor: PEACH, fontSize: 8.5, alignment: 'center' }, { text: 'ITC Not Available – Credit notes should be net-off against relevant ITC available headings in GSTR-3B', colSpan: 7, bold: true, fillColor: PEACH, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}]);
  addSection(b4, 'I', 'Others', '4(A)', unavl[3], 'Credit Notes should be net-off against relevant ITC available tables [Table 4A(3,4,5)].', [
    { label: 'B2B - Credit Notes - IMS', tbl: '4(A)(5)', rec: unavl[3] },
    { label: 'B2B - Credit Notes (Amendment) - IMS', tbl: '4(A)(5)' },
    { label: 'B2B - Credit notes (Reverse charge)', tbl: '4(A)(3)' },
    { label: 'B2B - Credit notes (Reverse charge) (Amendment)', tbl: '4(A)(3)' },
    { label: 'ISD - Credit notes', tbl: '4(A)(4)' },
    { label: 'ISD - Credit Notes (Amendment)', tbl: '4(A)(4)' }
  ], true);

  // Table 5: ITC Reversal Summary (Rule 37A)
  var b5 = [
    hdrRow(),
    [{ text: 'Credit which may be reversed under FORM GSTR-3B', colSpan: 8, bold: true, color: '#FFFFFF', fillColor: ORANGE, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}, {}],
    [{ text: 'Part A', bold: true, fillColor: LIGHT_PEACH, fontSize: 8.5, alignment: 'center' }, { text: 'ITC Reversed - Others', colSpan: 7, bold: true, fillColor: LIGHT_PEACH, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}]
  ];
  addSection(b5, 'I', 'ITC Reversal on account of Rule 37A', '4(B)(2)', rev[0], 'Such credit shall be reversed and has to be reported in table 4(B)(2) of FORM GSTR-3B.', [
    { label: 'B2B - Invoices', rec: rev[0] },
    { label: 'B2B - Debit Notes' },
    { label: 'B2B - Invoices (Amendment)' },
    { label: 'B2B - Debit Notes (Amendment)' }
  ], false);

  // Table 6: ITC Rejected
  var b6 = [
    hdrRow(),
    [{ text: 'Credit which is rejected on IMS Dashboard', colSpan: 8, bold: true, color: '#FFFFFF', fillColor: ORANGE, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}, {}],
    [{ text: 'Part A', bold: true, fillColor: LIGHT_PEACH, fontSize: 8.5, alignment: 'center' }, { text: 'ITC Rejected - Others', colSpan: 7, bold: true, fillColor: LIGHT_PEACH, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}]
  ];
  addSection(b6, 'I', 'All other ITC - Supplies from registered persons other than reverse charge (IMS)', 'NA', rej[0], 'Such credit is not eligible to avail as already rejected on IMS Dashboard', [
    { label: 'B2B - Invoices (IMS)', rec: rej[0] },
    { label: 'B2B - Debit Notes (IMS)' },
    { label: 'ECO - Documents (IMS)' },
    { label: 'B2B - Invoices (Amendment) (IMS)' },
    { label: 'B2B - Debit Notes (Amendment) (IMS)' },
    { label: 'ECO - Documents (Amendment) (IMS)' }
  ], false);
  addSection(b6, 'II', 'Inward Supplies from ISD', 'NA', rej[1], 'Such credit is not eligible to avail as already rejected on IMS Dashboard', [
    { label: 'ISD - Invoices', rec: rej[1] },
    { label: 'ISD - Invoices (Amendment)' }
  ], false);
  b6.push([{ text: 'Part B', bold: true, fillColor: PEACH, fontSize: 8.5, alignment: 'center' }, { text: 'Rejected Records - Credit notes', colSpan: 7, bold: true, fillColor: PEACH, fontSize: 8.5 }, {}, {}, {}, {}, {}, {}]);
  addSection(b6, 'I', 'Others (IMS)', 'NA', rej[2], 'These Credit Notes are not eligible to net-off against relevant ITC available tables [Table 4A(4,5)]', [
    { label: 'B2B - Credit Notes (IMS)', rec: rej[2] },
    { label: 'B2B - Credit Notes (Amendment) (IMS)' },
    { label: 'ISD - Credit notes' },
    { label: 'ISD - Credit Notes (Amendment)' }
  ], false);

  var content = [
    { text: 'FORM GSTR-2B', style: 'header' },
    { text: 'Auto-drafted ITC Statement', style: 'rule', bold: true },
    { text: '(From FORM GSTR-1/IFF including E-Commerce supplies, GSTR-1A, GSTR-5 and GSTR-6 and Import data received from ICEGATE)', style: 'rule' },
    {
      margin: [520, 6, 0, 8],
      layout: { hLineWidth: function () { return 0.6; }, vLineWidth: function () { return 0.6; } },
      table: {
        widths: [85, 130],
        body: [
          [{ text: 'Financial Year', bold: true, fontSize: 9 }, { text: d.fy || 'N/A', fontSize: 9 }],
          [{ text: 'Month', bold: true, fontSize: 9 }, { text: d.fm || d.rtn_prd || 'N/A', fontSize: 9 }]
        ]
      }
    },
    {
      margin: [0, 2, 0, 10],
      layout: { hLineWidth: function () { return 0.6; }, vLineWidth: function () { return 0.6; } },
      table: {
        widths: [215, '*'],
        body: [
          [{ text: '1.GSTIN', bold: true, fillColor: LIGHT_PEACH, fontSize: 9 }, { text: d.gstin || 'N/A', fontSize: 9 }],
          [{ text: '2(a).Legal name of the registered person', bold: true, fillColor: LIGHT_PEACH, fontSize: 9 }, { text: d.lglnm || 'N/A', fontSize: 9 }],
          [{ text: '2(b).Trade name, if any', bold: true, fillColor: LIGHT_PEACH, fontSize: 9 }, { text: d.trdnm || 'N/A', fontSize: 9 }],
          [{ text: '2(c).Date of generation', bold: true, fillColor: LIGHT_PEACH, fontSize: 9 }, { text: fmtSlashDate(d.gendt), fontSize: 9 }]
        ]
      }
    }
  ]
    .concat(buildTableBlock('3. ITC Available Summary', 'Credit which may be availed under FORM GSTR-3B', b3))
    .concat(buildTableBlock('4. ITC Not Available Summary', 'Credit which may not be availed under FORM GSTR-3B', b4))
    .concat(buildTableBlock('5. ITC Reversal Summary (Rule 37A)', 'Credit which may be reversed under FORM GSTR-3B', b5))
    .concat(buildTableBlock('6.ITC Rejected', 'Credit which is rejected on IMS Dashboard', b6))
    .concat(buildInstructions());

  return {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [32, 30, 32, 30],
    watermark: { text: 'System Generated', color: 'black', opacity: 0.14, bold: true, italics: false },
    content: content,
    styles: {
      header: { fontSize: 15, bold: true, alignment: 'center' },
      rule: { fontSize: 9.5, italics: true, alignment: 'center', margin: [0, 2, 0, 2] },
      subheader: { fontSize: 11, bold: true }
    }
  };
}

var rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', function (line) {
  var trimmed = (line || '').trim();
  if (!trimmed) return;
  try {
    var req = JSON.parse(trimmed);
    var dd = buildDocDefinition(req.payload || {});
    pdfMake.createPdf(dd).getBase64(function (b64) {
      process.stdout.write(JSON.stringify({ id: req.id, ok: true, b64: b64 }) + '\n');
    });
  } catch (err) {
    process.stdout.write(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }) + '\n');
  }
});
