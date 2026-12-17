const { app, BrowserWindow, WebContentsView, ipcMain, clipboard, Menu, nativeTheme, session, dialog, shell } = require('electron');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const native = require('./native'); // Rust addon if built (npm run build:native), else pure-JS twin
const { History } = require('./src/history');
const { SessionStore } = require('./src/session');

const D = {
  name: '', layout: 'keyboard', theme: 'system', accent: '#7c8cff', anim: true, engine: 'https://duckduckgo.com/?q=',
  // privacy
  blockTrackers: true, blockCookies: true, stripParams: true, httpsOnly: true, wipe: false,
  saveHistory: true, saveSearches: true, startup: 'home', startPage: '',
};
const file = () => path.join(app.getPath('userData'), 'settings.json');
let S = { ...D };
try { S = { ...D, ...JSON.parse(fs.readFileSync(file(), 'utf8')) }; } catch {}

const HB = pathToFileURL(path.join(__dirname, 'home.html')).href;
const homeURL = () => HB + '?' + new URLSearchParams({ name: S.name, accent: S.accent });
const isHome = u => u.startsWith(HB);
const hostOf = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const rows = [
  ['Ctrl+L / Ctrl+K', 'Command bar: URL, search, tab switcher'], ['Tab (in bar)', 'Accept the grey suggestion and open that site directly'],
  ['→ (in bar)', 'Complete the suggestion text without opening'], ['Ctrl+T', 'New tab (Alt+Enter in bar too)'],
  ['Ctrl+W / Ctrl+Shift+T', 'Close / reopen tab (the list survives restarts)'], ['Ctrl+H', 'History: pages and searches, search, delete, clear'], ['Ctrl+Tab / Ctrl+Shift+Tab', 'Next / previous tab'],
  ['Ctrl+1…8, Ctrl+9', 'Jump to tab / last tab'], ['Alt+← / Alt+→  or  Ctrl+[ / ]', 'Back / forward'],
  ['Ctrl+R / F5', 'Reload (Ctrl+Shift+R: hard)'], ['Ctrl+F', 'Find (/text) · F3 / Shift+F3'],
  ['Ctrl + / − / 0', 'Zoom'], ['Ctrl+,', 'Settings'], ['Ctrl+B', 'Cycle layout: keyboard / left / right / top'],
  ['Ctrl+Shift+C', 'Copy URL'], ['F11', 'Fullscreen'],
  ['F12 / Ctrl+Shift+I', 'Toggle DevTools'], ['Right-click → Inspect Element', 'Inspect the element under the cursor'],
  ['Ctrl+Shift+Delete', 'Clear cookies, cache, site data, history and closed tabs now'], ['Esc', 'Close panel / stop / clear find'], ['Ctrl+Q', 'Quit'],
];
const HELP = 'data:text/html;charset=utf-8,' + encodeURIComponent(`<title>Shortcuts</title><style>:root{color-scheme:light dark}body{font:14px system-ui;max-width:600px;margin:10vh auto;padding:0 20px;line-height:1.9}td:first-child{opacity:.55;padding-right:28px;white-space:nowrap}</style><table>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`);

// ── Chromium switches: GPU speed + fewer background connections / ad-tech APIs ──
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('no-pings');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-features', 'Translate,MediaRouter,OptimizationHints,BrowsingTopics,PrivacySandboxAdsAPIs,InterestCohortAPI,FledgeInterestGroup');

// Present as plain Chrome everywhere (also covers favicon fetches, which bypass the tab session)
app.userAgentFallback = app.userAgentFallback.replace(/\s(Electron|minimal-browser)\/\S+/gi, '');

const PART = 'persist:web';
let win, bar, rail, ses, hist, sess, tabs = [], cur = -1, barOpen = false, newTabMode = false, lastFind = '', barH = 60, blocked = 0;
const panels = {}; let panel = ''; // lazily created overlay views ('settings', 'history'); `panel` = the open one
const noUpgrade = new Set(), upgraded = new Set();
const cw = () => tabs[cur].webContents;
const RAIL = 52, TOP = 40;
const nh = wc => wc.navigationHistory || wc; // newer Electron moved back/forward here
const back = wc => nh(wc).goBack(), fwd = wc => nh(wc).goForward();

function resolve(s) { // → { url, query? }  (query is set only when the text became a web search)
  s = s.trim();
  if (!s) return { url: homeURL() };
  if (/^(https?|file|about|data):/i.test(s)) return { url: s };
  if (!/\s/.test(s) && (/^localhost(:\d+)?(\/|$)/i.test(s) || /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(s))) return { url: 'https://' + s };
  return { url: S.engine + encodeURIComponent(s), query: s };
}
const toURL = s => resolve(s).url;
function navigateText(text, nt) {
  const { url, query } = resolve(text);
  if (query && S.saveSearches) hist.addSearch(query);
  nt ? newTab(url) : load(cw(), url);
}

// ───────────────────────── privacy layer ─────────────────────────
const isLocal = h => h === 'localhost' || !h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || /\.(local|localhost|internal|lan|home|test)$/.test(h);
const ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
const mediaOK = new Set(), asked = new Map();
let pt = 0;
const pushSoon = () => { if (pt) return; pt = setTimeout(() => { pt = 0; if (panel === 'settings' && panels.settings) panels.settings.webContents.send('state', state()); }, 1000); };

function setupSession() {
  ses = session.fromPartition(PART);
  ses.setSpellCheckerEnabled(false); // Linux/Windows spellcheck downloads dictionaries from Google
  ses.setDevicePermissionHandler(() => false); // USB / HID / serial
  ses.setPermissionCheckHandler((wc, perm, origin) => ALLOW.has(perm) || (perm === 'media' && mediaOK.has(hostOf(origin))));
  ses.setPermissionRequestHandler((wc, perm, cb, det) => {
    if (ALLOW.has(perm)) return cb(true);
    if (perm !== 'media') return cb(false); // location, notifications, midi, ... always denied
    const host = hostOf(det.requestingUrl), types = (det.mediaTypes || ['camera/mic']).join(' & ');
    if (asked.has(host + types)) return cb(asked.get(host + types));
    dialog.showMessageBox(win, { type: 'question', buttons: ['Block', 'Allow'], defaultId: 0, cancelId: 0, message: `${host} wants to use your ${types}`, detail: 'Your choice lasts until you quit.' })
      .then(r => { const ok = r.response === 1; asked.set(host + types, ok); if (ok) mediaOK.add(host); cb(ok); });
  });

  const urls = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'];
  ses.webRequest.onBeforeRequest({ urls }, (d, cb) => {
    const main = d.resourceType === 'mainFrame', url = d.url;
    if (main && S.stripParams && d.method === 'GET') { const c = native.cleanUrl(url); if (c) return cb({ redirectURL: c }); }
    if (S.httpsOnly && url.startsWith('http://')) {
      const h = hostOf(url);
      if (!isLocal(h) && !noUpgrade.has(h)) { if (main) upgraded.add(h); return cb({ redirectURL: 'https://' + url.slice(7) }); }
    }
    if (!main && S.blockTrackers && d.webContents && native.classify(url, d.webContents.getURL()) & 1) { blocked++; pushSoon(); return cb({ cancel: true }); }
    cb({});
  });
  ses.webRequest.onBeforeSendHeaders({ urls }, (d, cb) => {
    const h = d.requestHeaders;
    h['Sec-GPC'] = '1'; h.DNT = '1';
    if (h.Referer) { try { const r = new URL(h.Referer); if (r.origin !== new URL(d.url).origin) h.Referer = r.origin + '/'; } catch {} } // cross-site: origin only
    if (S.blockCookies && h.Cookie && d.resourceType !== 'mainFrame' && d.webContents && native.classify(d.url, d.webContents.getURL()) & 2) delete h.Cookie;
    cb({ requestHeaders: h });
  });
  ses.webRequest.onHeadersReceived({ urls }, (d, cb) => {
    if (S.blockCookies && d.resourceType !== 'mainFrame' && d.responseHeaders && d.webContents && native.classify(d.url, d.webContents.getURL()) & 2) {
      const rh = d.responseHeaders; let ch = false;
      for (const k of Object.keys(rh)) if (k.toLowerCase() === 'set-cookie') { delete rh[k]; ch = true; }
      if (ch) return cb({ responseHeaders: rh });
    }
    cb({});
  });
}

async function wipe() {
  try { await ses.clearStorageData(); await ses.clearCache(); await ses.clearHostResolverCache(); await ses.clearAuthCache(); } catch {}
}
// Certificate errors are never bypassed (Chromium’s default, stated explicitly so nobody adds a bypass by accident)
app.on('certificate-error', (e, wc, url, err, cert, cb) => { e.preventDefault(); cb(false); });
let wiped = false;
const purgeFiles = () => { hist.purge(); sess.purge(); try { fs.rmSync(path.join(app.getPath('userData'), 'sites.txt'), { force: true }); } catch {} };
const applyPersist = () => { hist.setPersist(!S.wipe); sess.setPersist(!S.wipe); };
const retypeahead = () => { native.forget(); native.importSites(hist.typeAheadData()); }; // type-ahead memory = what's in history
function saveSessionNow() { if (!S.wipe && win && !win.isDestroyed()) sess.save(snapshot()); sess.saveNow(); }
app.on('before-quit', e => {
  if (S.wipe && !wiped) {
    e.preventDefault(); wiped = true;
    wipe().then(() => { native.forget(); purgeFiles(); app.quit(); });
  } else if (!S.wipe) { saveSessionNow(); hist.flush(); sess.flush(); }
});

// ───────────────────────── layout / state ─────────────────────────
function layout() {
  const [w, h] = win.getContentSize(), L = S.layout;
  const x = L === 'left' ? RAIL : 0, y = L === 'top' ? TOP : 0, pw = w - (L === 'left' || L === 'right' ? RAIL : 0), ph = h - y;
  tabs.forEach(v => v.setBounds({ x, y, width: pw, height: ph }));
  rail.setVisible(L !== 'keyboard');
  rail.setBounds(L === 'top' ? { x: 0, y: 0, width: w, height: TOP } : L === 'left' ? { x: 0, y: 0, width: RAIL, height: h } : { x: w - RAIL, y: 0, width: RAIL, height: h });
  if (panel && panels[panel]) panels[panel].setBounds({ x, y, width: pw, height: ph });
  if (barOpen) sizeBar(barH);
}
function sizeBar(h) {
  barH = h;
  const [w, ch] = win.getContentSize(), bw = Math.min(680, w);
  bar.setBounds({ x: Math.round((w - bw) / 2), y: 0, width: bw, height: Math.min(h, ch) });
}

// A restored tab stays unloaded (no network, no renderer work) until it is first shown; its saved URL/title stand in meanwhile.
const urlOf = v => v.webContents.getURL() || v._last || '';
const titleOf = v => v.webContents.getTitle() || v._title || '';
const tabInfo = (v, i) => ({ i, title: titleOf(v), url: urlOf(v), icon: v._icon || '' });
const snapshot = () => ({ tabs: tabs.filter(v => !v.webContents.isDestroyed()).map(v => { const u = v._last || ''; return isHome(u) || !u ? { u: '', t: '' } : { u, t: titleOf(v) }; }), cur });
const sessionSoon = () => { if (win && !win.isDestroyed() && tabs.length) sess.save(snapshot()); };
const state = shot => ({ s: S, cur, shot, blocked, eng: native.kind, bl: native.blocklistSize(), tabs: tabs.map(tabInfo) });
function push() {
  if (!tabs[cur]) return;
  const st = state();
  rail.webContents.send('state', st); for (const p of Object.values(panels)) p.webContents.send('state', st);
  const b = tabs[cur]._blocked, n = [b.popup && `${b.popup} popup${b.popup > 1 ? 's' : ''} blocked`, b.link && `${b.link} link${b.link > 1 ? 's' : ''} blocked`].filter(Boolean).join(', ');
  win.setTitle(`${cur + 1}/${tabs.length} · ${titleOf(tabs[cur]) || 'Minimal'}${n ? ' · ' + n : ''}`);
}

function show(i) {
  cur = i;
  tabs.forEach((v, j) => v.setVisible(j === i));
  const v = tabs[i];
  if (v._pending) { const u = v._pending; v._pending = null; v._noHist = u; load(v.webContents, u); } // first time shown (a restore is not a new visit)
  layout(); cw().focus(); push(); sessionSoon();
}

// ───────────────────────── DevTools / context menu ─────────────────────────
const toggleDev = wc => (wc.isDevToolsOpened() ? wc.closeDevTools() : wc.openDevTools({ mode: 'detach' }));
function inspect(wc, x, y) {
  if (!wc.isDevToolsOpened()) wc.openDevTools({ mode: 'detach' });
  wc.inspectElement(x, y);
  if (wc.devToolsWebContents) wc.devToolsWebContents.focus();
}
function contextMenu(wc, p) {
  const t = [];
  if (p.linkURL) t.push({ label: 'Open link in new tab', click: () => newTab(p.linkURL) }, { label: 'Copy link address', click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' });
  if (p.mediaType === 'image') t.push({ label: 'Copy image', click: () => wc.copyImageAt(p.x, p.y) }, { label: 'Copy image address', click: () => clipboard.writeText(p.srcURL) }, { type: 'separator' });
  if (p.isEditable) t.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' });
  else if (p.selectionText) {
    const s = p.selectionText.trim(), short = s.length > 28 ? s.slice(0, 28) + '…' : s;
    t.push({ role: 'copy' }, { label: `Search for “${short}”`, click: () => navigateText(s, true) }, { type: 'separator' });
  }
  t.push(
    { label: 'Back', enabled: nh(wc).canGoBack(), click: () => back(wc) },
    { label: 'Forward', enabled: nh(wc).canGoForward(), click: () => fwd(wc) },
    { label: 'Reload', click: () => wc.reload() },
    { type: 'separator' },
    { label: 'Inspect Element', accelerator: 'CommandOrControl+Shift+I', registerAccelerator: false, click: () => inspect(wc, p.x, p.y) },
  );
  Menu.buildFromTemplate(t).popup({ window: win });
}

// ───────────────────────── tabs ─────────────────────────
// ───────────────────────── error pages, popups, external links ─────────────────────────
const RETRY = u => 'https://minimal.invalid/retry?u=' + encodeURIComponent(u);
const jsStr = x => JSON.stringify(x).replace(/</g, '\\u003c');
function infoPage({ title, h, p, host = '', code = '', actions = [], online = '' }) {
  const body = esc(p).replace('{host}', `<b>${esc(host)}</b>`);
  const btns = actions.map(a => a.back ? `<a class="b" href="#" onclick="history.back();return false">${esc(a.label)}</a>` : `<a class="b" href="${esc(a.href)}">${esc(a.label)}</a>`).join('');
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(
    `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>:root{color-scheme:light dark}body{font:15px/1.6 system-ui,sans-serif;max-width:520px;margin:14vh auto;padding:0 20px}` +
    `h2{font-weight:500;margin:0 0 12px}.c{opacity:.45;font-size:12px;font-family:ui-monospace,monospace}.b{display:inline-block;margin:14px 10px 0 0;padding:7px 16px;border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:8px;color:inherit;text-decoration:none}.b:hover{background:color-mix(in srgb,currentColor 8%,transparent)}</style>` +
    `<h2>${esc(h)}</h2><p>${body}</p>${code ? `<p class="c">${esc(code)}</p>` : ''}<div>${btns}</div>` +
    (online ? `<script>addEventListener('online',()=>{location.href=${jsStr(RETRY(online))}})</script>` : ''));
}

// Chromium net error codes
const isTls = c => (c <= -200 && c >= -220) || c === -107 || c === -113 || c === -501;       // certificate / TLS problems
const CONN = new Set([-100, -101, -102, -103, -104, -109, -118, -324, -7]);                  // reset, refused, timeout, empty reply…
const DNS = new Set([-105, -137]);
const OFFLINE = new Set([-106, -21]);
const CERT_WHY = {
  '-200': 'The certificate was issued for a different site name.',
  '-201': 'The certificate has expired or is not valid yet. This also happens when your computer’s clock is wrong.',
  '-202': 'The certificate was issued by an authority this device doesn’t trust. It may be self-signed, or someone on the network may be intercepting the connection.',
  '-206': 'The certificate has been revoked by its issuer.',
};

function errorPageFor(code, desc, u, host) {
  const retry = { label: 'Try again', href: RETRY(u) };
  if (isTls(code)) { // never offer a way around this
    return infoPage({ title: 'Connection not private', h: 'Your connection isn’t private', host, code: desc,
      p: `{host} presented a certificate this browser can’t trust. ${CERT_WHY[code] || 'A secure connection could not be established.'} This browser does not offer a way to bypass certificate errors.`,
      actions: [{ label: 'Go back', back: true }, retry] });
  }
  if (S.httpsOnly && u.startsWith('https://') && upgraded.has(host) && CONN.has(code)) { // no HTTPS service on that host
    return infoPage({ title: 'Not secure', h: 'This site doesn’t support HTTPS', host, code: desc,
      p: '{host} didn’t answer over HTTPS. Over plain HTTP, anyone on the network can read or change what you see.',
      actions: [{ label: 'Go back', back: true }, { label: 'Continue over HTTP anyway', href: 'https://minimal.invalid/http?u=' + encodeURIComponent(u.replace(/^https:/, 'http:')) }] });
  }
  if (OFFLINE.has(code)) return infoPage({ title: 'Offline', h: 'You’re offline', code: desc, p: 'No network connection. This page reloads by itself when you’re back online.', actions: [retry], online: u });
  if (DNS.has(code)) return infoPage({ title: 'Site not found', h: 'Can’t find that site', host, code: desc, p: 'The address of {host} could not be found. Check the spelling, or your DNS settings.', actions: [retry] });
  if (CONN.has(code)) return infoPage({ title: 'Can’t reach site', h: 'Can’t reach this site', host, code: desc, p: '{host} refused the connection, didn’t answer, or dropped it. The server may be down.', actions: [retry] });
  return infoPage({ title: 'Page failed to load', h: 'This page can’t be loaded', host, code: desc, p: '{host} could not be loaded.', actions: [retry] });
}

// Real user input within the last 5 s (Chrome’s transient-activation window) counts as a gesture.
const hasGesture = v => Date.now() - (v._gesture || 0) < 5000;
const note = (v, kind) => { v._blocked[kind]++; push(); };
const load = (wc, u) => wc.loadURL(u).catch(() => {}); // failures are shown by did-fail-load, don’t leak rejections

// Links that leave the browser: only a short allowlist, only after a real click, always with a prompt.
const EXTERNAL = new Set(['mailto', 'tel', 'sms', 'callto', 'facetime', 'facetime-audio', 'magnet', 'webcal', 'geo', 'tg', 'whatsapp', 'spotify', 'discord', 'slack', 'zoommtg', 'zoomus', 'msteams', 'steam']);
const schemeOf = u => ((/^([a-z][a-z0-9+.-]*):/i.exec(u) || [])[1] || '').toLowerCase();
let asking = false;
async function externalLink(v, u) {
  const sc = schemeOf(u);
  if (!EXTERNAL.has(sc) || !hasGesture(v) || asking || u.length > 2000 || /[\u0000-\u001f\u007f]/.test(u)) return note(v, 'link');
  asking = true;
  try {
    const who = hostOf(v.webContents.getURL()) || 'This page';
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Cancel', 'Open'], defaultId: 0, cancelId: 0, noLink: true,
      message: `${who} wants to open a ${sc}: link in another app`, detail: u.length > 160 ? u.slice(0, 160) + '…' : u });
    if (r.response === 1) shell.openExternal(u).catch(() => {});
  } finally { asking = false; }
}
const remember = (v, u) => { if (/^https?:/.test(u) || isHome(u)) v._last = u; };

function makeTab() {
  const v = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, partition: PART, spellcheck: false, webSecurity: true, allowRunningInsecureContent: false, safeDialogs: true, navigateOnDragDrop: false } });
  v._blocked = { popup: 0, link: 0 };
  const wc = v.webContents;
  wc.setWebRTCIPHandlingPolicy('default_public_interface_only'); // no local-IP leak, calls still work
  wc.on('before-input-event', (e, i) => { if (i.type === 'keyDown') v._gesture = Date.now(); hotkey(e, i); });
  wc.on('before-mouse-event', (_, m) => { if (m.type === 'mouseDown') v._gesture = Date.now(); });
  wc.on('context-menu', (_, p) => contextMenu(wc, p));
  wc.setWindowOpenHandler(({ url }) => {
    if (!hasGesture(v)) { note(v, 'popup'); return { action: 'deny' }; } // popup without a click/keypress
    if (/^https?:/i.test(url)) newTab(url); else externalLink(v, url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, u) => {
    if (u.startsWith('https://minimal.invalid/')) {
      e.preventDefault();
      const here = wc.getURL();
      if (!(isHome(here) || here.startsWith('data:'))) return; // only our own pages may use internal commands
      const x = new URL(u);
      if (x.pathname === '/settings') openSettings();
      else if (x.pathname === '/type') openBar(false, x.searchParams.get('q') || '');
      else if (x.pathname === '/http') { const t = x.searchParams.get('u') || ''; if (/^http:\/\//i.test(t)) { noUpgrade.add(hostOf(t)); load(wc, t); } }
      else if (x.pathname === '/retry') { const t = x.searchParams.get('u') || ''; load(wc, /^https?:\/\//i.test(t) || isHome(t) ? t : homeURL()); }
      else { const q = x.searchParams.get('q') || ''; const r = resolve(q); if (r.query && S.saveSearches) hist.addSearch(r.query); load(wc, r.url); }
    } else if (!/^https?:/i.test(u)) { e.preventDefault(); externalLink(v, u); } // mailto:, tel:… ask first; file:, javascript:… blocked
  });
  wc.on('will-frame-navigate', d => { // iframes can’t launch apps either
    if (!d.isMainFrame && EXTERNAL.has(schemeOf(d.url))) { d.preventDefault(); externalLink(v, d.url); }
  });
  wc.on('did-fail-load', (_, code, desc, u, isMain) => {
    if (!isMain || code === -3 || !/^https?:/i.test(u)) return; // -3 = aborted by a newer navigation
    setImmediate(() => { if (!wc.isDestroyed()) load(wc, errorPageFor(code, desc, u, hostOf(u))); });
  });
  wc.on('render-process-gone', (_, d) => {
    if (d.reason === 'clean-exit') return;
    setImmediate(() => { if (!wc.isDestroyed()) load(wc, infoPage({ title: 'Tab crashed', h: 'This tab crashed', code: `${d.reason} (exit ${d.exitCode})`,
      p: 'The page stopped responding and was shut down. Your other tabs are not affected.', actions: [{ label: 'Reload', href: RETRY(v._last || homeURL()) }] })); });
  });
  wc.on('page-title-updated', (_, t) => { v._title = t; if (v._hid) hist.setTitle(v._hid, t); push(); sessionSoon(); });
  wc.on('page-favicon-updated', (_, f) => { v._icon = f[0] || ''; push(); });
  wc.on('did-navigate', (_, u) => { v._icon = ''; v._blocked = { popup: 0, link: 0 }; remember(v, u); recordVisit(v, u, ''); push(); sessionSoon(); });
  wc.on('did-navigate-in-page', (_, u, isMain) => { if (isMain) { remember(v, u); recordVisit(v, u, wc.getTitle()); sessionSoon(); } });
  win.contentView.addChildView(v);
  return v;
}
function newTab(url = homeURL()) {
  const v = makeTab();
  tabs.splice(cur + 1, 0, v);
  show(cur + 1);
  load(v.webContents, url);
}
function restoreTabs(list, at) {
  for (const t of list) { const v = makeTab(); v._last = v._pending = t.u || homeURL(); v._title = t.t; tabs.push(v); }
  show(at);
}
// Browsing history: pages only (search-result pages are skipped, see src/history.js). Also feeds type-ahead.
function recordVisit(v, u, title) {
  v._hid = 0;
  if (v._noHist) { const same = v._noHist === u; v._noHist = null; if (same) { v._hurl = u; return; } }
  if (!/^https?:/i.test(u)) return;
  if (S.saveHistory) {
    if (v._hurl !== u) v._hid = hist.visit(u, title);
    native.learn(hostOf(u));
  }
  v._hurl = u;
}

function closeTab() {
  closeBar(); closePanel();
  const v = tabs[cur];
  if (v._last && !isHome(v._last)) sess.pushClosed(v._last, titleOf(v));
  win.contentView.removeChildView(v);
  v.webContents.close();
  tabs.splice(cur, 1);
  if (!tabs.length) { cur = -1; newTab(); openBar(false); return; }
  show(Math.min(cur, tabs.length - 1)); // (show also saves the session)
}

function openBar(nt, prefill = '') {
  closePanel();
  newTabMode = nt; barOpen = true;
  win.contentView.addChildView(bar);
  sizeBar(barH);
  bar.webContents.focus();
  const u = cw().getURL();
  bar.webContents.send('open', {
    tabs: tabs.map(tabInfo),
    cur, nt, prefill, s: S, url: nt || u.startsWith('data:') || isHome(u) ? '' : u,
  });
}
function closeBar() {
  if (!barOpen) return;
  barOpen = false; win.contentView.removeChildView(bar); cw().focus();
}

async function openPanel(name) {
  closeBar();
  if (panel === name) return;
  if (panel) closePanel();
  panel = name;
  let shot = '';
  try { shot = 'data:image/jpeg;base64,' + (await cw().capturePage()).toJPEG(55).toString('base64'); } catch {}
  if (!panels[name]) panels[name] = await makeUI(name + '.html'); // created on first use, not at startup
  if (panel !== name) return;
  win.contentView.addChildView(panels[name]);
  layout(); panels[name].webContents.focus();
  panels[name].webContents.send('state', state(shot));
}
function closePanel() {
  if (!panel) return;
  const v = panels[panel]; panel = '';
  if (v) win.contentView.removeChildView(v);
  cw().focus();
}
const openSettings = () => openPanel('settings');

function set(o) {
  const ch = [];
  for (const k of Object.keys(D)) if (k in o && typeof o[k] === typeof D[k]) { S[k] = k === 'name' ? String(o[k]).slice(0, 40) : k === 'startPage' ? String(o[k]).trim().slice(0, 500) : o[k]; ch.push(k); }
  if (!/^#[0-9a-f]{6}$/i.test(S.accent)) S.accent = D.accent;
  if (!/^https:\/\//.test(S.engine)) S.engine = D.engine;
  if (!['keyboard', 'top', 'left', 'right'].includes(S.layout)) S.layout = D.layout;
  if (!['home', 'restore', 'page'].includes(S.startup)) S.startup = D.startup;
  if (S.startPage && !/^https?:\/\/\S+$/i.test(S.startPage)) S.startPage = '';
  try { fs.writeFileSync(file(), JSON.stringify(S)); } catch {}
  if (ch.includes('wipe')) { applyPersist(); if (S.wipe) purgeFiles(); else sessionSoon(); } // wipe on → nothing is written to disk any more
  applyTheme(); layout(); push();
  if (ch.some(k => ['name', 'accent'].includes(k))) tabs.forEach(v => { if (isHome(v.webContents.getURL())) load(v.webContents, homeURL()); });
}
function applyTheme() {
  nativeTheme.themeSource = ['light', 'dark'].includes(S.theme) ? S.theme : 'system';
  if (process.platform !== 'darwin') win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#121214' : '#f2f2f5');
}

const find = t => { cw().findInPage(t, { findNext: t === lastFind }); lastFind = t; };
const findNext = f => { if (lastFind) cw().findInPage(lastFind, { forward: f, findNext: true }); };
const go = d => show((cur + d + tabs.length) % tabs.length);
const zoom = d => cw().setZoomLevel(cw().getZoomLevel() + d);

function hotkey(e, i) {
  if (i.type !== 'keyDown') return;
  const mod = process.platform === 'darwin' ? i.meta : i.control, k = i.key.toLowerCase(), s = i.shift, wc = cw();
  let h = true;
  if (mod && !s && !i.alt) {
    if (k === 'l' || k === 'k') openBar(false);
    else if (k === 't') openBar(true);
    else if (k === 'w') closeTab();
    else if (k === 'r') wc.reload();
    else if (k === 'f') openBar(false, '/');
    else if (k === 'g') findNext(true);
    else if (k === ',') openSettings();
    else if (k === 'h') openPanel('history');
    else if (k === 'b') { const L = ['keyboard', 'left', 'right', 'top']; set({ layout: L[(L.indexOf(S.layout) + 1) % 4] }); }
    else if (k === '[') back(wc);
    else if (k === ']') fwd(wc);
    else if (k === '=' || k === '+') zoom(0.5);
    else if (k === '-') zoom(-0.5);
    else if (k === '0') wc.setZoomLevel(0);
    else if (k === '/') newTab(HELP);
    else if (k === 'tab') go(1);
    else if (k === 'q') app.quit();
    else if (/^[1-9]$/.test(k)) show(k === '9' ? tabs.length - 1 : Math.min(+k - 1, tabs.length - 1));
    else h = false;
  } else if (mod && s) {
    if (k === 't') { const c = sess.popClosed(); if (c) newTab(c.u); }
    else if (k === 'tab') go(-1);
    else if (k === 'c') clipboard.writeText(wc.getURL());
    else if (k === 'r') wc.reloadIgnoringCache();
    else if (k === 'i') toggleDev(wc);
    else if (k === 'delete') clearNow();
    else if (k === 'g') findNext(false);
    else if (k === '+') zoom(0.5);
    else h = false;
  } else if (i.alt && !mod) {
    if (k === 'arrowleft') back(wc); else if (k === 'arrowright') fwd(wc); else h = false;
  } else if (k === 'f5') wc.reload();
  else if (k === 'f11') win.setFullScreen(!win.isFullScreen());
  else if (k === 'f12') toggleDev(wc);
  else if (k === 'f3') findNext(!s);
  else if (k === 'escape') {
    if (panel) closePanel(); else if (barOpen) closeBar();
    else { wc.stopFindInPage('clearSelection'); lastFind = ''; wc.stop(); }
  } else h = false;
  if (h) e.preventDefault();
}

async function clearNow() {
  await wipe();
  hist.clear('visits'); hist.clear('searches'); sess.clearClosed(); retypeahead();
  dialog.showMessageBox(win, { message: 'Cookies, cache, site data, history and recently closed tabs cleared.', buttons: ['OK'] });
}

// ───────────────────────── IPC ─────────────────────────
ipcMain.on('size', (_, h) => { if (barOpen) sizeBar(h); });
ipcMain.on('tab', (_, i) => { closeBar(); show(i); });
ipcMain.handle('suggest', (_, t) => (typeof t === 'string' ? native.suggest(t.slice(0, 80)) : null));
ipcMain.on('go', (_, text, forceNew) => {
  const nt = newTabMode || forceNew;
  closeBar();
  if (!nt && text.length > 1 && text.startsWith('/')) return find(text.slice(1));
  navigateText(text, nt);
});
ipcMain.handle('suggest-list', (e, t) => (bar && e.sender === bar.webContents && typeof t === 'string' ? hist.suggest(t.slice(0, 100)) : { pages: [], searches: [] }));

// History panel (only the panel's own webContents may call these)
const fromPanel = (e, name) => panels[name] && e.sender === panels[name].webContents;
const kindOf = k => (k === 'searches' ? 'searches' : 'visits');
const RANGE = { hour: 36e5, day: 864e5, week: 6048e5 };
ipcMain.handle('hist:list', (e, kind, o = {}) => (fromPanel(e, 'history') ? hist.list(kindOf(kind), { q: String(o.q || '').slice(0, 200), limit: Math.min(+o.limit || 100, 500), offset: Math.max(+o.offset || 0, 0) }) : null));
ipcMain.handle('hist:remove', (e, kind, ids) => { if (!fromPanel(e, 'history') || !Array.isArray(ids)) return false; hist.remove(kindOf(kind), ids.slice(0, 5000)); if (kindOf(kind) === 'visits') retypeahead(); return true; });
ipcMain.handle('hist:clear', (e, kind, range) => {
  if (!fromPanel(e, 'history')) return false;
  hist.clear(kindOf(kind), RANGE[range] ? Date.now() - RANGE[range] : 0);
  if (kindOf(kind) === 'visits') retypeahead();
  return true;
});
ipcMain.on('ui:open', (e, text, nt) => { if (!fromPanel(e, 'history') || typeof text !== 'string') return; closePanel(); navigateText(text, !!nt); });
ipcMain.on('ui:history', () => openPanel('history'));
ipcMain.on('ui:tab', (_, i) => { closeBar(); show(i); });
ipcMain.on('ui:new', () => openBar(true));
ipcMain.on('ui:settings', () => openSettings());
ipcMain.on('ui:closeSettings', () => closePanel());
ipcMain.on('ui:closePanel', () => closePanel());
ipcMain.on('ui:closeTab', (_, i) => { show(i); closeTab(); });
ipcMain.on('ui:inspect', () => toggleDev(cw()));
ipcMain.on('ui:set', (_, o) => set(o || {}));

function makeUI(f) {
  const v = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true } });
  v.setBackgroundColor('#00000000');
  v.webContents.on('before-input-event', (e, i) => hotkey(e, i));
  v.webContents.on('render-process-gone', (_, d) => { if (d.reason !== 'clean-exit') v.webContents.reload(); });
  return v.webContents.loadFile(path.join(__dirname, f)).then(() => v);
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'editMenu' }]) : null);
  const mac = process.platform === 'darwin';
  setupSession();
  const dir = app.getPath('userData');
  hist = new History(dir); sess = new SessionStore(dir);
  let saved = null;
  if (S.wipe) { applyPersist(); purgeFiles(); wipe(); }
  else { hist.load(); saved = sess.load(); native.importSites(hist.typeAheadData()); try { fs.rmSync(path.join(dir, 'sites.txt'), { force: true }); } catch {} }
  win = new BrowserWindow({ width: 1200, height: 800, title: 'Minimal', ...(mac ? { vibrancy: 'under-window', visualEffectState: 'active', backgroundColor: '#00000000' } : {}) });
  [bar, rail] = await Promise.all([makeUI('bar.html'), makeUI('rail.html')]);
  win.contentView.addChildView(rail);
  applyTheme();
  nativeTheme.on('updated', applyTheme);
  win.on('resize', layout);
  win.on('close', () => { if (!S.wipe) saveSessionNow(); });
  if (S.startup === 'restore' && saved) restoreTabs(saved.tabs, saved.cur);
  else if (S.startup === 'page' && S.startPage) newTab(S.startPage);
  else { newTab(); openBar(false); }
  setImmediate(() => console.log(`[minimal] engine: ${native.kind === 'rust' ? 'Rust native' : 'JS fallback'} · ${native.blocklistSize()} blocklist entries`));
});
app.on('window-all-closed', () => app.quit());
