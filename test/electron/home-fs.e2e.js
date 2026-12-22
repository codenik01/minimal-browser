// Home page controls, full-screen exit, settings scroll. Run: xvfb-run -a electron --no-sandbox test/electron/home-fs.e2e.js
const { app, BrowserWindow, ipcMain, dialog, webContents, session } = require('electron'); const http = require('http'), fs = require('fs'), path = require('path');
const UD = '/tmp/ud-hf', PORT = 18097; app.setPath('userData', UD); app.commandLine.appendSwitch('no-sandbox'); app.commandLine.appendSwitch('host-resolver-rules', 'MAP *.test 127.0.0.1');
fs.rmSync(UD, { recursive: true, force: true }); fs.mkdirSync(UD, { recursive: true }); fs.writeFileSync(path.join(UD, 'settings.json'), JSON.stringify({ httpsOnly: false, layout: 'top', name: 'Nikhil', startup: 'home' }));
// Deterministic full-screen: the headless X server has no window manager, so model the OS state and emit the real events.
let fsFlag = false; const fsCalls = [];
BrowserWindow.prototype.setFullScreen = function (v) { fsCalls.push(v); fsFlag = v; setTimeout(() => this.emit(v ? 'enter-full-screen' : 'leave-full-screen'), 15); };
BrowserWindow.prototype.isFullScreen = () => fsFlag;
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: ['/tmp/wp-test.png'] });
const sleep = ms => new Promise(r => setTimeout(r, ms)), log = (...a) => console.log(...a), U = p => `http://one.test:${PORT}/${p}`;
http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); if (q.url.startsWith('/evil')) return r.end(`<title>Evil</title><script>location.href='https://minimal.invalid/ql?add=evil.com'</script>`); r.end(`<title>Page ${q.url.replace(/\W/g, '')}</title><h1>x</h1>`); }).listen(PORT);
const webs = () => webContents.getAllWebContents(), by = f => webs().find(w => w.getURL().endsWith(f)), W = () => BrowserWindow.getAllWindows()[0];
const tabViews = () => W().contentView.children.filter(v => v.webContents.session !== session.defaultSession);
const curView = () => tabViews().find(v => v.getVisible()), curWc = () => (curView() || {}).webContents;
const mkEv = () => { const e = { p: false, preventDefault() { e.p = true; } }; return e; };
const key = (k, o = {}) => { const e = mkEv(); curWc().emit('before-input-event', e, { type: 'keyDown', key: k, control: false, shift: false, alt: false, meta: false, ...o }); return e.p; };
const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch {} await sleep(100); } return false; };
const settings = () => JSON.parse(fs.readFileSync(path.join(UD, 'settings.json'), 'utf8'));
const homeWc = () => webs().find(w => w.getURL().includes('home.html'));
const H = js => homeWc().executeJavaScript(js);
const inW = v => W().contentView.children.includes(v);
app.whenReady().then(async () => { await sleep(2000);
 try {
  // ───── Settings scroll (small window, every section)
  W().setSize(1000, 640); await sleep(500);
  key(',', { control: true }); const st = await waitFor(() => by('settings.html')); await sleep(1200); const S = js => st.executeJavaScript(js);
  const m = await S(`(()=>{const b=document.getElementById('body'),c=document.getElementById('card').getBoundingClientRect(); return {sh:b.scrollHeight,ch:b.clientHeight,cardBottom:Math.round(c.bottom),vh:innerHeight}})()`);
  log('S1 General can scroll:', m.sh > m.ch, `(content ${m.sh}px in a ${m.ch}px pane)`, '| card fits the window:', m.cardBottom <= m.vh);
  st.sendInputEvent({ type: 'mouseWheel', x: 600, y: 400, deltaX: 0, deltaY: -500, canScroll: true }); await sleep(500);
  log('S2 mouse wheel scrolls it:', (await S(`document.getElementById('body').scrollTop`)) > 0);
  let ok = true; const bad = [];
  for (const id of ['general', 'appearance', 'privacy', 'downloads', 'performance', 'network', 'shortcuts', 'data', 'about']) {
    await S(`document.querySelector('.navb[data-id=${id}]').click()`); await sleep(150);
    const r = await S(`(()=>{const b=document.getElementById('body'); b.scrollTop=b.scrollHeight; const rows=[...document.querySelectorAll('section:not([hidden]) .group:not([hidden])')]; const last=rows[rows.length-1].getBoundingClientRect(), pane=b.getBoundingClientRect(); return last.bottom <= pane.bottom + 2})()`);
    if (!r) { ok = false; bad.push(id); }
  }
  log('S3 every section can be scrolled to its last block:', ok, bad.join(',') || '');
  ipcMain.emit('ui:closePanel', {}); await sleep(300); W().setSize(1100, 760); await sleep(400);
  // ───── Home page
  ipcMain.emit('go', {}, '', true); await waitFor(() => homeWc()); await sleep(1200);
  log('H1 default shortcuts (YouTube, GitHub, +):', await H(`document.querySelectorAll('.tw').length`), 'tiles + add button | name shown:', await H(`document.querySelector('#hi b').textContent`), '| logo loads:', await H(`new Promise(r=>{const i=document.querySelector('#brand img'); r(i.complete && i.naturalWidth>0)})`));
  await H(`cmd('ql?add=example.com')`); await waitFor(async () => (await H(`document.querySelectorAll('.tw').length`)) === 3); log('H2 add a shortcut:', await H(`[...document.querySelectorAll('.tw a')].map(a=>a.title).join(',')`));
  await H(`cmd('ql?del=2')`); await waitFor(async () => (await H(`document.querySelectorAll('.tw').length`)) === 2); log('H3 remove it:', await H(`document.querySelectorAll('.tw').length`));
  await H(`cmd('ql?add=notaurl')`); await sleep(900); log('H4 invalid address refused:', (await H(`document.querySelectorAll('.tw').length`)) === 2, '|', W().getTitle().split(' · ').slice(-1)[0]);
  await H(`cmd('theme?to=dark')`); await sleep(1000); log('H5 theme button → dark:', settings().theme, '| page is dark:', await H(`matchMedia('(prefers-color-scheme: dark)').matches`), '| icon is a moon:', await H(`document.getElementById('theme').innerHTML.includes('A8 8')`));
  await H(`document.getElementById('theme').click()`); await sleep(1000); log('H6 click it again → light:', settings().theme, '| page is light:', !(await H(`matchMedia('(prefers-color-scheme: dark)').matches`)));
  await H(`cmd('wp?set=sky')`); await waitFor(async () => (await H(`getComputedStyle(document.documentElement).getPropertyValue('--w1').trim()`)) === '#d9ecfb'); log('H7 background "Sky":', settings().wallpaper);
  await H(`cmd('wp?pick=1')`); await waitFor(async () => (await H(`document.body.classList.contains('custom')`))); await sleep(500);
  log('H8 own picture:', settings().wallpaper, settings().wallpaperFile, '| copied into the data folder:', fs.existsSync(path.join(UD, 'wallpaper.png')), '| renders (500px wide):', await H(`new Promise(r=>{const i=new Image(); i.onload=()=>r(i.naturalWidth); i.onerror=()=>r(0); i.src=new URLSearchParams(location.search).get('wpu')})`), '| background set:', await H(`getComputedStyle(document.getElementById('wp')).backgroundImage.includes('wallpaper.png')`));
  await H(`document.getElementById('wpReset').click()`); await sleep(1000); log('H9 Reset → waves, not custom:', settings().wallpaper, !(await H(`document.body.classList.contains('custom')`)));
  await H(`document.getElementById('image').click()`); log('H10 picture button opens the chooser:', !(await H(`document.getElementById('pwp').hidden`)), '| swatches:', await H(`document.querySelectorAll('#sw button').length`)); await H(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  await H(`document.getElementById('priv').click()`); log('H11 "Browse privately" card opens the privacy dashboard:', !!(await waitFor(() => by('privacy.html')))); ipcMain.emit('ui:closePanel', {}); await sleep(300);
  await H(`document.getElementById('brand').click()`); const st2 = await waitFor(() => by('settings.html')); await sleep(1000); log('H12 logo pill opens Settings → About:', await st2.executeJavaScript(`!document.querySelector('section[data-id=about]').hidden`)); ipcMain.emit('ui:closePanel', {}); await sleep(300);
  const before = settings().quickLinks; ipcMain.emit('go', {}, U('evil'), false); await sleep(1500); log('H13 a website cannot use the home commands:', settings().quickLinks === before);
  ipcMain.emit('go', {}, '', false); await sleep(1200);
  // ───── Full screen
  const rail = by('rail.html'), R = js => rail.executeJavaScript(js);
  log('F0 rail has a full-screen button:', await R(`[...document.querySelectorAll('#r .ctl')].map(b=>b.dataset.act).join(',')`));
  key('F11'); await sleep(500); const ov = await waitFor(() => by('fsexit.html'));
  log('F1 F11 enters full screen:', fsCalls.at(-1) === true, '| exit button appears:', !!ov && inW(webs().find(w => w === ov) && W().contentView.children.find(v => v.webContents === ov)), '| rail button now says:', await R(`document.querySelector('[data-act=fullscreen]').getAttribute('aria-label')`));
  await ov.executeJavaScript(`document.getElementById('x').click()`); await sleep(500); log('F2 clicking the on-screen "Exit full screen" button leaves it:', fsCalls.at(-1) === false, '| button removed:', !inW(W().contentView.children.find(v => v.webContents === ov)));
  key('F11'); await sleep(400); const prevented = key('Escape'); await sleep(400); log('F3 Esc leaves full screen:', fsCalls.at(-1) === false, '| handled by the browser:', prevented);
  log('F4 Esc with nothing to do is left to the page (menus, dialogs, players):', key('Escape') === false);
  key('k', { control: true }); await sleep(300); log('F5 Esc still closes the command bar first:', key('Escape') === true); await sleep(200);
  await R(`document.querySelector('[data-act=fullscreen]').click()`); await sleep(400); log('F6 rail button enters full screen:', fsCalls.at(-1) === true); key('F11'); await sleep(400);
  // a page's own full screen (video player)
  const tab = curWc(), js = []; tab.executeJavaScript = code => { js.push(code); return Promise.resolve(); };
  const [cw, ch] = W().getContentSize(); tab.emit('enter-html-full-screen'); await sleep(500);
  const b = curView().getBounds(); log('F7 page full screen (video): fills the window:', b.x === 0 && b.y === 0 && b.width === cw && b.height === ch, '| bar hidden:', !by('rail.html') || !W().contentView.children.find(v => v.webContents === rail).getVisible(), '| exit button shown:', !!by('fsexit.html') && inW(W().contentView.children.find(v => v.webContents === by('fsexit.html'))));
  const esc = key('Escape'); log('F8 Esc exits the page full screen:', esc, js.some(c => c.includes('exitFullscreen')));
  tab.emit('leave-html-full-screen'); await sleep(500); const b2 = curView().getBounds(); log('F9 layout restored afterwards:', b2.y > 0 || b2.x > 0 || b2.width < cw, '| bar visible again:', W().contentView.children.find(v => v.webContents === rail).getVisible());
  app.quit();
 } catch (e) { log('TEST ERROR', e); app.exit(1); }
});
process.on('unhandledRejection', e => log('UNHANDLED', e && e.message));
require(path.join(__dirname, '..', '..', 'main.js'));
