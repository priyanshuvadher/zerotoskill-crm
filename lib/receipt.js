// Printable / downloadable fee receipts (client-side only).
// Opens a clean receipt page in a new tab and starts the browser's print dialog,
// where the user picks "Save as PDF" to download it. No extra libraries needed.

const METHOD_LABEL = { cash: 'Cash', upi: 'UPI', bank_transfer: 'Bank Transfer', card: 'Card', cheque: 'Cheque' };

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(n) || 0);
const fmtDate = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt)) return esc(d);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
};

// Indian-system amount in words, e.g. 45000 -> "Forty Five Thousand Rupees Only"
export function amountInWords(num) {
  num = Math.round(Number(num) || 0);
  if (num === 0) return 'Zero Rupees Only';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (n) => n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : '');
  const three = (n) => (n >= 100 ? a[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' : '') : '') + (n % 100 ? two(n % 100) : '');
  const parts = [];
  const crore = Math.floor(num / 10000000); num %= 10000000;
  const lakh = Math.floor(num / 100000); num %= 100000;
  const thousand = Math.floor(num / 1000); num %= 1000;
  if (crore) parts.push(three(crore) + ' Crore');
  if (lakh) parts.push(two(lakh) + ' Lakh');
  if (thousand) parts.push(two(thousand) + ' Thousand');
  if (num) parts.push(three(num));
  return parts.join(' ') + ' Rupees Only';
}

// Find the payment record behind a paid installment
export function paymentForInstallment(payments, fee, idx) {
  const inst = fee?.installments?.[idx];
  if (!inst) return null;
  const list = (payments || []).filter(p => p.feeId === fee.id);
  return list.find(p => p.installmentIndex === idx && p.installmentLabel === inst.label)
    || list.find(p => p.installmentLabel === inst.label)
    || list.find(p => p.installmentIndex === idx)
    || null;
}

const STYLE = `
  *{box-sizing:border-box} body{font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;margin:0;background:#f1f5f9}
  .page{max-width:760px;margin:24px auto;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,.08)}
  .head{display:flex;justify-content:space-between;align-items:center;padding:24px 28px;border-bottom:4px solid #f97316}
  .brand{display:flex;align-items:center;gap:12px}.brand img{height:46px;width:auto}
  .brand .n{font-size:22px;font-weight:800;color:#ea580c}.brand .s{font-size:12px;color:#64748b}
  .title{text-align:right}.title .t{font-size:18px;font-weight:800;letter-spacing:.5px;text-transform:uppercase}
  .title .r{font-family:ui-monospace,Menlo,monospace;font-size:13px;color:#475569;margin-top:4px}
  .body{padding:24px 28px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 24px;margin-bottom:20px}
  .lbl{font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;font-weight:600}.val{font-size:14px;font-weight:600;margin-top:2px}
  .amount{background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:16px 18px;margin:8px 0 18px}
  .amount .big{font-size:30px;font-weight:900;color:#ea580c}.amount .w{font-size:12px;color:#7c2d12;margin-top:4px;font-style:italic}
  .note{background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:10px 14px;font-size:13px;white-space:pre-wrap;word-break:break-word;margin-bottom:18px}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px}
  th{background:#f8fafc;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.4px;color:#475569;padding:9px 8px;border-bottom:1px solid #e2e8f0}
  td{padding:9px 8px;border-bottom:1px solid #f1f5f9;vertical-align:top}.num{text-align:right;white-space:nowrap}
  .tnote{font-size:11px;color:#64748b;margin-top:2px;white-space:pre-wrap}
  .sum{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:18px}
  .sum div{border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px}.sum .v{font-size:17px;font-weight:800;margin-top:2px}
  .paid{color:#059669}.due{color:#dc2626}
  .stamp{display:inline-block;border:2px solid #059669;color:#059669;font-weight:800;padding:4px 12px;border-radius:8px;transform:rotate(-4deg);letter-spacing:1px}
  .foot{display:flex;justify-content:space-between;align-items:flex-end;padding:18px 28px 26px;border-top:1px dashed #cbd5e1;font-size:11px;color:#94a3b8}
  .sign{text-align:center;color:#475569}.sign .line{width:170px;border-top:1px solid #94a3b8;margin-bottom:4px}
  .bar{max-width:760px;margin:16px auto 0;display:flex;gap:8px;justify-content:flex-end}
  .bar button{background:#f97316;color:#fff;border:0;border-radius:8px;padding:10px 16px;font-weight:700;cursor:pointer;font-size:14px}
  .bar button.o{background:#fff;color:#0f172a;border:1px solid #cbd5e1}
  @media print{body{background:#fff}.page{box-shadow:none;margin:0;max-width:none;border-radius:0}.bar{display:none}@page{margin:12mm}}
`;

function shell(title, inner) {
  const logo = (typeof window !== 'undefined' ? window.location.origin : '') + '/logo.png';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${STYLE}</style></head><body>
  <div class="bar"><button class="o" onclick="window.close()">Close</button><button onclick="window.print()">⬇ Download / Save as PDF</button></div>
  <div class="page">
    <div class="head">
      <div class="brand"><img src="${logo}" alt="" onerror="this.style.display='none'"><div><div class="n">Zero to Skill</div><div class="s">Practical Digital Marketing Training · Rajkot</div></div></div>
      ${inner.head}
    </div>
    <div class="body">${inner.body}</div>
    <div class="foot"><div>This is a computer-generated receipt.<br>Generated on ${fmtDate(new Date())}</div><div class="sign"><div class="line"></div>Authorised Signatory</div></div>
  </div>
  <script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>
  </body></html>`;
}

function studentBlock(fee, extra = '') {
  return `<div class="grid">
    <div><div class="lbl">Student</div><div class="val">${esc(fee.studentName || '—')}</div></div>
    <div><div class="lbl">Phone</div><div class="val">${esc(fee.studentPhone || '—')}</div></div>
    <div><div class="lbl">Course</div><div class="val">${esc(fee.course || '—')}</div></div>
    <div><div class="lbl">Batch</div><div class="val">${esc(fee.batchName || '—')}</div></div>
    ${extra}
  </div>`;
}

function summaryBlock(fee) {
  if (!fee || fee.totalAmount === undefined) return '';
  return `<div class="sum">
    <div><div class="lbl">Total Fee</div><div class="v">${inr(fee.totalAmount)}</div></div>
    <div><div class="lbl">Paid till date</div><div class="v paid">${inr(fee.paidAmount)}</div></div>
    <div><div class="lbl">Balance</div><div class="v ${Number(fee.pendingAmount) > 0 ? 'due' : 'paid'}">${inr(fee.pendingAmount)}</div></div>
  </div>`;
}

// Receipt for ONE installment payment
export function installmentReceiptHTML({ fee, payment, installment }) {
  const p = payment || {};
  const inst = installment || {};
  const amount = p.amount ?? inst.amount;
  const method = p.method || inst.method;
  const f = fee || { studentName: p.studentName, studentPhone: p.studentPhone, course: p.course, batchName: p.batchName };
  const ref = [p.bankName, p.referenceNo ? 'Ref: ' + p.referenceNo : ''].filter(Boolean).join(' · ');
  const head = `<div class="title"><div class="t">Fee Receipt</div><div class="r">No. ${esc(p.receiptNo || '—')}</div></div>`;
  const body = `
    ${studentBlock(f, `
      <div><div class="lbl">Payment For</div><div class="val">${esc(p.installmentLabel || inst.label || '—')}</div></div>
      <div><div class="lbl">Payment Date</div><div class="val">${fmtDate(p.paidAt || inst.paidDate)}</div></div>
      <div><div class="lbl">Payment Mode</div><div class="val">${esc(METHOD_LABEL[method] || method || '—')}</div></div>
      <div><div class="lbl">Reference</div><div class="val">${esc(ref || '—')}</div></div>
      <div><div class="lbl">Received By</div><div class="val">${esc(p.createdByName || 'Zero to Skill')}</div></div>`)}
    <div class="amount"><div class="lbl">Amount Received</div><div class="big">${inr(amount)}</div><div class="w">${amountInWords(amount)}</div></div>
    ${p.note ? `<div class="lbl" style="margin-bottom:6px">Note</div><div class="note">${esc(p.note)}</div>` : ''}
    ${summaryBlock(fee)}`;
  return shell(`Receipt ${p.receiptNo || ''} - ${f.studentName || ''}`, { head, body });
}

// Combined receipt / statement for the whole fee
export function fullReceiptHTML({ fee, payments }) {
  const paidRows = (fee.installments || []).map((inst, idx) => ({ inst, idx, pay: paymentForInstallment(payments, fee, idx) })).filter(r => r.inst.paid);
  const isFull = fee.status === 'paid' || Number(fee.pendingAmount) <= 0;
  const head = `<div class="title"><div class="t">${isFull ? 'Full Fee Receipt' : 'Fee Statement'}</div><div class="r">${isFull ? '<span class="stamp">FULLY PAID</span>' : 'Status: ' + esc((fee.status || '').toUpperCase())}</div></div>`;
  const rows = paidRows.map(({ inst, pay }, n) => `<tr>
      <td>${n + 1}</td>
      <td>${esc(inst.label)}${pay?.note ? `<div class="tnote">📝 ${esc(pay.note)}</div>` : ''}</td>
      <td>${fmtDate(pay?.paidAt || inst.paidDate)}</td>
      <td>${esc(METHOD_LABEL[pay?.method || inst.method] || pay?.method || inst.method || '—')}${pay?.referenceNo ? `<div class="tnote">Ref: ${esc(pay.referenceNo)}</div>` : ''}</td>
      <td style="font-family:ui-monospace,Menlo,monospace;font-size:12px">${esc(pay?.receiptNo || '—')}</td>
      <td class="num">${inr(pay?.amount ?? inst.amount)}</td></tr>`).join('');
  const pendingRows = (fee.installments || []).filter(i => !i.paid).map(i => `<tr><td colspan="2">${esc(i.label)}</td><td>Due ${fmtDate(i.dueDate)}</td><td colspan="2" class="due">Pending</td><td class="num due">${inr(i.amount)}</td></tr>`).join('');
  const paidTotal = paidRows.reduce((a, r) => a + Number(r.pay?.amount ?? r.inst.amount ?? 0), 0);
  const body = `
    ${studentBlock(fee)}
    ${summaryBlock(fee)}
    <div class="lbl" style="margin-bottom:6px">Payments received</div>
    <table><thead><tr><th>#</th><th>Installment</th><th>Date</th><th>Mode</th><th>Receipt No.</th><th class="num">Amount</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="6" style="text-align:center;color:#94a3b8">No payments yet</td></tr>'}
      <tr><td colspan="5" style="text-align:right;font-weight:800">Total Received</td><td class="num paid" style="font-weight:800">${inr(paidTotal)}</td></tr></tbody></table>
    ${pendingRows ? `<div class="lbl" style="margin-bottom:6px">Pending installments</div><table><tbody>${pendingRows}</tbody></table>` : ''}
    <div class="amount"><div class="lbl">Total Amount Received</div><div class="big">${inr(paidTotal)}</div><div class="w">${amountInWords(paidTotal)}</div></div>`;
  return shell(`${isFull ? 'Full Fee Receipt' : 'Fee Statement'} - ${fee.studentName || ''}`, { head, body });
}

export function openReceipt(html) {
  const w = window.open('', '_blank');
  if (w) { w.document.open(); w.document.write(html); w.document.close(); return; }
  // Pop-up blocked: print from a hidden frame instead
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(iframe);
  iframe.contentDocument.open(); iframe.contentDocument.write(html.replace(/<script>[\s\S]*?<\/script>/, '')); iframe.contentDocument.close();
  setTimeout(() => { iframe.contentWindow.focus(); iframe.contentWindow.print(); setTimeout(() => iframe.remove(), 2000); }, 500);
}

export const downloadInstallmentReceipt = (args) => openReceipt(installmentReceiptHTML(args));
export const downloadFullReceipt = (args) => openReceipt(fullReceiptHTML(args));
