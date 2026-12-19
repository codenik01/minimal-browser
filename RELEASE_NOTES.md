# Minimalist-Browser 1.0.0  ·  by Privosafe

A small, keyboard-first, privacy-first browser. No telemetry, no accounts, no ads, no feed.
Built on Electron (Chromium). Idle network activity measured at **0 requests, 0 DNS lookups** (30 s, Chromium net-log).

## What's inside

**Everyday browsing**
- Command bar (`Ctrl+L`): URL, search, tab switcher, and suggestions from open tabs, bookmarks, history and past searches
- Type-ahead: type `you`, press **Tab**, and youtube.com opens (94 built-in sites + the sites you visit)
- Default or custom search engine (`%s` template) · custom homepage for new tabs
- Tabs: pin, duplicate (keeps back/forward), mute with ♪ indicator, drag or keyboard reorder, right-click menu
- Session restore (Home / Restore tabs / fixed page) and recently closed tabs that survive restarts
- Bookmarks with folders, search, `Ctrl+D`, HTML import/export (Chrome, Firefox, Edge, Brave, Safari)
- **Two separate histories**: Pages and Searches, each with search, per-item delete, range clear and its own on/off switch
- Downloads manager: live progress, pause/resume/cancel, open, show in folder, history, download folder
- Find with match count · zoom · fullscreen · print · save page (HTML/PDF) · right-click **Inspect Element** · DevTools (`F12`)
- Clear error, offline and crash pages

**Privacy and security (all local, nothing is sent anywhere)**
- Tracker blocking (90,000 domains, third-party only) · third-party cookie blocking · tracking-parameter stripping
- HTTPS-first · certificate errors can never be bypassed
- Phishing-site warning page (190,000 domains) · warnings and blocks for dangerous downloads
- Global Privacy Control, Do Not Track, cross-site Referer trimming, WebRTC local-IP hiding
- Permissions that always ask (camera, mic, location, notifications, clipboard), remembered per container, with *allow for 1 hour*
- **Containers** (Work / Shopping / Banking) with separate cookies and logins · **private tabs** erased when the last one closes
- Fingerprint reduction (cores, language, screen, canvas, GPU strings), including cross-origin iframes
- **Privacy dashboard** (`Ctrl+Shift+Y`): protection level (Relaxed / Standard / Strict), what each site asked for versus what was blocked, permissions, auto-clear list, your own block list, clear data by category
- Encrypted DNS (DoH) · proxy · "clear everything on exit" · per-site clear on exit

**Performance**
- A separate process per tab, restored tabs load only when opened, inactive tabs go to sleep
- Task manager (`Shift+Esc`): memory and CPU per tab
- Rust engine for request matching (optional build; a JS twin is used otherwise)

**Other**: dark/light themes with accent colour, four layouts (keyboard-only / top / left / right), portable mode (`portable.flag`), full keyboard shortcut list (`Ctrl+/`).

## Known limits (please read)
- **Privacy is reduction, not anonymity.** Your IP address, account logins and server-side tracking are unaffected. Private tabs limit what is stored on *this computer*.
- Data files (history, downloads…) are plain text, not encrypted. Bookmarks and settings are never wiped by "clear on exit".
- Only the phishing list ships by default; the 2.6M-domain malware feed is optional (`npm run update-safety -- --malware`).
- Sleeping a tab discards its scroll position, unsent form text and back/forward history.
- Spellcheck is off by default because enabling it downloads dictionaries from Google.
- **Tested on Linux x64 only.** Windows and macOS builds are configured but untested, and installers are unsigned. DoH, geolocation, printing and real audio hardware were not exercised end to end.

## Coming soon
Planned, in no particular order and with no dates. Nothing below exists in 1.0.0.
- Verified and signed installers for Windows and macOS
- Bookmarks toolbar (optional) and drag-and-drop bookmark ordering
- Split view and tab groups
- Reader mode
- Picture-in-Picture button and PWA install
- Per-container proxy
- Optional encryption of local data (history, downloads, session)
- Built-in update check (opt-in only; there is no update ping today)
- Settings export/import
- Per-site settings (zoom, permissions, fingerprint level)
- Wider phishing/malware coverage with a smaller memory footprint

## Not planned
Extensions, built-in password manager/autofill (use your OS or an external manager), sync, telemetry of any kind.
