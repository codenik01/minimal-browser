# Minimal browser

```
npm install
npm run build:native   # optional but recommended: compiles the Rust engine (needs https://rustup.rs)
npm start
```
Without the Rust build everything still works through a pure-JS twin (`native/fallback.js`).
The console prints which engine is active; Settings shows it too.

## Privacy (Settings → Privacy, all on except "clear on exit")
- Blocks ~90k tracker/ad domains (third-party requests only, so sites keep working)
- Blocks third-party cookies (Cookie header stripped, Set-Cookie dropped)
- Strips tracking params (utm_*, fbclid, gclid, msclkid, …) from links
- HTTPS-only with a "continue over HTTP" warning page
- Sends Global Privacy Control + DNT, trims cross-site Referer to the origin
- Plain-Chrome user agent, WebRTC local-IP hiding, spellcheck (Google dictionary download) off
- Camera/mic ask first; location, notifications, USB/HID/serial always denied
- Pages can't open mailto:/intent:/file: links
- Optional: wipe cookies, cache, site data and learned sites on exit · Ctrl+Shift+Del wipes now
- Refresh the list: `npm run update-blocklist` then `npm run build:native`

## Errors, popups, external links
- Certificate/TLS errors are a hard stop with no bypass. "Continue over HTTP" only appears when an HTTPS-upgraded site refuses the connection.
- Offline, site-not-found, connection-failed, generic error and tab-crash pages (each with Try again / Reload).
- Popups need a real click or keypress in the last 5 s; blocked ones are counted in the window title.
- mailto:, tel:, magnet: and a few app links ask before opening, only after a real click. file:, javascript: and the rest are blocked.

## History, session, startup
- **Two separate histories** (Ctrl+H): *Pages* you opened and *Searches* you typed in the bar. Each has its own search, per-item delete, range clear (hour / 24 h / 7 days / all) and its own on/off switch (Settings → Privacy).
- Search-result pages (DuckDuckGo, Google, Brave, Bing…) are **not** stored as page visits, so clearing one history never leaves the other's data behind.
- The command bar suggests open tabs, then pages from history, then earlier searches.
- **Session**: open tabs are saved continuously. Settings → On startup: Home (default) / Restore tabs / a fixed page. Restored tabs stay unloaded (no network, no renderer) until you first switch to them. Ctrl+Shift+T reopens closed tabs, and that list survives restarts.
- Data lives in the app-data folder as plain text: `history.jsonl`, `searches.jsonl`, `session.json`, `closed.json` (not encrypted; deleting an entry rewrites the file so it is really gone). "Clear everything on exit" stops all of it being written and deletes the files.
- `npm test` runs the storage tests.

## Type-ahead
Type `you` in the command bar (Ctrl+L / Ctrl+T) or just start typing on the home page → grey `tube`
appears. **Tab** opens youtube.com directly, **→** only completes the text, **Enter** searches what you typed.
94 built-in sites (native/data/sites.txt) plus sites you visit, remembered locally in `sites.txt` in the app data folder.

## Inspect
Right-click → Inspect Element · F12 / Ctrl+Shift+I toggles DevTools · `</>` button in the side/top rail.

## Rust
`native/src/lib.rs`: request classification (eTLD+1 via the Public Suffix List + blocklist), URL cleaning, type-ahead.
