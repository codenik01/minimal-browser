// UI end-to-end: navigation buttons, shortcut modifier, settings page, rail. Run: xvfb-run -a electron --no-sandbox test/electron/ui.e2e.js
const { app, BrowserWindow, ipcMain, webContents, session } = require('electron'); const http = require('http'), fs = require('fs'), path = require('path');
const UD = '/tmp/ud-ui', PORT = 18095; app.setPath('userData', UD); app.commandLine.appendSwitch('no-sandbox'); app.commandLine.appendSwitch('host-resolver-rules', 'MAP *.test 127.0.0.1');
fs.rmSync(UD, { recursive: true, force: true }); fs.mkdirSync(UD, { recursive: true }); fs.writeFileSync(path.join(UD, 'settings.json'), JSON.stringify({ httpsOnly: false, layout: 'top', name: 'Sam', startup: 'home' }));
const sleep = ms => new Promise(r => setTimeout(r, ms)), log = (...a) => console.log(...a), U = p => `http://one.test:${PORT}/${p}`;
http.createServer((q, r) => { const slow = q.url.startsWith('/slow'); setTimeout(() => { r.setHeader('Content-Type', 'text/html'); r.end(`<title>Page ${q.url.replace(/\W/g, '')}</title><h1>x</h1>`); }, slow ? 1500 : 0); }).listen(PORT);
const webs = () => webContents.getAllWebContents(), by = f => webs().find(w => w.getURL().endsWith(f));
const W = () => BrowserWindow.getAllWindows()[0];
const tabViews = () => W().contentView.children.filter(v => v.webContents.session !== session.defaultSession);
const curWc = () => (tabViews().find(v => v.getVisible()) || {}).webContents;
const key = (k, o = {}) => curWc().emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: k, control: false, shift: false, alt: false, meta: false, ...o });
const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch {} await sleep(100); } return false; };
const go = (t, nt) => ipcMain.emit('go', {}, t, nt), title = () => curWc().getTitle();
const barOpen = () => { const b = by('bar.html'); return W().contentView.children.some(v => v.webContents === b); };
const settings = () => JSON.parse(fs.readFileSync(path.join(UD, 'settings.json'), 'utf8'));
app.whenReady().then(async () => { await sleep(2200);
 try {
  const rail = by('rail.html'), R = js => rail.executeJavaScript(js);
  log('U1 rail controls (no inspect button):', await R(`[...document.querySelectorAll('#r .ctl')].map(b=>b.dataset.act).join(',')`));
  ipcMain.emit('closeBar'); key('Escape'); go(U('a'), false); await waitFor(() => title() === 'Page a'); go(U('b'), false); await waitFor(() => title() === 'Page b'); await sleep(400);
  log('U2 back enabled / forward disabled:', await R(`[document.querySelector('[data-act=back]').disabled, document.querySelector('[data-act=fwd]').disabled].join(',')`) === 'false,true');
  await R(`document.querySelector('[data-act=back]').click()`); log('U3 Back button → ', !!(await waitFor(() => title() === 'Page a')));
  await sleep(300); log('U4 forward now enabled:', await R(`document.querySelector('[data-act=fwd]').disabled`) === false);
  await R(`document.querySelector('[data-act=fwd]').click()`); log('U5 Forward button →', !!(await waitFor(() => title() === 'Page b')));
  go(U('slow'), false); await sleep(500); const during = await R(`document.querySelector('[data-act=reload] svg').innerHTML.includes('M6 6l12 12')`);
  await waitFor(() => title() === 'Page slow'); await sleep(400); const after = await R(`document.querySelector('[data-act=reload] svg').innerHTML.includes('M6 6l12 12')`);
  log('U6 reload button turns into Stop while loading:', during, '| back to Reload afterwards:', !after);
  key('ArrowLeft', { alt: true }); await waitFor(() => title() === 'Page b'); log('U7 Alt+← goes back:', title() === 'Page b');
  key('ArrowRight', { alt: true }); await waitFor(() => title() === 'Page slow'); key('ArrowRight', { alt: true }); await sleep(300); log('U8 nothing forward → message:', W().getTitle().includes('Nothing to go forward'));
  key('[', { control: true }); await waitFor(() => title() === 'Page b'); log('U9 Ctrl+[ goes back:', title() === 'Page b');
  // modifier
  log('U10 default modifier opens the bar with Ctrl+L:', (key('l', { control: true }), await waitFor(() => barOpen(), 1500)) ? true : false); key('Escape'); await sleep(300);
  ipcMain.emit('ui:set', {}, { modKey: 'super' }); await sleep(600);
  key('l', { control: true }); await sleep(400); const ctrlOpens = barOpen(); key('Escape'); await sleep(300); key('l', { meta: true }); await sleep(400);
  log('U11 modKey=super: Super+L opens the bar:', barOpen(), '| Ctrl+L no longer does:', !ctrlOpens); key('Escape', { meta: false }); await sleep(300);
  const lab = process.platform === 'darwin' ? '⌘' : process.platform === 'win32' ? 'Win' : 'Super';
  log('U12 rail tooltips follow it:', await R(`document.querySelector('[data-act=reload]').title`), '| expected', lab);
  key('/', { meta: true }); await sleep(900); const help = curWc(); log('U13 help page shows', await help.executeJavaScript(`document.querySelector('td').textContent`).catch(() => '?'), '| contains label:', (await help.executeJavaScript(`document.body.textContent`)).includes(lab + '+L'));
  key('w', { meta: true }); await sleep(400);
  // settings
  key(',', { meta: true }); const st = await waitFor(() => by('settings.html')); await sleep(1200); const S = js => st.executeJavaScript(js);
  log('U14 settings sections:', await S(`[...document.querySelectorAll('.navb')].map(b=>b.textContent).join(' | ')`));
  await S(`document.querySelector('.navb[data-id=shortcuts]').click()`); await sleep(300);
  log('U15 shortcuts page uses', lab, ':', await S(`[...document.querySelectorAll('section:not([hidden]) kbd')].filter(k=>k.textContent==='${lab}').length`), 'keycaps | any "Ctrl" left:', await S(`[...document.querySelectorAll('section:not([hidden]) kbd')].some(k=>k.textContent==='Ctrl')`));
  await S(`(()=>{const f=document.getElementById('find'); f.value='proxy'; f.dispatchEvent(new Event('input'))})()`); await sleep(300);
  log('U16 search "proxy" →', await S(`document.getElementById('ptitle').textContent`), '| visible rows:', await S(`[...document.querySelectorAll('.sr:not([hidden])')].map(r=>r.querySelector('b').textContent).join(',')`));
  await S(`(()=>{const f=document.getElementById('find'); f.value=''; f.dispatchEvent(new Event('input'))})()`);
  await S(`document.querySelector('.navb[data-id=privacy]').click()`); await sleep(200); const before = settings().blockCookies;
  await S(`[...document.querySelectorAll('section:not([hidden]) .sr')].find(r=>r.textContent.includes('third-party cookies')).querySelector('.tg').click()`); await sleep(500);
  log('U17 toggle switch writes the setting:', before, '→', settings().blockCookies);
  await S(`document.querySelector('.navb[data-id=shortcuts]').click()`); await sleep(200);
  await S(`[...document.querySelectorAll('section:not([hidden]) .seg button')].find(b=>b.textContent==='Ctrl').click()`); await sleep(500);
  log('U18 modifier choice saved:', settings().modKey, '| keycaps now read Ctrl:', await S(`[...document.querySelectorAll('section:not([hidden]) kbd')].some(k=>k.textContent==='Ctrl')`));
  ipcMain.emit('ui:closePanel', {}); await sleep(300);
  app.quit();
 } catch (e) { log('TEST ERROR', e); app.exit(1); }
});
process.on('unhandledRejection', e => log('UNHANDLED', e && e.message));
require(path.join(__dirname, '..', '..', 'main.js'));
