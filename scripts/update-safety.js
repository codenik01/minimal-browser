// Refreshes data/phishing.txt (190k domains, ~4 MB). Add --malware to also include the Block List Project malware feed:
// that is ~2.6M domains (~50 MB, ~60 MB of RAM when loaded), so it is not shipped by default.
const fs = require('fs'), path = require('path');
const get = async n => { const r = await fetch(`https://raw.githubusercontent.com/blocklistproject/Lists/master/${n}.txt`); if (!r.ok) throw new Error(n + ': HTTP ' + r.status); return r.text(); };
(async () => {
  const names = ['phishing', ...(process.argv.includes('--malware') ? ['malware'] : [])], set = new Set();
  for (const n of names) for (const l of (await get(n)).split('\n')) { const m = /^0\.0\.0\.0\s+(\S+)/.exec(l); if (m && /^[a-z0-9.-]+\.[a-z0-9-]{2,}$/i.test(m[1])) set.add(m[1].toLowerCase()); }
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'phishing.txt'), '# Dangerous domains (blocklistproject/Lists). Sorted, one host per line.\n' + [...set].sort().join('\n') + '\n');
  console.log('✔ data/phishing.txt:', set.size, 'domains');
})().catch(e => { console.error(e.message); process.exit(1); });
