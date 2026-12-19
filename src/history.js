// Two independent histories:
//   visits   – pages you opened          {id, ts, u, t}
//   searches – text you typed to search  {id, ts, q, c}   (one row per distinct query)
// Search-result pages are NOT stored as visits (see isSearchPage), so deleting one history never leaves the other's data behind.
const path = require('path');
const { Table } = require('./store');

const KEYS = new WeakMap(); // lower-cased search text per record (not persisted)
const key = (r, kind) => { let k = KEYS.get(r); if (k === undefined) { k = (kind === 'searches' ? r.q : (r.t || '') + ' ' + r.u).toLowerCase(); KEYS.set(r, k); } return k; };
const words = q => q.toLowerCase().split(/\s+/).filter(Boolean);

const SEARCH_HOSTS = new Set(['duckduckgo.com', 'www.google.com', 'www.bing.com', 'search.brave.com', 'www.startpage.com', 'yandex.com', 'search.yahoo.com', 'ecosia.org', 'www.ecosia.org']);
const hostOf = u => { try { return new URL(u).hostname; } catch { return ''; } };
function isSearchPage(u) {
  try { const x = new URL(u); return SEARCH_HOSTS.has(x.hostname) && (x.searchParams.has('q') || x.searchParams.has('text') || x.searchParams.has('p')); } catch { return false; }
}

class History {
  constructor(dir) {
    this.v = new Table(path.join(dir, 'history.jsonl'), { max: 50000 });
    this.s = new Table(path.join(dir, 'searches.jsonl'), { max: 5000 });
    this.pages = new Map(); // url -> {u,t,c,ts}  (distinct pages, for suggestions)
    this.sidx = new Map();  // lower-cased query -> id
  }
  load() { this.v.load(); this.s.load(); this.reindex(); }
  setPersist(on) { for (const t of [this.v, this.s]) { const was = t.persist; t.persist = on; if (on && !was) t.rewrite(); } }
  flush() { this.v.flush(); this.s.flush(); }
  purge() { this.v.destroyFile(); this.s.destroyFile(); }

  reindex() {
    this.pages.clear(); for (const r of this.v.map.values()) this._page(r);
    this.sidx.clear(); for (const r of this.s.map.values()) this.sidx.set(r.q.toLowerCase(), r.id);
  }
  _page(r) {
    const p = this.pages.get(r.u);
    if (p) { p.c++; if (r.ts >= p.ts) { p.ts = r.ts; if (r.t) p.t = r.t; } } else this.pages.set(r.u, { u: r.u, t: r.t, c: 1, ts: r.ts });
  }

  // ── writing
  visit(url, title = '') {
    if (url.length > 2048 || isSearchPage(url) || (this.extraHost && url.includes('?') && hostOf(url) === this.extraHost)) return 0;
    const r = this.v.put({ ts: Date.now(), u: url, t: title.slice(0, 300) });
    this._page(r); return r.id;
  }
  setTitle(id, title) {
    const r = this.v.map.get(id); title = String(title).slice(0, 300);
    if (!r || r.t === title) return;
    r.t = title; KEYS.delete(r); this.v.put(r);
    const p = this.pages.get(r.u); if (p && r.ts >= p.ts) p.t = title;
  }
  addSearch(q) {
    q = String(q).trim().slice(0, 300); if (!q) return;
    const k = q.toLowerCase(), id = this.sidx.get(k);
    if (id && this.s.map.has(id)) { const r = this.s.map.get(id); r.ts = Date.now(); r.c = (r.c || 1) + 1; this.s.put(r); }
    else { const r = this.s.put({ ts: Date.now(), q, c: 1 }); this.sidx.set(k, r.id); }
  }

  // ── reading (kind: 'visits' | 'searches')
  _t(kind) { return kind === 'searches' ? this.s : this.v; }
  list(kind, { q = '', limit = 200, offset = 0 } = {}) {
    const w = words(q), hit = [];
    for (const r of this._t(kind).map.values()) { if (w.length) { const k = key(r, kind); if (!w.every(x => k.includes(x))) continue; } hit.push(r); }
    hit.sort((a, b) => b.ts - a.ts);
    return { total: hit.length, items: hit.slice(offset, offset + limit) };
  }
  remove(kind, ids) { this._t(kind).del(ids.filter(n => Number.isInteger(n))); this.reindex(); }
  clear(kind, since = 0) { // since = 0 → everything, else only records newer than that timestamp
    const t = this._t(kind);
    if (!since) t.clear(); else t.del([...t.map.values()].filter(r => r.ts >= since).map(r => r.id));
    this.reindex();
  }
  typeAheadData() { // "host<TAB>visits" lines for the Rust type-ahead
    const m = new Map();
    for (const p of this.pages.values()) { try { const h = new URL(p.u).hostname; m.set(h, (m.get(h) || 0) + p.c); } catch {} }
    return [...m].map(([h, n]) => `${h}\t${n}\n`).join('');
  }

  // ── command-bar suggestions
  suggest(q, nPages = 4, nSearches = 3) {
    const w = words(q); if (!w.length) return { pages: [], searches: [] };
    const now = Date.now(), top = [];
    for (const p of this.pages.values()) {
      const k = (p.t + ' ' + p.u).toLowerCase(); if (!w.every(x => k.includes(x))) continue;
      const score = Math.log2(1 + p.c) + 3 / (1 + (now - p.ts) / 864e5); // visits + recency
      let i = top.length; while (i > 0 && top[i - 1].score < score) i--;
      if (i < nPages) { top.splice(i, 0, { score, u: p.u, t: p.t }); if (top.length > nPages) top.pop(); }
    }
    const lq = q.trim().toLowerCase(), ss = [];
    for (const r of this.s.map.values()) { const k = r.q.toLowerCase(); if (k !== lq && w.every(x => k.includes(x))) ss.push(r); }
    ss.sort((a, b) => b.ts - a.ts);
    return { pages: top.map(({ u, t }) => ({ u, t })), searches: ss.slice(0, nSearches).map(r => r.q) };
  }
}

module.exports = { History, isSearchPage };
