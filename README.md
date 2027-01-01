<p align="center"><img src="assets/logo.png" alt="Minimalist Browser logo" width="128"></p>

<h1 align="center">Minimalist Browser</h1>
<p align="center"><b>Less noise. More control.</b><br>A small, keyboard-first, privacy-focused browser by PrivoSafe.</p>

> [!IMPORTANT]
> **We are a small team of builders.** There may still be thousands of mistakes in this project. We accept that, and we will fix them as soon as we can. Please [report what you find](https://github.com/codenik01/minimal-browser/issues). This browser has not had an independent security audit.

## Screenshots

![Home screen](docs/screenshots/home.png)
![Split screen](docs/screenshots/split-screen.png)
![Privacy dashboard](docs/screenshots/privacy-dashboard.png)

## Download

Get the latest build from [Releases](https://github.com/codenik01/minimal-browser/releases). macOS is available, Windows is a prerelease and Android is coming soon.

## Build from source

No telemetry, no accounts, no ads, no feed.
The one background request is an update check against GitHub at start-up (turn it off in Settings → General).

```
npm install
npm run build:native     # optional, needs Rust (https://rustup.rs): fast tracker matching. Without it a JS twin is used.
npm start
npm run dist             # installers: AppImage+deb (Linux), NSIS+portable (Windows), dmg (macOS)
npm test                 # unit tests;  end-to-end: see test/electron/
```
Release notes and roadmap: [RELEASE_NOTES.md](RELEASE_NOTES.md).

**Portable mode:** create a file named `portable.flag` next to the app (or set `MINIMAL_DATA_DIR`) and all data lives in `./data`.

## What it does
**Split screen:** up to 4 tabs tiled with animated transitions (`Ctrl+\`), focus / swap / resize from the keyboard.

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
- **Not built:** tab groups, reader mode, a Picture-in-Picture button, PWA install, per-container proxy, password manager/autofill (use your OS or an external manager), extensions, sync, DNS-over-TLS (Electron exposes only DoH), a certificate manager (the OS store is used), a bookmarks toolbar.
- Time-range clearing applies to history, searches and downloads; cookies, site data and cache are always cleared completely.
- Sleeping a tab discards its page state (scroll, unsent form text, back/forward); it reloads the URL when opened.
- Settings → Spellcheck downloads dictionaries from Google when switched on; it is off by default.
- **Testing:** automated testing has mainly been on **Linux x64**. macOS and Windows have had less coverage, and installers are not code-signed yet. DoH, geolocation, printing and real audio hardware were not exercised end to end.
- **Passkeys** are not fully supported.

## Profiles

Use the button at the top right of the home screen. Personal, Work and Study are there from the start, and you can add your own.

- Each profile is its own browser process with its own data folder: logins, cookies, cache, site storage, history, bookmarks, permissions, settings and saved tabs.
- Personal keeps the data you already had. Other profiles live in `profiles/<id>` inside the data folder.
- Other profiles save downloads to a sub-folder of Downloads named after the profile.
- Starting the app normally opens Personal.
- Limits: profile data is not encrypted or password protected, so software or a person with access to your computer account can read every profile. Websites can still see the same IP address from all profiles.

## Releasing an update

1. Once only: `npm run release:keys`. Back up `~/.minimalist-release-key.pem`.
2. Raise `version` in package.json.
3. Build: `npm run dist -- --mac --arm64 --x64` and `npm run dist -- --win --x64`.
4. `npm run release:sign`
5. Publish a GitHub release tagged `v<version>` with `dist/update.json`, the files it lists, and your DMGs.

## License

MIT
