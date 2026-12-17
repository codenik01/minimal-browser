// Tiny append-only JSONL table. No native dependency, crash-tolerant, easy to inspect and delete.
//  * put(rec)   – insert or update (same id => latest line wins on load); written lazily (debounced)
//  * del / clear – rewrite the whole file atomically, so deleted data really is gone from disk
//  * persist=false keeps everything in memory only (used by "clear all data on exit")
const fs = require('fs');

function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

class Table {
  constructor(file, { max = 50000 } = {}) {
    this.file = file; this.max = max;
    this.map = new Map(); this.nextId = 1;
    this.queue = []; this.timer = null; this.lines = 0; this.persist = true;
  }
  load() {
    let txt;
    try { txt = fs.readFileSync(this.file, 'utf8'); } catch { return; }
    for (const line of txt.split('\n')) {
      if (!line) continue;
      let r; try { r = JSON.parse(line); } catch { continue; } // a torn last line after a crash is skipped
      this.lines++;
      if (!r || typeof r.id !== 'number') continue;
      if (r.d) this.map.delete(r.id); else this.map.set(r.id, r);
      if (r.id >= this.nextId) this.nextId = r.id + 1;
    }
    this.trim();
    if (this.lines > this.map.size * 2 + 500) this.rewrite(); // many superseded lines: compact
  }
  put(r) {
    if (r.id == null) r.id = this.nextId++;
    this.map.set(r.id, r);
    if (this.persist) {
      this.queue.push(JSON.stringify(r)); this.lines++;
      if (!this.timer) { this.timer = setTimeout(() => this.flush(), 1500); if (this.timer.unref) this.timer.unref(); }
    }
    if (this.map.size > this.max * 1.1) { this.trim(); this.rewrite(); }
    return r;
  }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    if (!this.queue.length) return;
    const data = this.queue.join('\n') + '\n'; this.queue = [];
    try { fs.appendFileSync(this.file, data); } catch {}
  }
  trim() { // drop the oldest records beyond `max`
    let extra = this.map.size - this.max;
    if (extra <= 0) return;
    for (const id of this.map.keys()) { this.map.delete(id); if (--extra <= 0) break; }
  }
  rewrite() {
    clearTimeout(this.timer); this.timer = null; this.queue = [];
    this.lines = this.map.size;
    if (!this.persist) return;
    try { writeAtomic(this.file, [...this.map.values()].map(r => JSON.stringify(r)).join('\n') + (this.map.size ? '\n' : '')); } catch {}
  }
  del(ids) { for (const id of ids) this.map.delete(id); this.rewrite(); }
  clear() { this.map.clear(); this.rewrite(); }
  destroyFile() { clearTimeout(this.timer); this.timer = null; this.queue = []; for (const f of [this.file, this.file + '.tmp']) try { fs.rmSync(f, { force: true }); } catch {} }
}

module.exports = { Table, writeAtomic };
