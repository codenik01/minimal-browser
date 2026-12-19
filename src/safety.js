// Dangerous-site and dangerous-download checks. Everything is local: no lookups, no network, no hashes sent anywhere.
// The host list is one sorted text file searched by binary search, so 190k entries cost ~5 MB of RAM and load lazily.
const fs = require('fs'), path = require('path');

let text = '', offs = null, loaded = false;
const extra = new Set();
function load() {
  if (loaded) return; loaded = true;
  try { text = fs.readFileSync(path.join(__dirname, '..', 'data', 'phishing.txt'), 'latin1'); } catch { return; }
  const a = []; let i = 0;
  while (i < text.length) { const nl = text.indexOf('\n', i); const end = nl < 0 ? text.length : nl; if (end > i && text.charCodeAt(i) !== 35) a.push(i); i = end + 1; } // skip '#' comments
  offs = Uint32Array.from(a);
}
function lineAt(k) { const s = offs[k], e = text.indexOf('\n', s); return text.slice(s, e < 0 ? text.length : e); }
function listed(h) {
  if (extra.has(h)) return true;
  load(); if (!offs) return false;
  let lo = 0, hi = offs.length - 1;
  while (lo <= hi) { const mid = (lo + hi) >> 1, v = lineAt(mid); if (v === h) return true; if (v < h) lo = mid + 1; else hi = mid - 1; }
  return false;
}
/** True if the host or a parent domain (never the bare TLD) is on the list. */
function isMalicious(host) {
  let h = String(host || '').toLowerCase().replace(/\.$/, '');
  if (!h || !h.includes('.')) return false;
  for (;;) {
    if (listed(h)) return true;
    const i = h.indexOf('.'); if (i < 0) return false;
    h = h.slice(i + 1); if (!h.includes('.')) return false;
  }
}
const addHosts = a => { for (const h of a) extra.add(String(h).toLowerCase()); }; // user rules / tests
const size = () => { load(); return offs ? offs.length : 0; };

// File types that can run code. "invoice.pdf.exe" is judged by its last extension.
const DANGEROUS = new Set(['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'js', 'jse', 'vbs', 'vbe', 'wsf', 'wsh', 'ps1', 'psm1', 'jar', 'hta', 'cpl', 'msc', 'reg', 'lnk', 'dll', 'apk', 'dmg', 'pkg', 'app', 'command', 'sh', 'run', 'deb', 'rpm', 'appimage', 'docm', 'xlsm', 'pptm', 'scf', 'url']);
const dangerousFile = name => DANGEROUS.has(path.extname(String(name)).slice(1).toLowerCase());

module.exports = { isMalicious, addHosts, size, dangerousFile };
