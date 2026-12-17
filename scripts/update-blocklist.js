// Refreshes native/data/blocklist.txt from StevenBlack/hosts (ads + malware) + extra-trackers.txt
// Usage: npm run update-blocklist   (then npm run build:native)
const fs = require('fs'), path = require('path');
const data = path.join(__dirname, '..', 'native', 'data');
(async () => {
  const res = await fetch('https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const set = new Set();
  for (const l of (await res.text()).split('\n')) {
    const m = /^0\.0\.0\.0\s+(\S+)/.exec(l);
    if (m && m[1] !== '0.0.0.0' && !/^(localhost|local|broadcasthost)/.test(m[1])) set.add(m[1].toLowerCase());
  }
  for (const l of fs.readFileSync(path.join(data, 'extra-trackers.txt'), 'utf8').split('\n'))
    if (l.trim() && !l.startsWith('#')) set.add(l.trim().toLowerCase());
  fs.writeFileSync(path.join(data, 'blocklist.txt'), [...set].sort().join('\n') + '\n');
  console.log('✔ blocklist.txt:', set.size, 'domains');
})().catch(e => { console.error(e.message); process.exit(1); });
