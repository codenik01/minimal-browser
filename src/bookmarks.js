// Bookmarks with folders. Records live in an append-only JSONL table (see store.js):
//   {id, k:'b'|'f', p:parentId(0=root), o:order, t:title, u:url (bookmarks only), ts}
// Bookmarks are user-created data, so they are NOT touched by "clear everything on exit" or Ctrl+Shift+Del.
const path = require('path');
const { Table } = require('./store');

const MAX_IMPORT = 50000, MAX_DEPTH = 20;
const okUrl = u => {
  if (typeof u !== 'string' || u.length > 2048 || !/^https?:\/\//i.test(u.trim())) return null;
  try { return new URL(u.trim()).href; } catch { return null; } // normalised, so it matches the page URL exactly
};
const cleanTitle = (t, fb = '') => (String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300)) || fb;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unesc = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

class Bookmarks {
  constructor(dir) {
    this.t = new Table(path.join(dir, 'bookmarks.jsonl'), { max: 1e6 }); // never silently drop a bookmark
    this.kids = new Map(); this.byUrl = new Map(); this.ord = new Map(); this.trash = [];
  }
  load() { this.t.load(); this._reindex(); }
  flush() { this.t.flush(); }
  get count() { let n = 0; for (const r of this.t.map.values()) if (r.k === 'b') n++; return n; }

  _reindex() { this.kids.clear(); this.byUrl.clear(); this.ord.clear(); for (const r of this.t.map.values()) this._ix(r); }
  _ix(r) {
    if (!this.kids.has(r.p)) this.kids.set(r.p, new Set()); this.kids.get(r.p).add(r.id);
    if (r.k === 'b') { if (!this.byUrl.has(r.u)) this.byUrl.set(r.u, new Set()); this.byUrl.get(r.u).add(r.id); }
  }
  _unix(r) {
    const k = this.kids.get(r.p); if (k) k.delete(r.id);
    if (r.k === 'b') { const b = this.byUrl.get(r.u); if (b) { b.delete(r.id); if (!b.size) this.byUrl.delete(r.u); } }
  }
  _nextOrder(p) { // highest order handed out per folder is cached, so adding stays O(1) even with 20k siblings
    let m = this.ord.get(p);
    if (m === undefined) { m = 0; for (const id of this.kids.get(p) || []) m = Math.max(m, this.t.map.get(id).o); }
    this.ord.set(p, m + 1); return m + 1;
  }

  get(id) { return this.t.map.get(id) || null; }
  childCount(id) { return (this.kids.get(id) || new Set()).size; }
  isFolder(id) { const r = this.get(id); return !!r && r.k === 'f'; }
  findUrl(u) { const n = okUrl(u); const s = n && this.byUrl.get(n); return s ? this.t.map.get([...s][0]) : null; }
  children(p = 0) { return [...(this.kids.get(p) || [])].map(id => this.t.map.get(id)).sort((a, b) => a.o - b.o || a.id - b.id); }
  path(id) { const out = []; let r = this.get(id), guard = 0; while (r && guard++ < 64) { out.unshift({ id: r.id, t: r.t }); r = this.get(r.p); } return out; }
  _descendants(id) { const out = []; const walk = i => { for (const c of this.kids.get(i) || []) { out.push(c); walk(c); } }; walk(id); return out; }
  folders(exclude = 0) { // flat list for "Move to…" menus, skipping a folder's own subtree
    const bad = new Set(exclude ? [exclude, ...this._descendants(exclude)] : []), out = [];
    const walk = (p, d) => { for (const r of this.children(p)) if (r.k === 'f' && !bad.has(r.id)) { out.push({ id: r.id, t: r.t, depth: d }); walk(r.id, d + 1); } };
    walk(0, 0); return out;
  }

  add({ u, t, p = 0 }) {
    const url = okUrl(u); if (!url) return null;
    if (p && !this.isFolder(p)) p = 0;
    const r = this.t.put({ k: 'b', p, o: this._nextOrder(p), t: cleanTitle(t, hostOf(url) || url), u: url, ts: Date.now() });
    this._ix(r); return r;
  }
  addFolder(name, p = 0) {
    if (p && !this.isFolder(p)) p = 0;
    const r = this.t.put({ k: 'f', p, o: this._nextOrder(p), t: cleanTitle(name, 'New folder'), ts: Date.now() });
    this._ix(r); return r;
  }
  update(id, f = {}) {
    const r = this.get(id); if (!r) return null;
    const next = { ...r };
    if ('t' in f) next.t = cleanTitle(f.t, r.k === 'f' ? 'New folder' : hostOf(r.u));
    if (r.k === 'b' && 'u' in f) { const u = okUrl(f.u); if (!u) return null; next.u = u; }
    if ('p' in f && f.p !== r.p) {
      const p = f.p | 0;
      if (p && !this.isFolder(p)) return null;
      if (r.k === 'f' && (p === r.id || this._descendants(r.id).includes(p))) return null; // folder into itself / its own child
      next.p = p; next.o = this._nextOrder(p);
    }
    this._unix(r); Object.assign(r, next); this._ix(r); this.t.put(r); return r;
  }
  reorder(id, dir) { // dir: -1 up, +1 down
    const r = this.get(id); if (!r) return false;
    const sib = this.children(r.p), i = sib.findIndex(x => x.id === id), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= sib.length) return false;
    const a = sib[i], b = sib[j];
    sib.forEach((x, n) => { if (x.o !== n + 1) { x.o = n + 1; this.t.put(x); } }); // normalise, then swap
    [a.o, b.o] = [b.o, a.o]; this.t.put(a); this.t.put(b); return true;
  }
  remove(id) { // removes a folder with everything inside; the last removal can be undone
    const r = this.get(id); if (!r) return null;
    const ids = [id, ...this._descendants(id)], recs = ids.map(i => ({ ...this.t.map.get(i) }));
    for (const i of ids) this._unix(this.t.map.get(i));
    this.t.del(ids); this.trash = recs; return { removed: ids.length, title: r.t, folder: r.k === 'f' };
  }
  undo() {
    const recs = this.trash; this.trash = []; if (!recs.length) return 0;
    for (const r of recs) { if (r.p && !this.get(r.p)) r.p = 0; this.t.put(r); this._ix(r); }
    return recs.length;
  }

  search(q, limit = 200) {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean), out = [];
    for (const r of this.t.map.values()) {
      if (r.k !== 'b') continue;
      const k = (r.t + ' ' + r.u).toLowerCase(); if (!w.every(x => k.includes(x))) continue;
      out.push(r);
    }
    out.sort((a, b) => b.ts - a.ts);
    return out.slice(0, limit).map(r => ({ ...r, folder: this.path(r.p).map(x => x.t).join(' › ') }));
  }
  suggest(q, n = 4) {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean); if (!w.length) return [];
    const hit = [];
    for (const r of this.t.map.values()) {
      if (r.k !== 'b') continue;
      const t = r.t.toLowerCase(), k = t + ' ' + r.u.toLowerCase(); if (!w.every(x => k.includes(x))) continue;
      hit.push({ r, s: (t.startsWith(w[0]) ? 2 : 0) + (hostOf(r.u).startsWith(w[0]) ? 1 : 0) });
    }
    hit.sort((a, b) => b.s - a.s || a.r.t.length - b.r.t.length);
    return hit.slice(0, n).map(({ r }) => ({ u: r.u, t: r.t }));
  }

  // ── Netscape bookmark HTML (read and written by Chrome, Firefox, Edge, Safari, Brave …)
  exportHTML() {
    const lines = ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<!-- This is an automatically generated file. It will be read and overwritten. -->',
      '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', '<TITLE>Bookmarks</TITLE>', '<H1>Bookmarks</H1>', '<DL><p>'];
    const walk = (p, ind) => {
      const pad = '    '.repeat(ind);
      for (const r of this.children(p)) {
        const d = Math.floor(r.ts / 1000);
        if (r.k === 'f') { lines.push(`${pad}<DT><H3 ADD_DATE="${d}">${esc(r.t)}</H3>`, `${pad}<DL><p>`); walk(r.id, ind + 1); lines.push(`${pad}</DL><p>`); }
        else lines.push(`${pad}<DT><A HREF="${esc(r.u)}" ADD_DATE="${d}">${esc(r.t)}</A>`);
      }
    };
    walk(0, 1); lines.push('</DL><p>');
    return lines.join('\n') + '\n';
  }
  importHTML(text, into = 0) {
    let added = 0, folders = 0, skipped = 0;
    const stack = [into], depthCap = () => stack.length > MAX_DEPTH;
    const fcache = new Map(), seen = new Set(); // "parent|title" -> folder id, so re-importing merges instead of duplicating
    const folderIn = (parent, title) => {
      if (!seen.has(parent)) { seen.add(parent); for (const id of this.kids.get(parent) || []) { const r = this.t.map.get(id); if (r.k === 'f' && !fcache.has(parent + '|' + r.t)) fcache.set(parent + '|' + r.t, id); } }
      const key = parent + '|' + title; let id = fcache.get(key);
      if (id === undefined) { id = this.addFolder(title, parent).id; fcache.set(key, id); folders++; }
      return id;
    };
    let mode = '', buf = '', pendingFolder = null, href = null;
    const re = /<\s*(\/?)\s*([a-z0-9]+)([^>]*)>|([^<]+)/gi; let m;
    while ((m = re.exec(text))) {
      if (added + folders >= MAX_IMPORT) { skipped++; break; }
      if (m[4] !== undefined) { if (mode) buf += m[4]; continue; }
      const close = !!m[1], tag = m[2].toLowerCase(), attrs = m[3] || '';
      if (tag === 'h3' || tag === 'a') {
        if (!close) {
          mode = tag; buf = '';
          if (tag === 'a') { const h = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs); href = h ? unesc(h[1] ?? h[2] ?? h[3]) : null; }
        } else if (mode === tag) {
          const title = unesc(buf); mode = '';
          if (tag === 'h3') pendingFolder = title;
          else if (href !== null) {
            const url = okUrl(href), parent = stack[stack.length - 1];
            if (!url) skipped++; // javascript: bookmarklets, ftp:, file:, garbage …
            else if ([...(this.byUrl.get(url) || [])].some(id => this.t.map.get(id).p === parent)) skipped++; // already there
            else { this.add({ u: url, t: title, p: parent }); added++; }
            href = null;
          }
        }
      } else if (tag === 'dl' && !close) {
        if (pendingFolder !== null) {
          let id = stack[stack.length - 1];
          if (!depthCap()) id = folderIn(id, cleanTitle(pendingFolder, 'New folder')); // absurdly deep nesting is flattened
          stack.push(id); pendingFolder = null;
        } else stack.push(stack[stack.length - 1]); // the file's outer <DL>
      } else if (tag === 'dl' && close) { if (stack.length > 1) stack.pop(); }
    }
    return { added, folders, skipped };
  }
}

module.exports = { Bookmarks, okUrl };
