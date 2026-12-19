// Downloads: live progress, pause / resume / cancel, persistent history (final states only), safe file names,
// warnings for file types that can run code, and a hard block for downloads from known dangerous hosts.
const fs = require('fs'), path = require('path');
const { Table } = require('./store');
const safety = require('./safety');

const safeName = n => (path.basename(String(n || '')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(0, 180)) || 'download';
function uniquePath(dir, name) {
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  let p = path.join(dir, name), n = 1;
  while (fs.existsSync(p) && n < 1000) p = path.join(dir, `${base} (${n++})${ext}`);
  return p;
}
const origin = u => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return ''; } }; // never store query strings (tokens)
const host = u => { try { return new URL(u).hostname; } catch { return ''; } };
const FINAL = new Set(['completed', 'cancelled', 'interrupted', 'blocked']);

class Downloads {
  /** ctx: { dir(), ask(), confirm(msg, detail, buttons) → Promise<index>, flash(msg), notify() } */
  constructor(dir, ctx) { this.t = new Table(path.join(dir, 'downloads.jsonl'), { max: 2000 }); this.live = new Map(); this.ctx = ctx; }
  load() { this.t.load(); for (const r of this.t.map.values()) if (!FINAL.has(r.state)) r.state = 'interrupted'; }
  flush() { this.t.flush(); }
  purge() { this.t.destroyFile(); }
  setPersist(on) { const was = this.t.persist; this.t.persist = on; if (on && !was) this.t.rewrite(); }
  _add(r) { r.id = this.t.nextId++; this.t.map.set(r.id, r); return r; } // in-progress records stay in memory; only final states hit the disk

  handle(item, priv = false) {
    const c = this.ctx, chain = item.getURLChain(), url = chain[chain.length - 1] || item.getURL(), name = safeName(item.getFilename());
    const base = { ts: Date.now(), name, url: origin(url), path: '', size: 0, recv: 0, priv: !!priv };
    if (safety.isMalicious(host(url)) || safety.isMalicious(host(item.getURL()))) {
      item.cancel(); c.flash('Blocked a download from a known dangerous site');
      const r = this._add({ ...base, state: 'blocked' }); if (!priv) this.t.put(r); c.notify(); return null;
    }
    if (!c.ask()) item.setSavePath(uniquePath(c.dir(), name));
    const rec = this._add({ ...base, state: 'progressing', size: Math.max(item.getTotalBytes(), 0) });
    this.live.set(rec.id, item);
    if (safety.dangerousFile(name)) { // hold the download until the user decides
      item.pause();
      c.confirm(`“${name}” can run code on your computer`, 'Only keep it if you trust the site it came from and expected this file.', ['Cancel download', 'Keep']).then(i => { if (i === 1) item.resume(); else item.cancel(); });
    }
    item.on('updated', (_, st) => {
      rec.recv = item.getReceivedBytes(); rec.size = Math.max(item.getTotalBytes(), 0);
      rec.state = st === 'interrupted' ? 'interrupted' : item.isPaused() ? 'paused' : 'progressing';
      rec.path = item.getSavePath() || rec.path; c.notify();
    });
    item.once('done', (_, st) => {
      rec.state = st; rec.recv = item.getReceivedBytes(); rec.size = Math.max(item.getTotalBytes(), rec.recv);
      rec.path = item.getSavePath() || rec.path; this.live.delete(rec.id);
      if (!rec.priv) this.t.put(rec);
      if (st === 'completed') c.flash('Downloaded ' + rec.name);
      c.notify();
    });
    return rec;
  }
  act(id, op) { const it = this.live.get(id); if (!it) return false; try { if (op === 'pause') it.pause(); else if (op === 'resume') { if (it.canResume()) it.resume(); } else if (op === 'cancel') it.cancel(); else return false; return true; } catch { return false; } }
  get(id) { return this.t.map.get(id) || null; }
  list(includePrivate = false) {
    return [...this.t.map.values()].filter(r => includePrivate || !r.priv).sort((a, b) => b.ts - a.ts).slice(0, 500)
      .map(r => ({ ...r, exists: r.state === 'completed' && r.path ? fs.existsSync(r.path) : undefined }));
  }
  remove(ids) { const del = ids.filter(i => this.t.map.has(i) && !this.live.has(i)); this.t.del(del); return del.length; }
  clear(since = 0, includePrivate = true) { // list entries only, never the files
    const ids = [...this.t.map.values()].filter(r => !this.live.has(r.id) && (!since || r.ts >= since) && (includePrivate || !r.priv)).map(r => r.id);
    this.t.del(ids); return ids.length;
  }
  progress() { let got = 0, tot = 0, n = 0; for (const id of this.live.keys()) { const r = this.t.map.get(id); n++; got += r.recv; tot += r.size; } return { active: n, frac: tot > 0 ? got / tot : n ? 2 : -1 }; } // 2 = indeterminate
}

module.exports = { Downloads, safeName, uniquePath };
