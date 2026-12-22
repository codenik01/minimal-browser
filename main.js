const { app, BrowserWindow, WebContentsView, ipcMain, clipboard, Menu, nativeTheme, session, dialog, shell } = require('electron');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const native = require('./native'); // Rust addon if built (npm run build:native), else pure-JS twin
const { History } = require('./src/history');
const { SessionStore } = require('./src/session');
const { Bookmarks } = require('./src/bookmarks');
const { Downloads } = require('./src/downloads');
const { Permissions } = require('./src/permissions');
const { Audit } = require('./src/audit');
const safety = require('./src/safety');
const crypto = require('crypto');

app.setName('Minimalist-Browser'); // also names the data folder
if (process.platform === 'win32') app.setAppUserModelId('com.privosafe.minimalist-browser');

// Portable mode: put a file named portable.flag next to the app (or set MINIMAL_DATA_DIR) and all data lives in ./data
{
  const base = app.isPackaged ? path.dirname(process.execPath) : __dirname;
  if (process.env.MINIMAL_DATA_DIR) app.setPath('userData', path.resolve(process.env.MINIMAL_DATA_DIR));
  else if (fs.existsSync(path.join(base, 'portable.flag'))) app.setPath('userData', path.join(base, 'data'));
  try { fs.mkdirSync(app.getPath('userData'), { recursive: true }); } catch {}
}

const D = {
  name: '', layout: 'keyboard', theme: 'system', accent: '#7c8cff', anim: true, engine: 'https://duckduckgo.com/?q=',
  // privacy
  blockTrackers: true, blockCookies: true, stripParams: true, httpsOnly: true, wipe: false,
  saveHistory: true, saveSearches: true, startup: 'home', startPage: '',
  fingerprint: true, customBlock: '', autoClear: '', modKey: 'auto', // modKey: 'auto' (⌘ on macOS, Ctrl elsewhere) | 'ctrl' | 'super'
  downloadDir: '', askDownload: false, homepage: '', zoom: 0, spellcheck: false, engineCustom: '',
  discardAfter: 30, doh: 'off', dohTemplate: '', proxy: '',
  wallpaper: 'waves', wallpaperFile: '', quickLinks: '[{"u":"https://www.youtube.com","t":"YouTube"},{"u":"https://github.com","t":"GitHub"}]',
};
const file = () => path.join(app.getPath('userData'), 'settings.json');
let S = { ...D };
try { S = { ...D, ...JSON.parse(fs.readFileSync(file(), 'utf8')) }; } catch {}

const HB = pathToFileURL(path.join(__dirname, 'home.html')).href;
// Shortcut modifier: shown and accepted the same way everywhere ("Ctrl", "⌘", "Win", "Super")
function modLabel() { const m = S.modKey, p = process.platform; return m === 'super' ? (p === 'darwin' ? '⌘' : p === 'win32' ? 'Win' : 'Super') : m === 'ctrl' ? (p === 'darwin' ? '⌃' : 'Ctrl') : (p === 'darwin' ? '⌘' : 'Ctrl'); }
const fmtK = t => String(t).replace(/Ctrl/g, modLabel()).replace(/\bAlt(?=[+ )]|$)/g, process.platform === 'darwin' ? 'Option' : 'Alt');
const acc = k => (S.modKey === 'super' ? 'Super' : S.modKey === 'ctrl' ? 'Ctrl' : 'CommandOrControl') + '+' + k;
const modOn = i => (S.modKey === 'super' ? i.meta : S.modKey === 'ctrl' ? i.control : (process.platform === 'darwin' ? i.meta : i.control));
const wpURL = () => { // custom wallpaper: only a file this app copied into its own data folder
  if (S.wallpaper !== 'custom' || !/^wallpaper\.(png|jpe?g|webp|gif)$/.test(S.wallpaperFile)) return '';
  const f = path.join(app.getPath('userData'), S.wallpaperFile);
  try { return pathToFileURL(f).href + '?v=' + Math.round(fs.statSync(f).mtimeMs); } catch { return ''; }
};
let SITES_CACHE = null;
function typeAheadList() { // [[name, url], …] best first: sites you visit most, then the built-in list. The home page does the matching.
  try {
    if (!SITES_CACHE) SITES_CACHE = fs.readFileSync(path.join(__dirname, 'native', 'data', 'sites.txt'), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+/)).filter(a => a.length >= 2).map(([n, u]) => [n, u]);
    const learned = hist.typeAheadData().split('\n').filter(Boolean).map(l => l.split('\t')).sort((a, b) => b[1] - a[1]).slice(0, 30)
      .map(([h]) => { const bare = h.replace(/^www\./, ''), parts = bare.split('.'); return [parts.length <= 2 ? parts[0] : '', 'https://' + h]; });
    const seen = new Set(), out = [];
    for (const [n, u] of learned.concat(SITES_CACHE)) { const k = hostOf(u).replace(/^www\./, ''); if (!seen.has(k)) { seen.add(k); out.push([n, u]); } }
    return out;
  } catch { return []; }
}
const homeURL = () => HB + '?' + new URLSearchParams({ name: S.name, accent: S.accent, mod: modLabel(), wp: S.wallpaper, wpu: wpURL(), ql: S.quickLinks, prot: S.blockTrackers ? '1' : '0', sg: JSON.stringify(typeAheadList()) });
const isHome = u => u.startsWith(HB);
const hostOf = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const rows = [
  ['Ctrl+L', 'Address / search: the command bar on a web page, the big search bar on the home page'], ['Ctrl+K', 'Command bar anywhere: URL, search, tab switcher'], ['Tab (in bar)', 'Accept the grey suggestion and open that site directly'],
  ['→ (in bar)', 'Complete the suggestion text without opening'], ['Ctrl+T', 'New tab (opens the home page with its search bar ready; Alt+Enter in the command bar also opens a tab)'],
  ['Ctrl+W / Ctrl+Shift+T', 'Close / reopen tab (the list survives restarts)'], ['Ctrl+H', 'History: pages and searches, search, delete, clear'], ['Ctrl+D', 'Bookmark this page (again: edit or remove it)'], ['Ctrl+Shift+O', 'Bookmarks: folders, search, import / export'], ['Ctrl+Tab / Ctrl+Shift+Tab', 'Next / previous tab (also Ctrl+PageDown / PageUp)'], ['Ctrl+Shift+PageUp / PageDown', 'Move the tab left / right'],
  ['Ctrl+Shift+P', 'Pin / unpin tab (pinned tabs stay first and ignore Ctrl+W)'], ['Ctrl+Shift+M', 'Mute / unmute tab  (◆ pinned · ♪ playing · ⊘ muted)'], ['Ctrl+Shift+D', 'Duplicate tab (keeps its back/forward history)'],
  ['Ctrl+1…8, Ctrl+9', 'Jump to tab / last tab'], ['Alt+← / Alt+→  or  Ctrl+[ / ]', 'Back / forward (also the Back / Forward buttons in the bar, the mouse side buttons, and Ctrl+← / → on macOS)'], ['Settings → Shortcuts', 'Choose Ctrl, Super (Win / ⌘) or Auto as the main key'],
  ['Ctrl+R / F5', 'Reload (Ctrl+Shift+R: hard)'], ['Ctrl+F', 'Find (/text) · F3 / Shift+F3'],
  ['Ctrl + / − / 0', 'Zoom'], ['Ctrl+,', 'Settings'], ['Ctrl+B', 'Cycle layout: keyboard / left / right / top'],
  ['Ctrl+Shift+C', 'Copy URL'], ['F11', 'Fullscreen'],
  ['F12 / Ctrl+Shift+I', 'Toggle DevTools'], ['Right-click → Inspect Element', 'Inspect the element under the cursor'],
  ['Ctrl+Shift+Delete', 'Clear browsing data: choose what and how far back'], ['Ctrl+J', 'Downloads: progress, pause, open, show in folder'], ['Ctrl+P / Ctrl+S', 'Print / save page (HTML or PDF)'],
  ['Ctrl+Shift+N', 'New private tab: nothing saved, storage erased when the last one closes'], ['Ctrl+Shift+E', 'New tab in a container (Work / Shopping / Banking: separate logins)'],
  ['Ctrl+Shift+Y', 'Privacy dashboard: level, what sites asked for vs what was blocked, permissions'], ['Shift+Esc', 'Task manager: memory / CPU per tab, put tabs to sleep'], ['Esc', 'Close panel / stop / clear find'], ['Ctrl+Q', 'Quit'],
];
function helpURL() {
  const css = ':root{color-scheme:light dark;--base:#e5e9f2;--fg:#1c2033;--mut:#646b84;--d:rgba(128,139,171,.5);--l:rgba(255,255,255,.95)}@media(prefers-color-scheme:dark){:root{--base:#1e2232;--fg:#e9ebf7;--mut:#98a0bd;--d:rgba(2,3,10,.78);--l:rgba(255,255,255,.06)}}' +
    'body{margin:0;padding:7vh 20px;background:var(--base);color:var(--fg);font:14px/1.5 system-ui,sans-serif}main{max-width:700px;margin:0 auto;padding:22px 30px;border-radius:26px;box-shadow:9px 9px 22px var(--d),-9px -9px 22px var(--l)}' +
    'h1{font-size:20px;margin:0 0 10px}td{padding:7px 0;border-bottom:1px solid rgba(120,130,160,.18);vertical-align:top}td:first-child{width:46%;padding-right:22px;color:var(--mut);font:600 12.5px ui-monospace,Menlo,Consolas,monospace}';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(`<title>Shortcuts</title><style>${css}</style><main><h1>Shortcuts</h1><table>${rows.map(r => `<tr><td>${esc(fmtK(r[0]))}</td><td>${esc(fmtK(r[1]))}</td></tr>`).join('')}</table></main>`);
}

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
const FP_SEED = crypto.randomInt(1, 2 ** 31 - 1); // per run; the page script mixes in the site name
const audit = new Audit(), sessions = new Map(), allowMal = new Set();
let findStatus = '';
// Containers = separate cookie jars / logins. Private = in-memory session that is erased when the last private tab closes.
const CONTAINERS = [
  { id: 'personal', name: 'Personal', part: PART, color: '' },
  { id: 'work', name: 'Work', part: 'persist:ct-work', color: '#3b82f6' },
  { id: 'shopping', name: 'Shopping', part: 'persist:ct-shopping', color: '#f59e0b' },
  { id: 'banking', name: 'Banking', part: 'persist:ct-banking', color: '#10b981' },
];
const PRIVATE = { id: 'private', name: 'Private', part: 'private', color: '#9ca3af', private: true };
const contName = part => (CONTAINERS.concat(PRIVATE).find(c => c.part === part) || { name: part }).name;
const confirm = async (message, detail, buttons) => (await dialog.showMessageBox(win, { type: 'warning', buttons, defaultId: 0, cancelId: 0, noLink: true, message, detail })).response;
let win, bar, rail, hist, sess, bm, downloads, perms, tabs = [], cur = -1, barOpen = false, newTabMode = false, lastFind = '', barH = 60, blocked = 0;
const panels = {}; let panel = ''; // lazily created overlay views ('settings', 'history'); `panel` = the open one
const noUpgrade = new Set(), upgraded = new Set();
const cw = () => tabs[cur].webContents;
const RAIL = 64, TOP = 52;
const nh = wc => wc.navigationHistory || wc; // newer Electron moved back/forward here
const back = wc => nh(wc).goBack(), fwd = wc => nh(wc).goForward();
const goBack = () => { const wc = cw(); if (!nh(wc).canGoBack()) return flash('Nothing to go back to'); back(wc); };
const goFwd = () => { const wc = cw(); if (!nh(wc).canGoForward()) return flash('Nothing to go forward to'); fwd(wc); };
const navState = () => { const v = tabs[cur]; if (!v || v.webContents.isDestroyed()) return {}; const wc = v.webContents; return { back: !v._pending && nh(wc).canGoBack(), fwd: !v._pending && nh(wc).canGoForward(), loading: wc.isLoading() }; };

const customOK = () => /^https:\/\/[^\s%]+[^\s]*%s[^\s]*$/.test(S.engineCustom);
const engineURL = q => (customOK() ? S.engineCustom.replace('%s', encodeURIComponent(q)) : S.engine + encodeURIComponent(q));
const newPageURL = () => (/^https?:\/\/\S+$/i.test(S.homepage) ? S.homepage : homeURL());
function resolve(s) { // → { url, query? }  (query is set only when the text became a web search)
  s = s.trim();
  if (!s) return { url: newPageURL() };
  if (/^(https?|file|about|data):/i.test(s)) return { url: s };
  if (!/\s/.test(s) && (/^localhost(:\d+)?(\/|$)/i.test(s) || /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(s))) return { url: 'https://' + s };
  return { url: engineURL(s), query: s };
}
const toURL = s => resolve(s).url;
function navigateText(text, nt) {
  const { url, query } = resolve(text);
  if (query && S.saveSearches && !tabs[cur]._ct.private) hist.addSearch(query);
  nt ? newTab(url) : load(cw(), url);
}

// ───────────────────────── privacy layer ─────────────────────────
const isLocal = h => h === 'localhost' || !h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || /\.(local|localhost|internal|lan|home|test)$/.test(h);
const ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']); // always fine
const PROMPT = { media: 'to use your camera or microphone', geolocation: 'to know your location', notifications: 'to show notifications', 'clipboard-read': 'to read your clipboard', midi: 'to use your MIDI devices', midiSysex: 'to use your MIDI devices' };
// everything else (sensors, USB, storage-access, window-management …) is denied
let pt = 0;
const pushSoon = () => { if (pt) return; pt = setTimeout(() => { pt = 0; if (panel === 'settings' && panels.settings) panels.settings.webContents.send('state', state()); }, 1000); };
const isPrivatePart = p => !p.startsWith('persist:');
const originOf = u => { try { return new URL(u).origin; } catch { return ''; } };
const topHost = wc => { try { return hostOf(wc && !wc.isDestroyed() ? wc.getURL() : ''); } catch { return ''; } };
const pendingAsk = new Map();
let customSet = new Set();
const parseCustom = () => { customSet = new Set(String(S.customBlock || '').split(/\s+/).map(x => x.trim().toLowerCase()).filter(x => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x))); };
const customHit = h => { for (;;) { if (customSet.has(h)) return true; const i = h.indexOf('.'); if (i < 0) return false; h = h.slice(i + 1); if (!h.includes('.')) return false; } };
const autoClearList = () => String(S.autoClear || '').split(/\s+/).map(x => x.trim().toLowerCase()).filter(x => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x));

function ensureSession(part) {
  let s = sessions.get(part);
  if (!s) { s = session.fromPartition(part); sessions.set(part, s); setupSession(s, part); applyProxyTo(s); }
  return s;
}
// Spellcheck is opt-in: an empty language list stops Chromium fetching dictionaries from Google. Applied to every session, including the UI's own.
function applySpell(s) {
  const on = !!S.spellcheck;
  s.setSpellCheckerEnabled(on);
  if (on) { const l = app.getLocale(), av = s.availableSpellCheckerLanguages; s.setSpellCheckerLanguages(av.includes(l) ? [l] : ['en-US']); } else s.setSpellCheckerLanguages([]);
}
function applyProxyTo(s) { s.setProxy(S.proxy ? { proxyRules: S.proxy } : { mode: 'system' }).catch(() => {}); }
function applyDns() { // DoH only; DoT is not exposed by Electron
  try { app.configureHostResolver({ enableBuiltInResolver: S.doh !== 'off', secureDnsMode: S.doh, secureDnsServers: S.doh === 'off' ? [] : [S.dohTemplate || 'https://cloudflare-dns.com/dns-query'] }); } catch {}
}

function setupSession(ses, part) {
  applySpell(ses);
  ses.setDevicePermissionHandler(() => false); // USB / HID / serial
  ses.on('will-download', (e, item) => downloads.handle(item, isPrivatePart(part)));
  ses.setPermissionCheckHandler((wc, perm, origin) => ALLOW.has(perm) || (perm in PROMPT && perms.get(part, originOf(origin) || origin, perm) === 'allow'));
  ses.setPermissionRequestHandler((wc, perm, cb, det) => {
    const origin = originOf(det.requestingUrl), host = hostOf(det.requestingUrl), top = topHost(wc) || host;
    if (ALLOW.has(perm)) return cb(true);
    if (!(perm in PROMPT) || !origin) { audit.rec(top, 'perm'); return cb(false); }
    const known = perms.get(part, origin, perm);
    if (known) { if (known === 'deny') audit.rec(top, 'perm'); return cb(known === 'allow'); }
    const key = part + origin + perm;
    if (!pendingAsk.has(key)) { // one dialog per site+permission, however many requests arrive
      const what = perm === 'media' && det.mediaTypes && det.mediaTypes.length ? 'to use your ' + det.mediaTypes.map(t => (t === 'video' ? 'camera' : 'microphone')).join(' and ') : PROMPT[perm], priv = isPrivatePart(part);
      pendingAsk.set(key, dialog.showMessageBox(win, { type: 'question', buttons: ['Block', 'Block always', 'Allow for 1 hour', 'Allow always'], defaultId: 0, cancelId: 0, noLink: true,
        message: `${host} wants ${what}`, detail: priv ? 'Private tab: nothing is remembered after the last private tab closes.' : fmtK('You can review this later in the Privacy dashboard (Ctrl+Shift+Y).') })
        .then(r => {
          const i = r.response;
          if (i === 0) perms.blockNow(part, origin, perm); else if (i === 1) perms.always(part, origin, perm, 'deny', !priv);
          else if (i === 2) perms.allowFor(part, origin, perm, 36e5); else perms.always(part, origin, perm, 'allow', !priv);
          if (i < 2) audit.rec(top, 'perm');
          return i >= 2;
        }).finally(() => pendingAsk.delete(key)));
    }
    pendingAsk.get(key).then(cb);
  });

  const urls = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'];
  ses.webRequest.onBeforeRequest({ urls }, (d, cb) => {
    const main = d.resourceType === 'mainFrame', url = d.url, h = hostOf(url);
    if (main) {
      if (S.stripParams && d.method === 'GET') { const c = native.cleanUrl(url); if (c) { audit.rec(h, 'param'); return cb({ redirectURL: c }); } }
      if (S.httpsOnly && url.startsWith('http://') && !isLocal(h) && !noUpgrade.has(h)) { upgraded.add(h); audit.rec(h, 'upgrade'); return cb({ redirectURL: 'https://' + url.slice(7) }); }
      if (!allowMal.has(h) && safety.isMalicious(h)) { audit.rec(h, 'malware'); return cb({ cancel: true }); } // shown as a warning page (did-fail-load -20)
      return cb({});
    }
    if (S.httpsOnly && url.startsWith('http://') && !isLocal(h) && !noUpgrade.has(h)) return cb({ redirectURL: 'https://' + url.slice(7) });
    if (d.webContents) {
      const top = d.webContents.getURL(), c = native.classify(url, top), th = hostOf(top);
      if (customSet.size && customHit(h)) { blocked++; audit.rec(th, 'custom', h); pushSoon(); return cb({ cancel: true }); }
      if (c & 2) {
        if (S.blockTrackers && c & 1) { blocked++; audit.rec(th, 'tracker', h); pushSoon(); return cb({ cancel: true }); }
        audit.rec(th, 'req3', h);
      }
    }
    cb({});
  });
  ses.webRequest.onBeforeSendHeaders({ urls }, (d, cb) => {
    const h = d.requestHeaders;
    h['Sec-GPC'] = '1'; h.DNT = '1';
    if (h.Referer) { try { const r = new URL(h.Referer); if (r.origin !== new URL(d.url).origin) h.Referer = r.origin + '/'; } catch {} } // cross-site: origin only
    if (S.blockCookies && h.Cookie && d.resourceType !== 'mainFrame' && d.webContents) {
      const top = d.webContents.getURL();
      if (native.classify(d.url, top) & 2) { delete h.Cookie; audit.rec(hostOf(top), 'cookie'); }
    }
    cb({ requestHeaders: h });
  });
  ses.webRequest.onHeadersReceived({ urls }, (d, cb) => {
    if (S.blockCookies && d.resourceType !== 'mainFrame' && d.responseHeaders && d.webContents) {
      const top = d.webContents.getURL();
      if (native.classify(d.url, top) & 2) {
        const rh = d.responseHeaders; let ch = false;
        for (const k of Object.keys(rh)) if (k.toLowerCase() === 'set-cookie') { delete rh[k]; ch = true; }
        if (ch) { audit.rec(hostOf(top), 'cookie'); return cb({ responseHeaders: rh }); }
      }
    }
    cb({});
  });
}

async function wipe() {
  for (const s of sessions.values()) { try { await s.clearStorageData(); await s.clearCache(); await s.clearHostResolverCache(); await s.clearAuthCache(); } catch {} }
}
async function clearSites(hosts) { // per-site cleanup at exit, in every container
  for (const s of sessions.values()) for (const h of hosts) {
    for (const o of ['https://' + h, 'http://' + h]) { try { await s.clearStorageData({ origin: o }); } catch {} }
    try { for (const c of await s.cookies.get({})) { const d = (c.domain || '').replace(/^\./, ''); if (d === h || d.endsWith('.' + h)) await s.cookies.remove((c.secure ? 'https://' : 'http://') + d + (c.path || '/'), c.name); } } catch {}
  }
}
function clearPrivate() { const s = sessions.get(PRIVATE.part); if (s) { s.clearStorageData().catch(() => {}); s.clearCache().catch(() => {}); } perms.dropPart(PRIVATE.part); }
// Certificate errors are never bypassed (Chromium’s default, stated explicitly so nobody adds a bypass by accident)
app.on('certificate-error', (e, wc, url, err, cert, cb) => { e.preventDefault(); cb(false); });
let quitting = false;
const purgeFiles = () => { hist.purge(); sess.purge(); downloads.purge(); perms.purge(); try { fs.rmSync(path.join(app.getPath('userData'), 'sites.txt'), { force: true }); } catch {} };
const applyPersist = () => { hist.setPersist(!S.wipe); sess.setPersist(!S.wipe); downloads.setPersist(!S.wipe); perms.persist = !S.wipe; };
const retypeahead = () => { native.forget(); native.importSites(hist.typeAheadData()); }; // type-ahead memory = what's in history
function saveSessionNow() { if (!S.wipe && win && !win.isDestroyed()) sess.save(snapshot()); sess.saveNow(); }
app.on('before-quit', e => {
  bm.flush(); // bookmarks are user-created data: always kept, even with "clear everything on exit"
  if (quitting) return;
  const sites = autoClearList();
  if (!S.wipe) { saveSessionNow(); hist.flush(); sess.flush(); downloads.flush(); }
  if (S.wipe || sites.length) {
    e.preventDefault(); quitting = true;
    (S.wipe ? wipe().then(() => { native.forget(); purgeFiles(); }) : clearSites(sites)).catch(() => {}).then(() => app.quit());
  }
});

// ───────────────────────── layout / state ─────────────────────────
function layout() {
  const [w, h] = win.getContentSize(), L = S.layout;
  const x = L === 'left' ? RAIL : 0, y = L === 'top' ? TOP : 0, pw = w - (L === 'left' || L === 'right' ? RAIL : 0), ph = h - y;
  const hf = tabs[cur] && tabs[cur]._htmlFs; // a page (e.g. a video) is full screen: it gets the whole window
  tabs.forEach(v => v.setBounds(hf && v === tabs[cur] ? { x: 0, y: 0, width: w, height: h } : { x, y, width: pw, height: ph }));
  rail.setVisible(L !== 'keyboard' && !hf);
  rail.setBounds(L === 'top' ? { x: 0, y: 0, width: w, height: TOP } : L === 'left' ? { x: 0, y: 0, width: RAIL, height: h } : { x: w - RAIL, y: 0, width: RAIL, height: h });
  if (panel && panels[panel]) panels[panel].setBounds({ x, y, width: pw, height: ph });
  if (fsOn) positionFs();
  if (barOpen) sizeBar(barH);
}
function sizeBar(h) {
  barH = h;
  const [w, ch] = win.getContentSize(), bw = Math.min(744, w); // 680px card + room for its shadow
  bar.setBounds({ x: Math.round((w - bw) / 2), y: 0, width: bw, height: Math.min(h, ch) });
}

// A restored tab stays unloaded (no network, no renderer work) until it is first shown; its saved URL/title stand in meanwhile.
const urlOf = v => v.webContents.getURL() || v._last || '';
const titleOf = v => v.webContents.getTitle() || v._title || '';
const tabInfo = (v, i) => ({ i, title: titleOf(v), url: urlOf(v), icon: v._icon || '', pinned: !!v._pinned, muted: v.webContents.isAudioMuted(), audible: v.webContents.isCurrentlyAudible(), tag: v._ct.id === 'personal' ? '' : v._ct.name, color: v._ct.color, zz: !!v._pending });
const snapshot = () => { // private tabs are never saved
  const list = tabs.filter(v => !v.webContents.isDestroyed() && !v._ct.private);
  const tabsOut = list.map(v => { const u = v._last || ''; const o = isHome(u) || !u ? { u: '', t: '' } : { u, t: titleOf(v) }; if (v._pinned) o.p = 1; if (v._ct.id !== 'personal') o.c = v._ct.id; return o; });
  return { tabs: tabsOut, cur: Math.max(list.indexOf(tabs[cur]), 0) };
};
const sessionSoon = () => { if (win && !win.isDestroyed() && tabs.length) sess.save(snapshot()); };
const state = shot => ({ s: S, cur, shot, nav: navState(), fs: !!(win && !win.isDestroyed() && win.isFullScreen()), ver: require('./package.json').version, blocked, eng: native.kind, bl: native.blocklistSize(), tabs: tabs.map(tabInfo) });
let flashMsg = '', flashT = 0;
const flash = m => { flashMsg = fmtK(m); clearTimeout(flashT); flashT = setTimeout(() => { flashMsg = ''; push(); }, 3000); push(); };
function push() {
  if (!tabs[cur]) return;
  const st = state();
  rail.webContents.send('state', st); for (const p of Object.values(panels)) p.webContents.send('state', st);
  const b = tabs[cur]._blocked, n = [b.popup && `${b.popup} popup${b.popup > 1 ? 's' : ''} blocked`, b.link && `${b.link} link${b.link > 1 ? 's' : ''} blocked`].filter(Boolean).join(', ');
  const v0 = tabs[cur], u0 = v0._last || '', sec = u0.startsWith('https:') ? 'HTTPS' : u0.startsWith('http:') ? 'NOT SECURE' : '';
  win.setTitle(`${cur + 1}/${tabs.length} · ${titleOf(v0) || 'Minimalist-Browser'}${v0._ct.id !== 'personal' ? ` · [${v0._ct.name}]` : ''}${sec ? ' · ' + sec : ''}${n ? ' · ' + n : ''}${findStatus ? ' · ' + findStatus : ''}${flashMsg ? ' · ' + flashMsg : ''}`);
}

function show(i) {
  cur = i;
  tabs.forEach((v, j) => v.setVisible(j === i));
  const v = tabs[i]; v._shownAt = Date.now();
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
    { label: win.isFullScreen() ? 'Exit full screen' : 'Full screen', accelerator: 'F11', registerAccelerator: false, click: () => toggleFs() },
    { type: 'separator' },
    { label: 'Inspect Element', accelerator: acc('Shift+I'), registerAccelerator: false, click: () => inspect(wc, p.x, p.y) },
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
  if (code === -20 && safety.isMalicious(host) && !allowMal.has(host)) {
    return infoPage({ title: 'Dangerous site', h: 'Deceptive site ahead', host, code: 'Listed as a phishing / malware host',
      p: '{host} is on a list of sites that impersonate other sites or distribute malware. It may try to steal passwords or install harmful software.',
      actions: [{ label: 'Go back', back: true }, { label: 'Proceed anyway (unsafe)', href: 'https://minimal.invalid/unsafe?u=' + encodeURIComponent(u) }] });
  }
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

function makeTab(opts = {}) {
  const ct = opts.ct || CONTAINERS[0]; ensureSession(ct.part);
  const v = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, partition: ct.part, spellcheck: !!S.spellcheck, webSecurity: true, allowRunningInsecureContent: false, safeDialogs: true, navigateOnDragDrop: false,
    preload: path.join(__dirname, 'page-preload.js'), nodeIntegrationInSubFrames: true, additionalArguments: ['--mb-fp=' + (S.fingerprint ? 1 : 0), '--mb-seed=' + FP_SEED] } });
  v._ct = ct; v._shownAt = Date.now();
  v._blocked = { popup: 0, link: 0 };
  const wc = v.webContents;
  wc.setWebRTCIPHandlingPolicy('default_public_interface_only'); // no local-IP leak, calls still work
  wc.on('before-input-event', (e, i) => { if (i.type === 'keyDown') v._gesture = Date.now(); hotkey(e, i); });
  wc.on('before-mouse-event', (_, m) => { if (m.type === 'mouseDown') v._gesture = Date.now(); else if (m.type === 'mouseMove' && m.y <= 3 && win.isFullScreen() && !fsOn) showFs(); }); // touch the top edge: the exit button comes back
  wc.on('enter-html-full-screen', () => { v._htmlFs = true; v._fsWas = userFs; if (!win.isFullScreen()) win.setFullScreen(true); layout(); showFs(); });
  wc.on('leave-html-full-screen', () => { v._htmlFs = false; if (!v._fsWas && win.isFullScreen()) win.setFullScreen(false); layout(); });
  wc.on('context-menu', (_, p) => contextMenu(wc, p));
  wc.setWindowOpenHandler(({ url }) => {
    if (!hasGesture(v)) { note(v, 'popup'); return { action: 'deny' }; } // popup without a click/keypress
    if (/^https?:/i.test(url)) newTab(url, { ct: v._ct }); else externalLink(v, url);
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
      else if (x.pathname === '/unsafe') { const t = x.searchParams.get('u') || ''; if (/^https?:\/\//i.test(t)) { allowMal.add(hostOf(t)); load(wc, t); } }
      else if (x.pathname === '/panel') { const n = x.searchParams.get('name'); if (n === 'privacy') openPanel('privacy'); else if (n === 'settings') openPanel('settings', { section: x.searchParams.get('section') || undefined }); }
      else if (x.pathname === '/theme') { const to = x.searchParams.get('to'); if (to === 'light' || to === 'dark') set({ theme: to }); }
      else if (x.pathname === '/wp') { const v = x.searchParams.get('set'); if (v) set({ wallpaper: v }); else if (x.searchParams.get('pick')) pickWallpaper(); }
      else if (x.pathname === '/ql') quickLinkCmd(x.searchParams);
      else if (x.pathname === '/retry') { const t = x.searchParams.get('u') || ''; load(wc, /^https?:\/\//i.test(t) || isHome(t) ? t : homeURL()); }
      else { const q = x.searchParams.get('q') || ''; const r = resolve(q); if (r.query && S.saveSearches && !v._ct.private) hist.addSearch(r.query); load(wc, r.url); }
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
  wc.on('audio-state-changed', () => push());
  wc.on('did-start-loading', () => { if (v === tabs[cur]) push(); });
  wc.on('did-stop-loading', () => { if (v === tabs[cur]) push(); });
  wc.on('found-in-page', (_, r) => { if (r.finalUpdate) { findStatus = r.matches ? `find ${r.activeMatchOrdinal}/${r.matches}` : 'find: no matches'; push(); } });
  wc.on('page-title-updated', (_, t) => { v._title = t; if (v._hid) hist.setTitle(v._hid, t); push(); sessionSoon(); });
  wc.on('page-favicon-updated', (_, f) => { v._icon = f[0] || ''; push(); });
  wc.on('did-navigate', (_, u) => { v._icon = ''; v._blocked = { popup: 0, link: 0 }; remember(v, u); recordVisit(v, u, ''); if (!v._zoomed) wc.setZoomLevel(S.zoom); push(); sessionSoon(); });
  wc.on('did-navigate-in-page', (_, u, isMain) => { if (isMain) { remember(v, u); recordVisit(v, u, wc.getTitle()); push(); sessionSoon(); } });
  win.contentView.addChildView(v);
  return v;
}
function newTab(url = newPageURL(), opts = {}) {
  const ct = opts.ct || (tabs[cur] && tabs[cur]._ct) || CONTAINERS[0]; // new tabs stay in the container / private mode they were opened from
  const v = makeTab({ ct });
  const at = insertAt();
  tabs.splice(at, 0, v);
  show(at);
  load(v.webContents, url);
}
function restoreTabs(list, at) {
  const act = list[at]; list = [...list.filter(t => t.p), ...list.filter(t => !t.p)]; at = Math.max(list.indexOf(act), 0);
  for (const t of list) { const v = makeTab({ ct: CONTAINERS.find(c => c.id === t.c) || CONTAINERS[0] }); v._last = v._pending = t.u || homeURL(); v._title = t.t; v._pinned = !!t.p; tabs.push(v); }
  show(at);
}
// Browsing history: pages only (search-result pages are skipped, see src/history.js). Also feeds type-ahead.
function recordVisit(v, u, title) {
  v._hid = 0;
  if (v._noHist) { const same = v._noHist === u; v._noHist = null; if (same) { v._hurl = u; return; } }
  if (!/^https?:/i.test(u)) return;
  if (S.saveHistory && !v._ct.private) {
    if (v._hurl !== u) v._hid = hist.visit(u, title);
    native.learn(hostOf(u));
  }
  v._hurl = u;
}

// ── tab management: pinned tabs are always the first N tabs
const pinnedCount = () => tabs.filter(v => v._pinned).length;
const insertAt = () => Math.max(cur + 1, pinnedCount()); // a new tab never lands inside the pinned group

function removeTab(v) {
  if (v._last && !isHome(v._last) && !v._ct.private) sess.pushClosed(v._last, titleOf(v), v._ct.id);
  win.contentView.removeChildView(v);
  v.webContents.close();
  tabs.splice(tabs.indexOf(v), 1);
  if (v._ct.private && !tabs.some(t => t._ct.private)) clearPrivate(); // last private tab closed: erase everything it stored
}
function closeTab(force) {
  closeBar(); closePanel();
  const v = tabs[cur], i = cur;
  if (v._pinned && !force) return flash('Pinned tab: unpin it (Ctrl+Shift+P) to close it');
  removeTab(v);
  if (!tabs.length) { cur = -1; newTab(); return; }
  show(Math.min(i, tabs.length - 1)); // (show also saves the session)
}
function closeOthers(keep) { // pinned tabs stay
  for (const v of [...tabs]) if (v !== keep && !v._pinned) removeTab(v);
  show(tabs.indexOf(keep));
}
function moveTab(from, to) {
  const v = tabs[from]; if (!v || !Number.isInteger(to)) return;
  const np = pinnedCount();
  to = v._pinned ? Math.min(Math.max(to, 0), np - 1) : Math.min(Math.max(to, np), tabs.length - 1); // can't cross the pinned boundary
  if (to === from) return;
  const active = tabs[cur];
  tabs.splice(from, 1); tabs.splice(to, 0, v);
  cur = tabs.indexOf(active);
  push(); sessionSoon();
}
function setPinned(v, pin) {
  if (!!v._pinned === pin) return;
  v._pinned = pin;
  const np = pinnedCount();
  moveTab(tabs.indexOf(v), pin ? np - 1 : np); // end of the pinned group / start of the others
  push(); sessionSoon();
  flash(pin ? 'Tab pinned' : 'Tab unpinned');
}
function toggleMute(v) {
  const m = !v.webContents.isAudioMuted(); v.webContents.setAudioMuted(m);
  push(); flash(m ? 'Tab muted' : 'Tab unmuted');
}
function duplicateTab(v) {
  const i = tabs.indexOf(v), src = v.webContents, copy = makeTab({ ct: v._ct });
  const at = Math.max(i + 1, pinnedCount()); // the copy is never pinned
  tabs.splice(at, 0, copy);
  show(at);
  let done = false;
  if (!v._pending) { // carry over back/forward history (web pages only)
    try {
      const h = src.navigationHistory, all = h.getAllEntries(), idx = h.getActiveIndex();
      const keep = all.map((e, k) => ({ e, k })).filter(x => /^https?:/i.test(x.e.url)), pos = keep.findIndex(x => x.k === idx);
      if (pos >= 0) { copy._noHist = keep[pos].e.url; copy.webContents.navigationHistory.restore({ index: pos, entries: keep.map(x => ({ url: x.e.url, title: x.e.title, pageState: x.e.pageState })) }).catch(() => {}); done = true; }
    } catch {}
  }
  if (!done) load(copy.webContents, v._last || homeURL());
}
function tabMenu(i) {
  const v = tabs[i]; if (!v) return;
  Menu.buildFromTemplate([
    { label: v._pinned ? 'Unpin tab' : 'Pin tab', accelerator: acc('Shift+P'), registerAccelerator: false, click: () => setPinned(v, !v._pinned) },
    { label: 'Duplicate tab', accelerator: acc('Shift+D'), registerAccelerator: false, click: () => duplicateTab(v) },
    { label: v.webContents.isAudioMuted() ? 'Unmute tab' : 'Mute tab', accelerator: acc('Shift+M'), registerAccelerator: false, click: () => toggleMute(v) },
    { label: 'Reload', click: () => { if (v._pending) show(tabs.indexOf(v)); else v.webContents.reload(); } },
    { type: 'separator' },
    { label: 'Close tab', click: () => { show(tabs.indexOf(v)); closeTab(true); } },
    { label: 'Close other tabs', enabled: tabs.some(t => t !== v && !t._pinned), click: () => closeOthers(v) },
  ]).popup({ window: win });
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

async function openPanel(name, arg) {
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
  panels[name].webContents.send('state', { ...state(shot), arg });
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
  if (!['auto', 'ctrl', 'super'].includes(S.modKey)) S.modKey = 'auto';
  if (!['waves', 'sky', 'sand', 'mint', 'custom'].includes(S.wallpaper)) S.wallpaper = 'waves';
  if (!/^wallpaper\.(png|jpe?g|webp|gif)$/.test(S.wallpaperFile)) S.wallpaperFile = '';
  if (S.wallpaper === 'custom' && !S.wallpaperFile) S.wallpaper = 'waves';
  try { const q = JSON.parse(S.quickLinks); if (!Array.isArray(q)) throw 0; S.quickLinks = JSON.stringify(q.filter(l => l && /^https?:\/\/\S+$/i.test(l.u) && typeof l.t === 'string').slice(0, 8).map(l => ({ u: l.u, t: l.t.slice(0, 30) }))); } catch { S.quickLinks = D.quickLinks; }
  if (S.startPage && !/^https?:\/\/\S+$/i.test(S.startPage)) S.startPage = '';
  for (const k of ['downloadDir', 'homepage', 'engineCustom', 'dohTemplate', 'proxy']) S[k] = String(S[k]).trim().slice(0, 500);
  for (const k of ['customBlock', 'autoClear']) S[k] = String(S[k]).slice(0, 20000);
  if (S.homepage && !/^https?:\/\/\S+$/i.test(S.homepage)) S.homepage = '';
  if (S.engineCustom && !customOK()) S.engineCustom = '';
  if (S.dohTemplate && !/^https:\/\/\S+$/i.test(S.dohTemplate)) S.dohTemplate = '';
  if (S.proxy && !/^((https?|socks4|socks5):\/\/)?[\w.-]+:\d{1,5}$/i.test(S.proxy)) S.proxy = '';
  if (!['off', 'automatic', 'secure'].includes(S.doh)) S.doh = 'off';
  S.discardAfter = Math.min(Math.max(+S.discardAfter || 0, 0), 1440); S.zoom = Math.min(Math.max(+S.zoom || 0, -3), 5);
  try { if (S.downloadDir && !(path.isAbsolute(S.downloadDir) && fs.statSync(S.downloadDir).isDirectory())) S.downloadDir = ''; } catch { S.downloadDir = ''; }
  try { fs.writeFileSync(file(), JSON.stringify(S)); } catch {}
  if (ch.includes('proxy')) for (const x of sessions.values()) applyProxyTo(x);
  if (ch.includes('doh') || ch.includes('dohTemplate')) applyDns();
  if (ch.includes('spellcheck')) for (const x of sessions.values()) applySpell(x);
  if (ch.includes('customBlock')) parseCustom();
  if (ch.includes('engineCustom')) hist.extraHost = customOK() ? hostOf(S.engineCustom.replace('%s', 'x')) : '';
  if (ch.includes('discardAfter')) scheduleDiscard();
  if (ch.includes('zoom')) tabs.forEach(v => { if (!v._zoomed && !v._pending) v.webContents.setZoomLevel(S.zoom); });
  if (ch.includes('wipe')) { applyPersist(); if (S.wipe) purgeFiles(); else sessionSoon(); } // wipe on → nothing is written to disk any more
  applyTheme(); layout(); push();
  if (ch.some(k => ['name', 'accent', 'modKey', 'wallpaper', 'wallpaperFile', 'quickLinks', 'blockTrackers'].includes(k))) tabs.forEach(v => { if (isHome(v.webContents.getURL())) load(v.webContents, homeURL()); });
}
function applyTheme() {
  nativeTheme.themeSource = ['light', 'dark'].includes(S.theme) ? S.theme : 'system';
  if (process.platform !== 'darwin') win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#1e2232' : '#e5e9f2');
}

function bookmarkPage() {
  const v = tabs[cur], u = v._last || '';
  if (!/^https?:\/\//i.test(u)) return flash('Only web pages can be bookmarked');
  const ex = bm.findUrl(u);
  if (ex) return openPanel('bookmarks', { edit: ex.id }); // already bookmarked → edit / remove it
  bm.add({ u, t: titleOf(v) || hostOf(u), p: 0 });
  flash('Bookmarked · Ctrl+Shift+O to organise');
}
const find = t => { cw().findInPage(t, { findNext: t === lastFind }); lastFind = t; };
const findNext = f => { if (lastFind) cw().findInPage(lastFind, { forward: f, findNext: true }); };
const go = d => show((cur + d + tabs.length) % tabs.length);
const zoom = d => { tabs[cur]._zoomed = true; cw().setZoomLevel(cw().getZoomLevel() + d); };

function hotkey(e, i) {
  if (i.type !== 'keyDown') return;
  const mod = modOn(i), k = i.key.toLowerCase(), s = i.shift, wc = cw();
  let h = true;
  if (mod && !s && !i.alt) {
    if (k === 'l') { if (isHome(wc.getURL())) focusHome(); else openBar(false); } // on the home page the big search bar is the place to type
    else if (k === 'k') openBar(false); // the command bar / tab switcher, anywhere
    else if (k === 't') newTab();
    else if (k === 'w') closeTab();
    else if (k === 'r') wc.reload();
    else if (k === 'f') openBar(false, '/');
    else if (k === 'g') findNext(true);
    else if (k === ',') openSettings();
    else if (k === 'h') openPanel('history');
    else if (k === 'j') openPanel('downloads');
    else if (k === 'p') printPage();
    else if (k === 's') savePage();
    else if (k === 'd') bookmarkPage();
    else if (k === 'b') { const L = ['keyboard', 'left', 'right', 'top']; set({ layout: L[(L.indexOf(S.layout) + 1) % 4] }); }
    else if (k === '[') goBack();
    else if (k === ']') goFwd();
    else if (process.platform === 'darwin' && k === 'arrowleft') goBack();
    else if (process.platform === 'darwin' && k === 'arrowright') goFwd();
    else if (k === '=' || k === '+') zoom(0.5);
    else if (k === '-') zoom(-0.5);
    else if (k === '0') { tabs[cur]._zoomed = false; wc.setZoomLevel(S.zoom); }
    else if (k === '/') newTab(helpURL());
    else if (k === 'tab' || k === 'pagedown') go(1);
    else if (k === 'pageup') go(-1);
    else if (k === 'q') app.quit();
    else if (/^[1-9]$/.test(k)) show(k === '9' ? tabs.length - 1 : Math.min(+k - 1, tabs.length - 1));
    else h = false;
  } else if (mod && s) {
    if (k === 't') { const c = sess.popClosed(); if (c) newTab(c.u, { ct: CONTAINERS.find(x => x.id === c.c) || CONTAINERS[0] }); }
    else if (k === 'tab') go(-1);
    else if (k === 'c') clipboard.writeText(wc.getURL());
    else if (k === 'r') wc.reloadIgnoringCache();
    else if (k === 'i') toggleDev(wc);
    else if (k === 'o') openPanel('bookmarks');
    else if (k === 'p') setPinned(tabs[cur], !tabs[cur]._pinned);
    else if (k === 'm') toggleMute(tabs[cur]);
    else if (k === 'd') duplicateTab(tabs[cur]);
    else if (k === 'pageup') moveTab(cur, cur - 1);
    else if (k === 'pagedown') moveTab(cur, cur + 1);
    else if (k === 'delete') openPanel('privacy', { clear: true });
    else if (k === 'n') newPrivateTab();
    else if (k === 'e') containerMenu();
    else if (k === 'y') openPanel('privacy');
    else if (k === 'g') findNext(false);
    else if (k === '+') zoom(0.5);
    else h = false;
  } else if (i.alt && !mod) {
    if (k === 'arrowleft') goBack(); else if (k === 'arrowright') goFwd(); else h = false;
  } else if (k === 'f5') wc.reload();
  else if (k === 'f11') toggleFs();
  else if (k === 'f12') toggleDev(wc);
  else if (k === 'f3') findNext(!s);
  else if (k === 'escape' && s && !panel) openPanel('tasks');
  else if (k === 'escape') {
    if (panel) closePanel(); else if (barOpen) closeBar();
    else if (tabs[cur]._htmlFs) exitHtmlFs(tabs[cur]);
    else if (win.isFullScreen()) win.setFullScreen(false);
    else if (lastFind) { wc.stopFindInPage('clearSelection'); lastFind = ''; findStatus = ''; push(); }
    else if (wc.isLoading()) wc.stop();
    else h = false; // nothing to do here: let the page have Esc (dialogs, menus, video players …)
  } else h = false;
  if (h) e.preventDefault();
}

function quickLinkCmd(p) { // home page shortcuts: add / remove
  let list = []; try { list = JSON.parse(S.quickLinks); } catch {}
  if (p.has('add')) {
    let u = (p.get('add') || '').trim(); if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    try {
      const x = new URL(u); if (!x.hostname.includes('.') && x.hostname !== 'localhost') throw new Error('host');
      if (list.length >= 8) flash('You can keep up to 8 shortcuts');
      else if (!list.some(l => l.u === x.href)) { const lab = x.hostname.replace(/^www\./, '').split('.')[0]; list.push({ u: x.href, t: lab.charAt(0).toUpperCase() + lab.slice(1) }); }
    } catch { flash('That does not look like a web address'); }
  } else if (p.has('del')) { const i = Number(p.get('del')); if (Number.isInteger(i) && list[i]) list.splice(i, 1); }
  set({ quickLinks: JSON.stringify(list) });
}
async function pickWallpaper() {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }] });
  if (r.canceled || !r.filePaths[0]) return;
  const src = r.filePaths[0], ext = path.extname(src).toLowerCase(), dir = app.getPath('userData');
  try {
    if (!/^\.(png|jpe?g|webp|gif)$/.test(ext) || fs.statSync(src).size > 15 * 1024 * 1024) return flash('Choose a PNG, JPG, WebP or GIF under 15 MB');
    const name = 'wallpaper' + ext;
    for (const f of fs.readdirSync(dir)) if (/^wallpaper\./.test(f) && f !== name) fs.rmSync(path.join(dir, f), { force: true });
    fs.copyFileSync(src, path.join(dir, name)); set({ wallpaperFile: name, wallpaper: 'custom' });
  } catch { flash('Could not use that image'); }
}

// ── full screen: Esc / F11 / on-screen button always get you out (window full screen and a page's own, e.g. video)
let fsView = null, fsOn = false, fsT = 0, userFs = false;
const positionFs = () => { const [w] = win.getContentSize(); fsView.setBounds({ x: w - 278, y: 6, width: 266, height: 98 }); };
async function showFs() {
  if (!win.isFullScreen()) return;
  if (!fsView) fsView = await makeUI('fsexit.html');
  if (!win.isFullScreen()) return;
  positionFs(); if (!fsOn) { win.contentView.addChildView(fsView); fsOn = true; }
  fsView.webContents.send('state', state()); clearTimeout(fsT); fsT = setTimeout(hideFs, 3800);
}
function hideFs() { clearTimeout(fsT); if (fsOn && fsView) { win.contentView.removeChildView(fsView); fsOn = false; } }
const exitHtmlFs = v => v.webContents.executeJavaScript('document.fullscreenElement && document.exitFullscreen()', true).catch(() => {});
function toggleFs() { const v = tabs[cur]; if (v && v._htmlFs) return exitHtmlFs(v); userFs = !win.isFullScreen(); win.setFullScreen(!win.isFullScreen()); }
function exitFullscreen() { const v = tabs[cur]; if (v && v._htmlFs) exitHtmlFs(v); else win.setFullScreen(false); }

const focusHome = () => { const wc = cw(); wc.focus(); wc.executeJavaScript("(()=>{const q=document.getElementById('q'); if (q) { q.focus(); q.select(); }})()").catch(() => {}); };
function newPrivateTab() { newTab(homeURL(), { ct: PRIVATE }); }
function containerMenu() {
  Menu.buildFromTemplate([
    ...CONTAINERS.map(c => ({ label: `New ${c.name} tab`, click: () => newTab(homeURL(), { ct: c }) })),
    { type: 'separator' },
    { label: 'New private tab', accelerator: acc('Shift+N'), registerAccelerator: false, click: newPrivateTab },
  ]).popup({ window: win });
}

// Sleeping tabs: an inactive tab's renderer is shut down and the tab becomes a lazy placeholder (same mechanism as session restore).
function discardTab(v) {
  const i = tabs.indexOf(v), wc = v && v.webContents;
  if (!v || i < 0 || i === cur || v._pending || wc.isDestroyed()) return false;
  if (wc.isCurrentlyAudible() || wc.isLoading() || wc.isDevToolsOpened() || Date.now() - (v._gesture || 0) < 120000) return false; // playing, loading, being debugged, or used in the last 2 min
  const u = v._last; if (!u || !(/^https?:/i.test(u) || isHome(u))) return false;
  const nv = makeTab({ ct: v._ct });
  nv._last = nv._pending = u; nv._title = titleOf(v); nv._pinned = v._pinned; nv._shownAt = v._shownAt;
  nv.setVisible(false); nv.setBounds(v.getBounds());
  tabs[i] = nv; win.contentView.removeChildView(v); wc.close(); push();
  return true;
}
let dT = 0;
function scheduleDiscard() {
  clearTimeout(dT); if (!S.discardAfter) return;
  const lim = S.discardAfter * 60000;
  dT = setTimeout(() => { const now = Date.now(); for (const v of [...tabs]) if (v !== tabs[cur] && now - (v._shownAt || 0) > lim) discardTab(v); scheduleDiscard(); }, Math.min(Math.max(lim / 4, 1000), 30000));
  if (dT.unref) dT.unref();
}

function printPage() { const wc = cw(); if (!/^(https?|file):/.test(wc.getURL())) return flash('Nothing to print here'); wc.print({}, () => {}); }
const dlDir = () => { try { if (S.downloadDir && path.isAbsolute(S.downloadDir) && fs.statSync(S.downloadDir).isDirectory()) return S.downloadDir; } catch {} return app.getPath('downloads'); };
async function savePage() {
  const wc = cw(); if (!/^https?:/.test(wc.getURL())) return flash('Nothing to save here');
  const name = (titleOf(tabs[cur]) || hostOf(wc.getURL()) || 'page').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 80);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(dlDir(), name + '.html'), filters: [{ name: 'Web page, complete', extensions: ['html'] }, { name: 'PDF document', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return;
  try {
    if (r.filePath.toLowerCase().endsWith('.pdf')) fs.writeFileSync(r.filePath, await wc.printToPDF({})); else await wc.savePage(r.filePath, 'HTMLComplete');
    flash('Page saved');
  } catch (err) { flash('Could not save the page: ' + (err.code || err.message)); }
}

const PRESETS = {
  relaxed: { blockTrackers: true, blockCookies: false, stripParams: true, httpsOnly: true, fingerprint: false, wipe: false },
  standard: { blockTrackers: true, blockCookies: true, stripParams: true, httpsOnly: true, fingerprint: true, wipe: false },
  strict: { blockTrackers: true, blockCookies: true, stripParams: true, httpsOnly: true, fingerprint: true, wipe: true, doh: 'automatic' },
};
async function clearData(cats, range) { // cookies / site data / cache are always cleared completely (no time filter exists for them)
  const since = RANGE[range] ? Date.now() - RANGE[range] : 0;
  for (const s of sessions.values()) { try { if (cats.includes('cookies')) { await s.clearStorageData(); await s.clearAuthCache(); } if (cats.includes('cache')) { await s.clearCache(); await s.clearHostResolverCache(); } } catch {} }
  if (cats.includes('history')) { hist.clear('visits', since); retypeahead(); }
  if (cats.includes('searches')) hist.clear('searches', since);
  if (cats.includes('downloads')) downloads.clear(since);
  if (cats.includes('closed')) sess.clearClosed();
  if (cats.includes('permissions')) perms.reset();
  if (cats.includes('audit')) audit.reset();
  return true;
}

// ───────────────────────── IPC ─────────────────────────
ipcMain.on('size', (_, h) => { if (barOpen) sizeBar(h); });
ipcMain.on('tab', (_, i) => { if (!Number.isInteger(i) || !tabs[i]) return; closeBar(); show(i); });
ipcMain.handle('suggest', (_, t) => (typeof t === 'string' ? native.suggest(t.slice(0, 80)) : null));
ipcMain.on('go', (_, text, forceNew) => {
  const nt = newTabMode || forceNew;
  closeBar();
  if (!nt && text.length > 1 && text.startsWith('/')) return find(text.slice(1));
  navigateText(text, nt);
});
ipcMain.handle('suggest-list', (e, t) => (bar && e.sender === bar.webContents && typeof t === 'string' ? { ...hist.suggest(t.slice(0, 100)), bookmarks: bm.suggest(t.slice(0, 100), 4) } : { pages: [], searches: [], bookmarks: [] }));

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

// Bookmarks panel (only the panel's own webContents may call these)
const id32 = n => (Number.isInteger(n) ? n : 0);
ipcMain.handle('bm:list', (e, parent, q) => {
  if (!fromPanel(e, 'bookmarks')) return null;
  parent = bm.isFolder(id32(parent)) ? parent : 0;
  const search = typeof q === 'string' && q.trim();
  return { parent, path: bm.path(parent), total: bm.count, search: !!search, items: search ? bm.search(q.slice(0, 200)) : bm.children(parent).map(r => ({ ...r, count: r.k === 'f' ? bm.childCount(r.id) : undefined })) };
});
ipcMain.handle('bm:get', (e, id) => (fromPanel(e, 'bookmarks') ? bm.get(id32(id)) : null));
ipcMain.handle('bm:folders', (e, exclude) => (fromPanel(e, 'bookmarks') ? bm.folders(id32(exclude)) : []));
ipcMain.handle('bm:addFolder', (e, name, parent) => (fromPanel(e, 'bookmarks') ? bm.addFolder(String(name || ''), id32(parent)) : null));
ipcMain.handle('bm:update', (e, id, f = {}) => {
  if (!fromPanel(e, 'bookmarks')) return null;
  const allowed = {}; for (const k of ['t', 'u', 'p']) if (k in f) allowed[k] = k === 'p' ? id32(f[k]) : String(f[k]);
  return bm.update(id32(id), allowed);
});
ipcMain.handle('bm:remove', (e, id) => (fromPanel(e, 'bookmarks') ? bm.remove(id32(id)) : null));
ipcMain.handle('bm:undo', e => (fromPanel(e, 'bookmarks') ? bm.undo() : 0));
ipcMain.handle('bm:reorder', (e, id, dir) => (fromPanel(e, 'bookmarks') ? bm.reorder(id32(id), dir < 0 ? -1 : 1) : false));
ipcMain.handle('bm:export', async e => {
  if (!fromPanel(e, 'bookmarks')) return null;
  const r = await dialog.showSaveDialog(win, { defaultPath: 'bookmarks.html', filters: [{ name: 'Bookmarks (HTML)', extensions: ['html'] }] });
  if (r.canceled || !r.filePath) return null;
  try { fs.writeFileSync(r.filePath, bm.exportHTML()); return { ok: true, count: bm.count }; } catch (err) { return { ok: false, error: err.code || 'could not write the file' }; }
});
ipcMain.handle('bm:import', async (e, into) => {
  if (!fromPanel(e, 'bookmarks')) return null;
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Bookmarks (HTML)', extensions: ['html', 'htm'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  try {
    if (fs.statSync(r.filePaths[0]).size > 20 * 1024 * 1024) return { ok: false, error: 'file is larger than 20 MB' };
    return { ok: true, ...bm.importHTML(fs.readFileSync(r.filePaths[0], 'utf8'), bm.isFolder(id32(into)) ? into : 0) };
  } catch (err) { return { ok: false, error: err.code || 'could not read the file' }; }
});
ipcMain.on('ui:bopen', (e, url, nt) => { if (!fromPanel(e, 'bookmarks') || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return; closePanel(); navigateText(url, !!nt); });
ipcMain.on('ui:bookmarks', () => openPanel('bookmarks'));
ipcMain.on('ui:tab', (_, i) => { if (!Number.isInteger(i) || !tabs[i]) return; closeBar(); show(i); });
ipcMain.on('ui:new', () => newTab());
ipcMain.on('ui:closeBar', () => closeBar());
ipcMain.on('ui:settings', () => openSettings());
ipcMain.on('ui:closeSettings', () => closePanel());
ipcMain.on('ui:closePanel', () => closePanel());
ipcMain.on('ui:closeTab', (_, i) => { if (!tabs[i]) return; show(i); closeTab(); }); // middle-click: respects pinning
ipcMain.on('ui:move', (_, from, to) => moveTab(from, to));
ipcMain.on('ui:mute', (_, i) => { if (tabs[i]) toggleMute(tabs[i]); });
ipcMain.on('ui:tabmenu', (_, i) => tabMenu(i));
ipcMain.on('ui:privacy', () => openPanel('privacy'));
ipcMain.on('ui:back', () => goBack());
ipcMain.on('ui:fullscreen', () => toggleFs());
ipcMain.on('ui:exitfs', () => exitFullscreen());
ipcMain.on('ui:pickwallpaper', () => pickWallpaper());
ipcMain.on('ui:fwd', () => goFwd());
ipcMain.on('ui:reload', () => { const wc = cw(); if (wc.isLoading()) wc.stop(); else wc.reload(); });
ipcMain.on('ui:downloads', () => openPanel('downloads'));
ipcMain.on('ui:tasks', () => openPanel('tasks'));
ipcMain.on('ui:newmenu', () => containerMenu());
ipcMain.on('ui:pickdir', async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); if (!r.canceled && r.filePaths[0]) set({ downloadDir: r.filePaths[0] }); });
ipcMain.on('ui:reset', () => { set({ ...D }); flash('Settings reset to defaults'); });

// Downloads panel
const dlNotify = (() => { let t = 0; return () => { const p = downloads.progress(); if (win && !win.isDestroyed()) win.setProgressBar(p.frac); if (t) return; t = setTimeout(() => { t = 0; if (panels.downloads) panels.downloads.webContents.send('ev:dl'); }, 250); }; })();
ipcMain.handle('dl:list', e => (fromPanel(e, 'downloads') ? { items: downloads.list(tabs.some(t => t._ct.private)), dir: dlDir() } : null));
ipcMain.handle('dl:act', async (e, id, op) => {
  if (!fromPanel(e, 'downloads')) return false; id = id32(id);
  if (['pause', 'resume', 'cancel'].includes(op)) return downloads.act(id, op);
  const r = downloads.get(id); if (!r) return false;
  if (op === 'open') {
    if (r.state !== 'completed' || !r.path) return false;
    if (safety.dangerousFile(r.name) && (await confirm(`Open “${r.name}”?`, 'This file type can run code on your computer.', ['Cancel', 'Open'])) !== 1) return false;
    return !(await shell.openPath(r.path));
  }
  if (op === 'show') { if (r.path) shell.showItemInFolder(r.path); return true; }
  if (op === 'remove') return downloads.remove([id]) > 0;
  return false;
});
ipcMain.handle('dl:clear', (e, range) => (fromPanel(e, 'downloads') ? downloads.clear(RANGE[range] ? Date.now() - RANGE[range] : 0) : 0));

// Privacy dashboard
ipcMain.handle('pv:data', e => {
  if (!fromPanel(e, 'privacy')) return null;
  const top = hostOf((tabs[cur] && tabs[cur]._last) || '');
  return { current: audit.report(top), sites: audit.all(), perms: perms.list().map(p => ({ ...p, container: contName(p.part) })), s: S, blocked, bl: native.blocklistSize(), phish: safety.size(), eng: native.kind };
});
ipcMain.handle('pv:report', (e, site) => (fromPanel(e, 'privacy') ? audit.report(String(site).slice(0, 253)) : null));
ipcMain.handle('pv:revoke', (e, part, origin, perm) => { if (fromPanel(e, 'privacy')) perms.revoke(String(part), String(origin), String(perm)); return true; });
ipcMain.handle('pv:resetPerms', e => { if (fromPanel(e, 'privacy')) perms.reset(); return true; });
ipcMain.handle('pv:level', (e, level) => { if (fromPanel(e, 'privacy') && PRESETS[level]) set(PRESETS[level]); return true; });
ipcMain.handle('pv:clear', (e, cats, range) => (fromPanel(e, 'privacy') && Array.isArray(cats) ? clearData(cats.map(String), range) : false));

// Task manager
ipcMain.handle('tm:list', e => {
  if (!fromPanel(e, 'tasks')) return null;
  const metrics = app.getAppMetrics(), byPid = new Map(metrics.map(m => [m.pid, m])), used = new Set();
  const rows = tabs.map((v, i) => {
    const pid = v._pending ? 0 : v.webContents.getOSProcessId(), m = byPid.get(pid); if (pid) used.add(pid);
    return { i, title: titleOf(v), url: urlOf(v), tag: v._ct.id === 'personal' ? '' : v._ct.name, pinned: !!v._pinned, active: i === cur, sleeping: !!v._pending, mem: m ? Math.round(m.memory.workingSetSize / 1024) : 0, cpu: m ? +m.cpu.percentCPUUsage.toFixed(1) : 0 };
  });
  const rest = metrics.filter(m => !used.has(m.pid));
  return { rows, other: { n: rest.length, mem: Math.round(rest.reduce((a, m) => a + m.memory.workingSetSize, 0) / 1024), cpu: +rest.reduce((a, m) => a + m.cpu.percentCPUUsage, 0).toFixed(1) }, discardAfter: S.discardAfter };
});
ipcMain.handle('tm:sleep', (e, i) => (fromPanel(e, 'tasks') && tabs[id32(i)] ? discardTab(tabs[id32(i)]) : false));
ipcMain.on('ui:set', (_, o) => set(o || {}));

function makeUI(f) {
  const v = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, spellcheck: false } });
  v.setBackgroundColor('#00000000');
  v.webContents.on('before-input-event', (e, i) => hotkey(e, i));
  v.webContents.on('render-process-gone', (_, d) => { if (d.reason !== 'clean-exit') v.webContents.reload(); });
  return v.webContents.loadFile(path.join(__dirname, f)).then(() => v);
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'editMenu' }]) : null);
  const mac = process.platform === 'darwin';
  const dir = app.getPath('userData');
  hist = new History(dir); sess = new SessionStore(dir); bm = new Bookmarks(dir); bm.load(); perms = new Permissions(dir);
  downloads = new Downloads(dir, { dir: dlDir, ask: () => S.askDownload, confirm, flash: m => flash(m), notify: dlNotify });
  applySpell(session.defaultSession); // the browser's own panels use this session
  ensureSession(PART); applyDns(); parseCustom(); scheduleDiscard();
  if (customOK()) hist.extraHost = hostOf(S.engineCustom.replace('%s', 'x'));
  let saved = null;
  if (S.wipe) { applyPersist(); purgeFiles(); wipe(); }
  else { hist.load(); saved = sess.load(); perms.load(); downloads.load(); native.importSites(hist.typeAheadData()); try { fs.rmSync(path.join(dir, 'sites.txt'), { force: true }); } catch {} }
  win = new BrowserWindow({ width: 1200, height: 800, title: 'Minimalist-Browser', icon: path.join(__dirname, 'build', 'icon.png'), ...(mac ? { vibrancy: 'under-window', visualEffectState: 'active', backgroundColor: '#00000000' } : {}) });
  [bar, rail] = await Promise.all([makeUI('bar.html'), makeUI('rail.html')]);
  win.contentView.addChildView(rail);
  applyTheme();
  nativeTheme.on('updated', applyTheme);
  win.on('resize', layout);
  win.on('enter-full-screen', () => { showFs(); push(); });
  win.on('leave-full-screen', () => { hideFs(); userFs = false; const v = tabs[cur]; if (v && v._htmlFs) exitHtmlFs(v); push(); layout(); });
  win.on('app-command', (e, cmd) => { if (cmd === 'browser-backward') goBack(); else if (cmd === 'browser-forward') goFwd(); }); // Windows: mouse side buttons / media keys
  win.on('swipe', (e, dir) => { if (dir === 'left') goBack(); else if (dir === 'right') goFwd(); }); // macOS trackpad
  win.on('close', () => { if (!S.wipe) saveSessionNow(); });
  if (S.startup === 'restore' && saved) restoreTabs(saved.tabs, saved.cur);
  else if (S.startup === 'page' && S.startPage) newTab(S.startPage);
  else newTab();
  setImmediate(() => console.log(`[minimal] engine: ${native.kind === 'rust' ? 'Rust native' : 'JS fallback'} · ${native.blocklistSize()} blocklist entries`));
});
app.on('window-all-closed', () => app.quit());
