// Home search is self-contained; the command bar no longer appears on the home page; its shadow fits its window.
// Run: xvfb-run -a electron --no-sandbox test/electron/home-search.e2e.js   (writes /tmp/bar-seam.png + /tmp/bar-bounds.json for the pixel check)
const { app, BrowserWindow, ipcMain, webContents, session } = require('electron'); const http = require('http'), fs = require('fs'), path = require('path'), cp = require('child_process');
const UD = '/tmp/ud-hs2', PORT = 18098; app.setPath('userData', UD); app.commandLine.appendSwitch('no-sandbox'); app.commandLine.appendSwitch('host-resolver-rules', 'MAP *.test 127.0.0.1');
fs.rmSync(UD, { recursive: true, force: true }); fs.mkdirSync(UD, { recursive: true }); fs.writeFileSync(path.join(UD, 'settings.json'), JSON.stringify({ httpsOnly: false, layout: 'top', name: 'nik', startup: 'home' }));
const sleep = ms => new Promise(r => setTimeout(r, ms)), log = (...a) => console.log(...a), U = p => `http://one.test:${PORT}/${p}`;
http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end(`<title>Page ${q.url.replace(/\W/g, '')}</title><body style="background:#e9eaf6;font:20px system-ui;padding:60px"><h1>Page ${q.url}</h1>`); }).listen(PORT);
const webs = () => webContents.getAllWebContents(), by = f => webs().find(w => w.getURL().endsWith(f)), W = () => BrowserWindow.getAllWindows()[0];
const tabViews = () => W().contentView.children.filter(v => v.webContents.session !== session.defaultSession);
const curWc = () => (tabViews().find(v => v.getVisible()) || {}).webContents, homeWc = () => webs().find(w => w.getURL().includes('home.html'));
const key = (k, o = {}) => curWc().emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: k, control: false, shift: false, alt: false, meta: false, ...o });
const barView = () => W().contentView.children.find(v => v.webContents === by('bar.html')), barOpen = () => !!barView();
const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch {} await sleep(100); } return false; };
const H = js => homeWc().executeJavaScript(js), type = v => H(`(()=>{const q=document.getElementById('q'); q.focus(); q.value=${JSON.stringify(v)}; q.dispatchEvent(new Event('input')); return 1})()`);
const rd = f => { try { return fs.readFileSync(path.join(UD, f), 'utf8'); } catch { return ''; } };
const backHome = async () => { ipcMain.emit('go', {}, '', false); await waitFor(() => homeWc() && homeWc().getURL().includes('home.html')); await sleep(900); };
const nav = []; const watch = wc => { if (!wc._w) { wc._w = true; wc.on('did-start-navigation', (_, u, inPage, main) => { if (main && /^https?:/.test(u)) nav.push(u); }); } };
app.whenReady().then(async () => { await sleep(2500);
 try {
  log('N1 the command bar is NOT open on the home page at startup:', !barOpen(), '| home search is focused:', await H(`document.activeElement.id === 'q'`));
  log('N2 typing area is a plain surface (no sunken field):', await H(`(()=>{const c=getComputedStyle(document.getElementById('field')); return c.boxShadow==='none' && c.backgroundColor==='rgba(0, 0, 0, 0)' && c.backgroundImage==='none'})()`), '| raised outer bar kept:', await H(`getComputedStyle(document.getElementById('bar')).boxShadow !== 'none'`));
  watch(curWc()); await type('you'); log('N3 type-ahead inside the home bar: ghost reads', JSON.stringify(await H(`document.getElementById('ghost').textContent`)), '| hint:', await H(`document.getElementById('hint').textContent`), '| command bar still closed:', !barOpen());
  await H(`document.getElementById('q').dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',cancelable:true,bubbles:true}))`); await sleep(700);
  log('N4 Tab opens it directly →', nav.at(-1));
  await backHome(); await type('hello world'); await H(`document.getElementById('q').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',cancelable:true,bubbles:true}))`); await sleep(900);
  log('N5 Enter searches →', nav.at(-1), '| saved to search history:', /hello world/.test(rd('searches.jsonl')) || (await sleep(1800), /hello world/.test(rd('searches.jsonl'))));
  await backHome(); await type('example.org'); await H(`document.getElementById('go').click()`); await sleep(800); log('N6 arrow button opens a typed address →', nav.at(-1));
  await backHome(); await type('xq'); await H(`document.getElementById('q').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); log('N7 Esc clears the home search:', (await H(`document.getElementById('q').value`)) === '');
  await backHome(); key('l', { control: true }); await sleep(500); log('N8 Ctrl+L on home focuses the home search (no second bar):', await H(`document.activeElement.id === 'q'`), '| bar open:', barOpen());
  const n0 = tabViews().length; key('t', { control: true }); await sleep(900); log('N9 Ctrl+T opens a fresh home tab, no bar:', tabViews().length === n0 + 1, '| bar open:', barOpen(), '| search focused:', await H(`document.activeElement.id === 'q'`));
  const n1 = tabViews().length; ipcMain.emit('ui:new', {}); await sleep(900); log('N10 the + button does the same:', tabViews().length === n1 + 1, '| bar open:', barOpen());
  // command bar on an ordinary page
  ipcMain.emit('go', {}, U('page'), false); await waitFor(() => curWc().getTitle() === 'Page page'); await sleep(500); W().setSize(1100, 760); await sleep(600);
  key('l', { control: true }); await waitFor(() => barOpen()); await sleep(1200);
  const g = await by('bar.html').executeJavaScript(`(()=>{const c=document.getElementById('card').getBoundingClientRect(); return {l:Math.round(c.left), r:Math.round(innerWidth-c.right), t:Math.round(c.top), b:Math.round(innerHeight-c.bottom), w:innerWidth}})()`);
  log('N11 command bar on a normal page opens (Ctrl+L):', barOpen(), '| room around the card for its shadow →', JSON.stringify(g), '| window width:', barView().getBounds().width);
  const bb = barView().getBounds(), cb = W().getContentBounds(); fs.writeFileSync('/tmp/bar-bounds.json', JSON.stringify({ x: cb.x + bb.x, y: cb.y + bb.y, w: bb.width, h: bb.height }));
  await sleep(500); try { cp.execSync('import -window root /tmp/bar-seam.png', { env: process.env }); } catch (e) { log('(screen capture unavailable)'); }
  await by('bar.html').executeJavaScript(`document.body.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,clientX:3,clientY:3}))`); await sleep(400); log('N12 clicking outside the card closes the bar:', !barOpen());
  key('k', { control: true }); await sleep(500); log('N13 Ctrl+K opens it from anywhere:', barOpen()); key('Escape'); await sleep(300);
  app.quit();
 } catch (e) { log('TEST ERROR', e); app.exit(1); }
});
process.on('unhandledRejection', e => log('UNHANDLED', e && e.message));
require(path.join(__dirname, '..', '..', 'main.js'));
