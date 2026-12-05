window.GSTApp = window.GSTApp || {};

GSTApp.esc = function esc(v) {
  const s = (v === null || v === undefined || v === '') ? 'N/A' : String(v);
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

GSTApp.fmtInr = function fmtInr(v) {
  if (v === null || v === undefined || v === '') return 'N/A';
  if (v === '-') return '-';
  const n = Number(v);
  if (Number.isNaN(n)) return 'N/A';
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

GSTApp.toast = function toast(msg, type = 'ok') {
  const wrap = document.getElementById('toastWrap');
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 4200);
};

GSTApp.setAlert = function setAlert(id, msg, ok) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg;
  el.className = 'alert ' + (ok ? 'ok' : 'err');
};
