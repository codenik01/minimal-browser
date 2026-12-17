// Pure-JS twin of native/src/lib.rs. Slower on the 90k-entry blocklist, same results.
const fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, 'data', f), 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));

let BLOCK; const block = () => BLOCK || (BLOCK = new Set(read('blocklist.txt')));
const MULTI = new Set(['co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au', 'co.in', 'net.in', 'org.in', 'ac.in', 'gov.in', 'co.jp', 'ne.jp', 'or.jp', 'com.br', 'com.cn', 'com.mx', 'co.nz', 'co.za', 'com.sg', 'com.tr', 'com.hk', 'co.kr']);
const IP = /^[\d.]+$|:/;
const site = h => {
  if (IP.test(h)) return h;
  const p = h.split('.'); if (p.length < 3) return h;
  return p.slice(-(MULTI.has(p.slice(-2).join('.')) ? 3 : 2)).join('.');
};
const hostOf = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return null; } };
function hostBlocked(h) {
  const set = block();
  for (;;) {
    if (set.has(h)) return true;
    const i = h.indexOf('.'); if (i < 0) return false;
    h = h.slice(i + 1); if (!h.includes('.')) return false;
  }
}
const classify = (url, top) => {
  const h = hostOf(url), t = hostOf(top); if (!h || !t || site(h) === site(t)) return 0;
  return 2 | (hostBlocked(h) ? 1 : 0);
};
const isTracking = k => { k = k.toLowerCase(); return k.startsWith('utm_') || /^(fbclid|gclid|dclid|gbraid|wbraid|msclkid|mc_eid|mc_cid|igshid|yclid|twclid|ttclid|li_fat_id|_hsenc|_hsmi|vero_id|oly_enc_id|oly_anon_id|wickedid|_openstat|__s)$/.test(k); };
function cleanUrl(url) {
  let u; try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.search) return null;
  const parts = u.search.slice(1).split('&'), kept = parts.filter(p => !isTracking(p.split('=')[0]));
  if (kept.length === parts.length) return null;
  u.search = kept.join('&'); return u.href;
}

const stripWww = h => h.replace(/^www\./, '');
let SITES; const sites = () => SITES || (SITES = read('sites.txt').map((l, order) => {
  const [name, url] = l.split(/\s+/); const host = stripWww(hostOf(url) || '');
  return { name, host, url, hits: 0, order };
}));
function suggest(prefix) {
  const p = prefix.trim().toLowerCase();
  if (!p || /[\s/:]/.test(p)) return null;
  let best = null;
  for (const e of sites()) {
    const c = e.name && e.name.startsWith(p) ? e.name : e.host.startsWith(p) ? e.host : null;
    if (!c) continue;
    if (!best || e.hits > best.e.hits || (e.hits === best.e.hits && (e.order < best.e.order || (e.order === best.e.order && c.length < best.c.length)))) best = { e, c };
  }
  return best && { text: best.c, url: best.e.url };
}
function learnN(seen, n) {
  const host = seen.toLowerCase(), bare = stripWww(host);
  if (IP.test(bare) || !bare.includes('.')) return;
  const list = sites(), e = list.find(x => x.host === bare);
  if (e) { e.hits += n; return; }
  list.push({ name: site(bare) === bare ? bare.split('.')[0] : '', host: bare, url: 'https://' + host, hits: n, order: Infinity });
}
const learn = h => learnN(h, 1);
const exportSites = () => sites().filter(e => e.hits > 0).map(e => hostOf(e.url) + '\t' + e.hits + '\n').join('');
const importSites = data => { for (const l of data.split('\n')) { const [h, n] = l.split('\t'); if (h && +n > 0) learnN(h.trim(), Math.min(+n, 100000)); } };

const forget = () => { SITES = sites().filter(e => e.order !== Infinity); SITES.forEach(e => (e.hits = 0)); };

module.exports = { forget, classify, isBlocked: h => hostBlocked(h.toLowerCase()), blocklistSize: () => block().size, cleanUrl, suggest, learn, exportSites, importSites };
