# Minimalist-Browser

A small, keyboard-first, privacy-first browser on Electron (Chromium). No telemetry, no accounts, no ads, no feed.
Measured: with the app idle for 30 s (home page open) Chromium's net-log shows **0 requests and 0 DNS lookups**.

```
npm install
npm run build:native     # optional, needs Rust (https://rustup.rs): fast tracker matching. Without it a JS twin is used.
npm start
npm run dist             # installers: AppImage+deb (Linux), NSIS+portable (Windows), dmg (macOS)
npm test                 # 69 unit tests;  end-to-end: see test/electron/
```
Release notes and roadmap: [RELEASE_NOTES.md](RELEASE_NOTES.md).

**Portable mode:** create a file named `portable.flag` next to the app (or set `MINIMAL_DATA_DIR`) and all data lives in `./data`.

## WHAT IS DOES
**Browsing:** command bar with search, type-ahead (`you` + Tab opens youtube.com) and suggestions from tabs, bookmarks, history and past searches · default / custom search engine · separate **Pages** and **Searches** history · bookmarks with folders, search, HTML import/export · tabs: pin, duplicate (keeps back/forward), mute + ♪ indicator, drag or keyboard reorder, sleeping tabs · recently closed + session restore (Home / Restore / fixed page) · downloads manager (progress, pause, cancel, open, show in folder, history, location) · find with match count · zoom · fullscreen · print · save page (HTML/PDF) · right-click Inspect Element · DevTools (F12 / Ctrl+Shift+I) · error, offline and crash pages · private tabs.

**Privacy (all local):** tracker blocking (90k domains, third-party only) · third-party cookie blocking · tracking-parameter stripping · HTTPS-first with a fallback page · certificate errors are never bypassable · phishing-site warning (190k domains) and dangerous-download warnings/blocks · Global Privacy Control + DNT · cross-site Referer trimmed · WebRTC local-IP hiding · per-site permissions (camera, mic, location, notifications, clipboard) that always ask, with *block / block always / allow 1 hour / allow always*, kept per container · containers (Work / Shopping / Banking: separate cookies and logins) · private tabs (in-memory, nothing recorded, storage erased when the last one closes) · fingerprint reduction · per-site auto-clear on exit · your own block list · encrypted DNS (DoH) · proxy · **local privacy audit** (what each site requested vs what was blocked) · clear data by category · "clear everything on exit".

**Performance:** per-tab processes (Chromium) · lazy-loaded restored tabs · inactive tabs sleep after N minutes (not while playing, loading, being debugged or recently used) · task manager (Shift+Esc) · Rust hot paths.

## Shortcuts (Ctrl+/ shows them all)
The main key is **Ctrl** (⌘ on macOS). Prefer Super (Win key / ⌘)? Settings → Shortcuts → *Main key*; every label in the app follows your choice.
`Ctrl+L` command bar · `Ctrl+T` new tab · `Ctrl+W` close · `Ctrl+Shift+T` reopen · `Ctrl+H` history · `Ctrl+D` bookmark · `Ctrl+Shift+O` bookmarks · `Ctrl+J` downloads · `Ctrl+Shift+Y` privacy dashboard · `Ctrl+Shift+Delete` clear data · `Ctrl+Shift+N` private tab · `Ctrl+Shift+E` container tab · `Ctrl+Shift+P/M/D` pin / mute / duplicate · `Ctrl+Shift+PgUp/PgDn` move tab · `Shift+Esc` task manager · `Ctrl+P` print · `Ctrl+S` save · `Ctrl+,` settings · `Ctrl+B` layout · `F12` DevTools.

## Where data lives (plain text, not encrypted)
`history.jsonl`, `searches.jsonl`, `session.json`, `closed.json`, `downloads.jsonl`, `permissions.json` are removed or never written with **Clear everything on exit**. `bookmarks.jsonl` and `settings.json` are yours and are never wiped.

## Honest limits
- **Privacy is reduction, not anonymity.** Your IP, account logins, timing and server-side tracking are unaffected. Private tabs limit what is stored *on this computer*, not what the network or sites see. Containers separate cookies/storage between identities; they do not hide who you are on a site you log in to.
- **Fingerprinting:** core count, memory, language, screen size, canvas and WebGL strings are normalised in pages and cross-origin iframes. Fonts, audio, workers and server-side signals are not. Applies to *new* tabs.
- **Phishing list only (190k domains).** The 2.6M-domain malware feed is not bundled (≈50 MB, ≈60 MB RAM); `npm run update-safety -- --malware` adds it. Lists are static until you refresh them; there is no live lookup.
- **Not built:** split view, tab groups, reader mode, a Picture-in-Picture button, PWA install, per-container proxy, password manager/autofill (use your OS or an external manager), extensions, sync, an auto-updater (updates are manual by design; there is no update ping), DNS-over-TLS (Electron exposes only DoH), a certificate manager (the OS store is used), a bookmarks toolbar.
- Time-range clearing applies to history, searches and downloads; cookies, site data and cache are always cleared completely.
- Sleeping a tab discards its page state (scroll, unsent form text, back/forward); it reloads the URL when opened.
- Settings → Spellcheck downloads dictionaries from Google when switched on; it is off by default.
- Tested on **Linux x64** (Electron 45, headless X). Windows and macOS builds are configured but untested; installers are unsigned. DoH, geolocation, printing and real audio hardware were not exercised end to end.
