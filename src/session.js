// Open tabs (for "restore previous session") and recently closed tabs. Both survive restarts.
const fs = require('fs'), path = require('path');
const { writeAtomic } = require('./store');

const okURL = u => typeof u === 'string' && /^https?:\/\//i.test(u) && u.length < 2048;

class SessionStore {
  constructor(dir) {
    this.file = path.join(dir, 'session.json'); this.cfile = path.join(dir, 'closed.json');
    this.persist = true; this.closed = []; this.snap = null; this.t1 = null; this.t2 = null;
  }
  load() { // → {tabs:[{u,t}], cur} | null
    try { const c = JSON.parse(fs.readFileSync(this.cfile, 'utf8')); if (Array.isArray(c)) this.closed = c.filter(x => okURL(x.u)).slice(-25); } catch {}
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const tabs = (Array.isArray(d.tabs) ? d.tabs : []).slice(0, 100).map(x => ({ u: okURL(x.u) ? x.u : '', t: typeof x.t === 'string' ? x.t.slice(0, 200) : '', p: x.p ? 1 : 0, c: typeof x.c === 'string' ? x.c.slice(0, 20) : '' }));
      if (!tabs.length) return null;
      return { tabs, cur: Math.min(Math.max(+d.cur || 0, 0), tabs.length - 1) };
    } catch { return null; }
  }
  save(snap) { // debounced; snap = {tabs:[{u,t}], cur}
    this.snap = snap; if (!this.persist || this.t1) return;
    this.t1 = setTimeout(() => this.saveNow(), 1000); if (this.t1.unref) this.t1.unref();
  }
  saveNow() {
    clearTimeout(this.t1); this.t1 = null;
    if (!this.persist || !this.snap || !this.snap.tabs.length) return;
    try { writeAtomic(this.file, JSON.stringify(this.snap)); } catch {}
  }
  pushClosed(u, t, c) {
    if (!okURL(u)) return;
    this.closed.push({ u, t: String(t || '').slice(0, 200), c: String(c || '').slice(0, 20), ts: Date.now() });
    if (this.closed.length > 25) this.closed.shift();
    this._saveClosed();
  }
  popClosed() { const c = this.closed.pop(); this._saveClosed(); return c; }
  clearClosed() { this.closed = []; this._saveClosed(); }
  _saveClosed() {
    if (!this.persist || this.t2) return;
    this.t2 = setTimeout(() => { this.t2 = null; try { writeAtomic(this.cfile, JSON.stringify(this.closed)); } catch {} }, 1000);
    if (this.t2.unref) this.t2.unref();
  }
  flush() { if (this.t2) { clearTimeout(this.t2); this.t2 = null; if (this.persist) try { writeAtomic(this.cfile, JSON.stringify(this.closed)); } catch {} } this.saveNow(); }
  setPersist(on) { const was = this.persist; this.persist = on; if (on && !was) { this._saveClosed(); this.saveNow(); } }
  purge() { clearTimeout(this.t1); clearTimeout(this.t2); this.t1 = this.t2 = null; for (const f of [this.file, this.cfile, this.file + '.tmp', this.cfile + '.tmp']) try { fs.rmSync(f, { force: true }); } catch {} }
}

module.exports = { SessionStore };
