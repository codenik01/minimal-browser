// Local privacy audit: what each site asked for versus what was blocked. Kept in memory only (nothing is written to disk).
class Audit {
  constructor() { this.sites = new Map(); }
  rec(site, kind, host) {
    if (!site) return;
    let s = this.sites.get(site);
    if (!s) { if (this.sites.size >= 300) this.sites.delete(this.sites.keys().next().value); s = { n: {}, hosts: new Map() }; this.sites.set(site, s); }
    s.n[kind] = (s.n[kind] || 0) + 1;
    if (host) {
      let h = s.hosts.get(host);
      if (!h) { if (s.hosts.size >= 200) return; h = { a: 0, b: 0 }; s.hosts.set(host, h); }
      if (kind === 'tracker' || kind === 'custom') h.b++; else h.a++; // a = allowed, b = blocked
    }
  }
  report(site) {
    const s = this.sites.get(site); if (!s) return { site, n: {}, hosts: [] };
    return { site, n: { ...s.n }, hosts: [...s.hosts].map(([host, v]) => ({ host, allowed: v.a, blocked: v.b })).sort((x, y) => y.blocked - x.blocked || y.allowed - x.allowed).slice(0, 60) };
  }
  all() {
    return [...this.sites].map(([site, s]) => ({ site, n: { ...s.n }, third: (s.n.req3 || 0) + (s.n.tracker || 0) + (s.n.custom || 0), blocked: (s.n.tracker || 0) + (s.n.custom || 0) }))
      .sort((a, b) => b.blocked - a.blocked || b.third - a.third).slice(0, 100);
  }
  reset() { this.sites.clear(); }
}
module.exports = { Audit };
