// Per-site permissions, scoped to a container (partition) so identities stay separate.
//   saved  – "always allow / always block"      (persisted, never for private tabs)
//   temp   – "allow for 1 hour"                  (memory only, expires)
//   block  – "block for now"                      (memory only, until quit)
const fs = require('fs'), path = require('path');
const { writeAtomic } = require('./store');

class Permissions {
  constructor(dir) { this.file = path.join(dir, 'permissions.json'); this.saved = {}; this.temp = new Map(); this.block = new Set(); this.persist = true; }
  _k(part, origin, perm) { return `${part}\t${origin}\t${perm}`; }
  load() { try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); for (const [k, v] of Object.entries(d || {})) if (v === 'allow' || v === 'deny') this.saved[k] = v; } catch {} }
  save() { if (!this.persist) return; try { writeAtomic(this.file, JSON.stringify(this.saved)); } catch {} }
  purge() { try { fs.rmSync(this.file, { force: true }); } catch {} }
  get(part, origin, perm) {
    const k = this._k(part, origin, perm), e = this.temp.get(k);
    if (e) { if (e > Date.now()) return 'allow'; this.temp.delete(k); }
    if (this.block.has(k)) return 'deny';
    return this.saved[k];
  }
  allowFor(part, origin, perm, ms) { this.temp.set(this._k(part, origin, perm), Date.now() + ms); }
  blockNow(part, origin, perm) { this.block.add(this._k(part, origin, perm)); }
  always(part, origin, perm, v, persist = true) {
    const k = this._k(part, origin, perm);
    if (persist) { this.saved[k] = v; this.save(); } else if (v === 'allow') this.temp.set(k, Date.now() + 864e5 * 365); else this.block.add(k);
  }
  dropPart(part) { // forget everything for one container (used when the last private tab closes)
    const pre = part + '\t';
    for (const k of [...this.temp.keys()]) if (k.startsWith(pre)) this.temp.delete(k);
    for (const k of [...this.block]) if (k.startsWith(pre)) this.block.delete(k);
  }
  list() {
    const out = [], now = Date.now();
    for (const [k, v] of Object.entries(this.saved)) { const [part, origin, perm] = k.split('\t'); out.push({ part, origin, perm, v, kind: 'always' }); }
    for (const [k, exp] of this.temp) if (exp > now) { const [part, origin, perm] = k.split('\t'); out.push({ part, origin, perm, v: 'allow', kind: 'temporary', exp }); }
    return out.sort((a, b) => a.origin.localeCompare(b.origin));
  }
  revoke(part, origin, perm) { const k = this._k(part, origin, perm); delete this.saved[k]; this.temp.delete(k); this.block.delete(k); this.save(); }
  reset() { this.saved = {}; this.temp.clear(); this.block.clear(); this.save(); }
}

module.exports = { Permissions };
