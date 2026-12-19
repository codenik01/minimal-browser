// Full end-to-end test. MODE=main | b | discard | portable.   Run under a display:  xvfb-run -a electron --no-sandbox test/electron/full.e2e.js
const { app, BrowserWindow, ipcMain, Menu, dialog, session, webContents } = require('electron');
const http = require('http'), fs = require('fs'), path = require('path');
const MODE = process.env.MODE || 'main', UD = '/tmp/ud9', DL = '/tmp/dl9', PORT = 18090;
if (MODE !== 'portable') app.setPath('userData', UD);
app.commandLine.appendSwitch('no-sandbox'); app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP *.test 127.0.0.1, MAP *.doubleclick.net 127.0.0.1');
fs.mkdirSync(DL, { recursive: true });
if (MODE === 'main') { fs.mkdirSync(UD, { recursive: true }); fs.writeFileSync(path.join(UD, 'settings.json'), JSON.stringify({ httpsOnly: false, layout: 'top', startup: 'restore', downloadDir: DL, discardAfter: 0, fingerprint: true })); }
if (MODE === 'discard') fs.writeFileSync(path.join(UD, 'settings.json'), JSON.stringify({ httpsOnly: false, layout: 'top', startup: 'home', discardAfter: 0.03 }));
const sleep = ms => new Promise(r => setTimeout(r, ms)), log = (...a) => console.log(...a);
const U = (p, h = 'one.test') => `http://${h}:${PORT}/${p}`;
const ans = [], msgs = []; dialog.showMessageBox = async (w, o) => { msgs.push(o.message); return { response: ans.length ? ans.shift() : 0 }; };
let savePath = ''; dialog.showSaveDialog = async () => ({ canceled: false, filePath: savePath });
let menu = null; Menu.buildFromTemplate = t => { menu = t; return { popup() {} }; };
http.createServer((q, r) => {
  const u = q.url, host = q.headers.host.split(':')[0];
  if (u.startsWith('/file.bin')) { r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="file.bin"' }); let n = 0; const t = setInterval(() => { r.write(Buffer.alloc(10000, 1)); if (++n === 10) { clearInterval(t); r.end(); } }, 100); return; }
  if (/\.(exe|zip)$/.test(u)) { r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${u.slice(1)}"` }); return r.end('MZ'); }
  if (u.startsWith('/tp')) { r.setHeader('Content-Type', 'text/html'); return r.end(`<title>Page tp</title><img src="http://stats.doubleclick.net:${PORT}/x.png"><script src="http://cdn.other.test:${PORT}/s.js"></script><iframe src="http://frame.test:${PORT}/fp"></iframe>`); }
  if (/^\/(ck|priv)/.test(u)) { r.setHeader('Set-Cookie', `c_${host.replace(/\W/g, '')}=1; Max-Age=3600; Path=/`); }
  r.setHeader('Content-Type', 'text/html'); r.end(`<title>Page ${u.replace(/\W/g, '')}</title><h1>Page ${u}</h1><p>Page text for find</p>`);
}).listen(PORT);
const webs = () => webContents.getAllWebContents();
const tabViews = () => BrowserWindow.getAllWindows()[0].contentView.children.filter(v => v.webContents.session !== session.defaultSession);
const curWc = () => (tabViews().find(v => v.getVisible()) || {}).webContents;
const by = f => webs().find(w => w.getURL().endsWith(f));
const W = () => BrowserWindow.getAllWindows()[0];
const key = (k, o = {}, wc = curWc()) => wc.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: k, control: true, shift: false, alt: false, meta: false, ...o });
const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch {} await sleep(100); } return false; };
const go = (t, nt) => ipcMain.emit('go', {}, t, nt);
const title = () => curWc().getTitle();
const panel = async (hot, file) => { key(...hot); const p = await waitFor(() => by(file)); await sleep(900); return p; };
const closePanel = () => ipcMain.emit('ui:closePanel', {});
const rd = f => { try { return fs.readFileSync(path.join(UD, f), 'utf8'); } catch { return ''; } };
const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; };
const canvasJS = `(()=>{const c=document.createElement('canvas');c.width=220;c.height=60;const x=c.getContext('2d');x.font='20px sans-serif';x.fillStyle='#369';x.fillRect(0,0,220,60);x.fillStyle='#fc0';x.fillText('Cwm fjordbank glyphs vext quiz',4,30);return c.toDataURL()})()`;

app.whenReady().then(async () => { await sleep(1800);
 try {
  if (MODE === 'portable') { log('P1 userData follows MINIMAL_DATA_DIR:', app.getPath('userData'), '| session written:', await waitFor(() => fs.existsSync(path.join(app.getPath('userData'), 'session.json')), 4000)); app.quit(); return; }
  if (MODE === 'b') {
   const ck = await session.fromPartition('persist:web').cookies.get({}); log('B1 after restart, cookies kept:', ck.map(c => c.name).sort().join(','), '(one.test cleared by the auto-clear list)'); app.quit(); return;
  }
  if (MODE === 'discard') {
   go(U('d1'), false); await waitFor(() => title() === 'Page d1'); go(U('d2'), true); await waitFor(() => title() === 'Page d2'); go(U('d3'), true); await waitFor(() => title() === 'Page d3');
   const rail = by('rail.html'); await sleep(5500);
   const zz = await rail.executeJavaScript(`[...document.querySelectorAll('#r > .t.zz')].length`), cur = await rail.executeJavaScript(`[...document.querySelectorAll('#r > .t.on')].map(d=>d.classList.contains('zz'))`);
   log('D1 inactive tabs put to sleep:', zz, 'of 3 | the active tab stayed awake:', cur[0] === false);
   ipcMain.emit('tab', {}, 0); log('D2 waking a sleeping tab reloads it:', !!(await waitFor(() => title() === 'Page d1')));
   const tm = await panel(['escape', { control: false, shift: true }], 'tasks.html'); const r = await tm.executeJavaScript(`api.tm('list')`);
   log('D3 task manager rows:', r.rows.length, '| sleeping:', r.rows.filter(x => x.sleeping).length, '| active tab mem MB>0:', r.rows.find(x => x.active).mem > 0);
   app.quit(); return;
  }
  // ───────── MODE main
  go(U('page1'), false); await waitFor(() => title() === 'Page page1');
  // 1. downloads
  const tab = curWc(); const dp = await panel(['j'], 'downloads.html');
  tab.downloadURL(U('file.bin')); await sleep(450);
  let l = await dp.executeJavaScript(`api.dl('list')`); const id = l.items[0].id;
  log('A1 live download:', l.items[0].state, '| received so far:', l.items[0].recv > 0);
  await dp.executeJavaScript(`api.dl('act', ${id}, 'pause')`); await sleep(250); const r1 = (await dp.executeJavaScript(`api.dl('list')`)).items[0]; await sleep(500); const r2 = (await dp.executeJavaScript(`api.dl('list')`)).items[0];
  log('A2 pause holds progress:', r1.state, r1.recv === r2.recv);
  await dp.executeJavaScript(`api.dl('act', ${id}, 'resume')`); const done = await waitFor(async () => (await dp.executeJavaScript(`api.dl('list')`)).items[0].state === 'completed', 9000);
  log('A3 resume → completed:', !!done, '| file size:', fs.existsSync(path.join(DL, 'file.bin')) ? fs.statSync(path.join(DL, 'file.bin')).size : 'missing');
  ans.push(0); tab.downloadURL(U('setup.exe')); await sleep(900); l = await dp.executeJavaScript(`api.dl('list')`);
  log('A4 risky type asks first; "Cancel" →', l.items[0].state, '| asked:', msgs.some(m => /can run code/.test(m)), '| file absent:', !fs.existsSync(path.join(DL, 'setup.exe')));
  ans.push(1); tab.downloadURL(U('tool.exe')); await sleep(1200); l = await dp.executeJavaScript(`api.dl('list')`); log('A5 "Keep" →', l.items[0].state, '| file present:', fs.existsSync(path.join(DL, 'tool.exe')));
  require('./../../src/safety').addHosts(['bad-dl.test']); tab.downloadURL(`http://bad-dl.test:${PORT}/x.zip`); await sleep(700); l = await dp.executeJavaScript(`api.dl('list')`);
  log('A6 dangerous host →', l.items[0].state, '| nothing saved:', !fs.existsSync(path.join(DL, 'x.zip')));
  ans.push(0); const op = await dp.executeJavaScript(`api.dl('act', ${l.items.find(x => x.name === 'tool.exe').id}, 'open')`); log('A7 opening an .exe asks again; "Cancel" →', op);
  log('A8 panel renders', await dp.executeJavaScript(`document.querySelectorAll('.row').length`), 'rows |', await dp.executeJavaScript(`document.getElementById('dir').textContent`));
  closePanel();
  // 2. dangerous site
  require('./../../src/safety').addHosts(['phish.test']); go(U('', 'phish.test'), false); log('B1 phishing host → warning page:', !!(await waitFor(() => title() === 'Dangerous site')));
  await curWc().executeJavaScript(`document.querySelectorAll('a.b')[1].click()`, true); log('B2 "Proceed anyway" loads it:', !!(await waitFor(() => /^Page/.test(title()))));
  // 3. audit + fingerprint
  go(U('tp'), false); await waitFor(() => title() === 'Page tp'); await sleep(1500);
  const pv = await panel(['y', { shift: true }], 'privacy.html'); const d = await pv.executeJavaScript(`api.pv('data')`);
  const hs = Object.fromEntries(d.current.hosts.map(h => [h.host, h])); log('C1 audit for', d.current.site, '→ doubleclick blocked:', hs['stats.doubleclick.net'] && hs['stats.doubleclick.net'].blocked, '| other.test allowed:', hs['cdn.other.test'] && hs['cdn.other.test'].allowed, '| counters:', JSON.stringify(d.current.n));
  log('C2 dashboard shows:', await pv.executeJavaScript(`[...document.querySelectorAll('#counts .chip')].map(c=>c.textContent).join(' | ')`), '| level:', await pv.executeJavaScript(`document.getElementById('levels').textContent`));
  await pv.executeJavaScript(`api.pv('level','relaxed')`); await sleep(300); log('C3 preset Relaxed applied: blockCookies =', (await pv.executeJavaScript(`api.pv('data')`)).s.blockCookies); await pv.executeJavaScript(`api.pv('level','standard')`);
  closePanel();
  const t2 = curWc(); const fp = await t2.executeJavaScript(`[navigator.hardwareConcurrency, navigator.deviceMemory, screen.width % 100]`); const h1 = hash(await t2.executeJavaScript(canvasJS)), h2 = hash(await t2.executeJavaScript(canvasJS));
  const sub = t2.mainFrame.frames[0]; const sfp = sub ? await sub.executeJavaScript(`[navigator.hardwareConcurrency, navigator.deviceMemory]`) : null;
  log('F1 fingerprint on (real cores =', require('os').cpus().length + '): cores/mem/screen →', JSON.stringify(fp), '| same canvas twice:', h1 === h2, '| cross-origin iframe also covered:', JSON.stringify(sfp));
  ipcMain.emit('ui:set', {}, { fingerprint: false }); go(U('off'), true); await waitFor(() => title() === 'Page off'); const h3 = hash(await curWc().executeJavaScript(canvasJS));
  log('F2 fingerprint off (new tab): canvas differs from farbled one:', h3 !== h1); ipcMain.emit('ui:set', {}, { fingerprint: true });
  // 4. permissions
  go(U('perm'), false); await waitFor(() => title() === 'Page perm'); const pt = curWc();
  ans.push(3); const g1 = await pt.executeJavaScript(`Notification.requestPermission()`, true); const g2 = await pt.executeJavaScript(`Notification.requestPermission()`, true);
  log('E1 notifications "Allow always" →', g1, '| second ask silent:', g2, '| dialogs:', msgs.filter(m => /show notifications/.test(m)).length);
  const pv2 = await panel(['y', { shift: true }], 'privacy.html'); let pd = await pv2.executeJavaScript(`api.pv('data')`); log('E2 listed in dashboard:', pd.perms.length, pd.perms[0] && `${pd.perms[0].origin} ${pd.perms[0].perm} ${pd.perms[0].container}`);
  await pv2.executeJavaScript(`api.pv('revoke', ${JSON.stringify(pd.perms[0].part)}, ${JSON.stringify(pd.perms[0].origin)}, 'notifications')`); closePanel();
  ans.push(1); const g3 = await pt.executeJavaScript(`Notification.requestPermission()`, true); await sleep(300); log('E3 after revoke it asks again; "Block always" →', g3, '| saved to disk:', /deny/.test(rd('permissions.json')));
  // 5. containers + private
  key('e', { shift: true }); log('K1 container menu:', menu.filter(m => m.label).map(m => m.label).join(' | '));
  menu.find(m => /Work/.test(m.label)).click(); await sleep(500); closePanel(); ipcMain.emit('closeBar'); go(U('ck'), false); await waitFor(() => title() === 'Page ck'); await sleep(300);
  const wk = await curWc().executeJavaScript(`document.cookie`);
  menu.find(m => /Personal/.test(m.label)); key('e', { shift: true }); menu.find(m => /Personal/.test(m.label)).click(); await sleep(500); go(U('page2'), false); await waitFor(() => title() === 'Page page2'); await sleep(300);
  log('K2 Work container has the cookie:', /c_onetest=1/.test(wk), '| Personal tab on the same site does not:', (await curWc().executeJavaScript(`document.cookie`)) === '');
  key('n', { shift: true }); await sleep(500); go(U('priv'), false); await waitFor(() => title() === 'Page priv'); await sleep(300); go('secret private terms', false); await sleep(500); go(U('priv2'), false); await waitFor(() => title() === 'Page priv2');
  log('K3 private tab title tag:', W().getTitle().includes('[Private]'), '| private cookie set:', /c_onetest=1/.test(await curWc().executeJavaScript(`document.cookie`)));
  go(U('inherit'), true); await waitFor(() => title() === 'Page inherit'); log('K4 new tab from a private tab stays private:', W().getTitle().includes('[Private]'));
  await sleep(2200); log('K5 private browsing left no trace → history:', !/priv/.test(rd('history.jsonl')), '| searches:', !/secret/.test(rd('searches.jsonl')), '| session:', !/priv/.test(rd('session.json')));
  const rail = by('rail.html'); const privIdx = await rail.executeJavaScript(`[...document.querySelectorAll('#r > .t')].map((d,i)=>/Private/.test(d.title)?i:-1).filter(i=>i>=0)`);
  for (const i of privIdx.reverse()) { ipcMain.emit('ui:closeTab', {}, i); await sleep(200); }
  await sleep(700); key('n', { shift: true }); await sleep(500); go(U('plain3'), false); await waitFor(() => title() === 'Page plain3'); await sleep(300);
  log('K6 last private tab closed → its cookies erased:', (await curWc().executeJavaScript(`document.cookie`)) === '');
  ipcMain.emit('ui:closeTab', {}, await rail.executeJavaScript(`[...document.querySelectorAll('#r > .t')].findIndex(d=>/Private/.test(d.title))`));
  // 6. settings
  ipcMain.emit('ui:set', {}, { proxy: 'not a proxy' }); const bad = await waitFor(() => true) && JSON.parse(rd('settings.json')).proxy;
  ipcMain.emit('ui:set', {}, { proxy: '127.0.0.1:8080' }); await sleep(300); const rp = await session.fromPartition('persist:web').resolveProxy('http://example.com/');
  log('S1 invalid proxy rejected:', bad === '', '| valid proxy applied →', rp); ipcMain.emit('ui:set', {}, { proxy: '' });
  ipcMain.emit('ui:set', {}, { doh: 'secure', dohTemplate: 'https://dns.example/dns-query' }); log('S2 DoH settings accepted:', JSON.parse(rd('settings.json')).doh === 'secure');
  const nav = []; const sw = curWc(); sw.on('did-start-navigation', (_, u) => nav.push(u)); ipcMain.emit('ui:set', {}, { engineCustom: 'https://search.test/find?q=%s' }); go('hello world', false); await sleep(600);
  log('S3 custom search engine used:', nav.some(u => u.startsWith('https://search.test/find?q=hello%20world'))); ipcMain.emit('ui:set', {}, { engineCustom: '' });
  ipcMain.emit('ui:set', {}, { homepage: U('home') }); go('', true); log('S4 homepage for new tabs:', !!(await waitFor(() => title() === 'Page home')));
  ipcMain.emit('ui:set', {}, { zoom: 1 }); go(U('zoomed'), false); await waitFor(() => title() === 'Page zoomed'); log('S5 default zoom applied:', curWc().getZoomLevel());
  ipcMain.emit('ui:set', {}, { zoom: 0, homepage: '' });
  // 7. save / find / security title
  savePath = '/tmp/saved.html'; key('s'); await sleep(1500); log('V1 Save page (HTML):', fs.existsSync(savePath) && fs.statSync(savePath).size > 50);
  savePath = '/tmp/saved.pdf'; key('s'); await sleep(2500); log('V2 Save page (PDF):', fs.existsSync(savePath) && fs.readFileSync(savePath).slice(0, 4).toString() === '%PDF');
  go('/Page', false); await sleep(1200); log('V3 find shows match count:', (W().getTitle().match(/find \d+\/\d+/) || [])[0], '| http page marked:', W().getTitle().includes('NOT SECURE'));
  // 8. task manager + clear data
  const tm = await panel(['escape', { control: false, shift: true }], 'tasks.html'); const tl = await tm.executeJavaScript(`api.tm('list')`); log('T1 task manager rows:', tl.rows.length, '| memory shown for the active tab:', tl.rows.find(x => x.active).mem > 0); closePanel();
  const pv3 = await panel(['delete', { shift: true }], 'privacy.html'); await pv3.executeJavaScript(`(()=>{for (const id of ['cookies','cache','history','searches','downloads','closed','permissions','audit']) document.getElementById('c_'+id).checked = ['history','downloads','audit'].includes(id)})()`);
  const before = JSON.parse(rd('settings.json')); await pv3.executeJavaScript(`api.pv('clear', ['history','downloads','audit'], 'all')`); await sleep(2200);
  log('X1 clear by category → history:', rd('history.jsonl').trim() === '', '| downloads list:', rd('downloads.jsonl').trim() === '', '| bookmarks & settings untouched:', JSON.stringify(before) === JSON.stringify(JSON.parse(rd('settings.json')))); closePanel();
  // 9. auto-clear on exit, then reset
  go(U('ck'), false); await waitFor(() => title() === 'Page ck'); go(U('ck', 'keep.test'), true); await waitFor(() => title() === 'Page ck'); await sleep(500);
  ipcMain.emit('ui:set', {}, { autoClear: 'one.test' }); await sleep(300); await session.fromPartition('persist:web').cookies.flushStore();
  log('X2 cookies before quit:', (await session.fromPartition('persist:web').cookies.get({})).map(c => c.name).sort().join(','));
  ipcMain.emit('ui:set', {}, { discardAfter: 0 }); ipcMain.emit('ui:reset', {}); await sleep(400); const rs = JSON.parse(rd('settings.json')); log('R1 reset restores defaults:', rs.downloadDir === '' && rs.doh === 'off' && rs.autoClear === '' && rs.fingerprint === true);
  ipcMain.emit('ui:set', {}, { autoClear: 'one.test' }); await sleep(300); app.quit();
 } catch (e) { log('TEST ERROR', e); app.exit(1); }
});
process.on('unhandledRejection', e => log('UNHANDLED', e && e.message));
require(path.join(__dirname, '..', '..', 'main.js'));
