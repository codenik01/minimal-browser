# Minimalist-Browser 1.0.0  ·  by Privosafe

A small, keyboard-first, privacy-first browser. No telemetry, no accounts, no ads, no feed.
Built on Electron (Chromium). Idle network activity measured at **0 requests, 0 DNS lookups** (30 s, Chromium net-log).

## What's inside

**Home screen**
- A calm, floating design: soft lavender waves, a large light clock, a raised 3D search bar, and quick-link tiles (YouTube and GitHub to start; add your own with **+**, remove with **×**, up to 8)
- Brand pill with the Minimalist logo and a status dot (light blue = tracker protection on, amber = off); click it for About
- **Light / dark switch** and a **background picker** (bottom right): Waves, Sky, Sand, Mint, or your own picture (PNG, JPG, WebP or GIF up to 15 MB, copied into the app's data folder)
- "Browse privately. Always." opens the privacy dashboard
- The search bar is self-contained: type, press Enter to search or open an address, or use type-ahead (`you` → grey *tube*, **Tab** opens youtube.com). No second bar pops up on the home page; Ctrl+L focuses it and Ctrl+T opens a fresh home tab with it ready
- The command bar (Ctrl+L on any web page, Ctrl+K anywhere) is for when you're on another site; click outside it to dismiss

**Interface**
- A soft 3D, neo-skeuomorphic design: raised and inset controls, glass panels with stacked-card depth, floating hover lift, keycap-style shortcut hints, light and dark themes, one accent colour
- **Back, Forward and Reload / Stop buttons** in the bar (top, left or right layout); Back and Forward dim when there is nowhere to go, and Reload turns into Stop while a page loads
- Keyboard-only layout: Back/Forward with `Alt+←/→`, `Ctrl+[ / ]` (and `⌘+←/→` on macOS), plus mouse side buttons and trackpad swipes; a short message appears when there is nothing to go back or forward to
- **Shortcut key setting** (Settings → Shortcuts): Auto (⌘ on macOS, Ctrl elsewhere), Ctrl, or Super (⌘ / Win key). Every label in the app follows your choice
- **Settings in sections**: General, Appearance, Privacy & security, Downloads, Performance, Network, Shortcuts, Data & reset, About, with a search box and a full shortcut reference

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
- **Full screen you can always leave**: F11, Esc, the on-screen *Exit full screen* button (it appears when you enter and again when you touch the top edge), or the full-screen button in the bar. A page's own full screen (for example a video) fills the whole window and Esc exits it
- Esc is only used when it has something to do; otherwise it goes to the page, so dialogs, menus and players keep working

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
- On Windows the system reserves many Win-key shortcuts, so a few Super combinations may never reach the app; choose Ctrl if one does not respond. Mouse side buttons and swipes could not be tested here.
- **Tested on Linux x64 only.** Windows and macOS builds are configured but untested, and installers are unsigned. DoH, geolocation, printing and real audio hardware were not exercised end to end.

## Coming soon
Planned, in no particular order and with no dates. Nothing below exists in 1.0.0.
- Remappable shortcuts (today you choose the main key, not each shortcut)
- More colour themes and a density option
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
