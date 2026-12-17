//! Rust hot paths for minimal-browser.
//!
//! * `classify`   – runs on every network request: is it third-party? is it a known tracker?
//! * `cleanUrl`   – strips tracking query parameters (utm_*, fbclid, gclid, ...)
//! * `suggest`    – type-ahead: "you" -> youtube (Tab opens it directly)
//! * `learn` / `exportSites` / `importSites` – local-only frequency memory for type-ahead

use napi_derive::napi;
use std::collections::HashSet;
use std::sync::{Mutex, OnceLock};
use url::Url;

// ───────────────────────── tracker matching ─────────────────────────

static BLOCK: OnceLock<HashSet<&'static str>> = OnceLock::new();

fn block() -> &'static HashSet<&'static str> {
    BLOCK.get_or_init(|| {
        include_str!("../data/blocklist.txt")
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && !l.starts_with('#'))
            .collect()
    })
}

/// True if `host` or any parent domain (down to, but excluding, the bare TLD) is listed.
fn host_blocked(host: &str) -> bool {
    let set = block();
    let mut h = host;
    loop {
        if set.contains(h) {
            return true;
        }
        match h.find('.') {
            Some(i) => {
                h = &h[i + 1..];
                if !h.contains('.') {
                    return false;
                }
            }
            None => return false,
        }
    }
}

/// Registrable domain (eTLD+1) using the Public Suffix List; falls back to the host itself.
fn site(host: &str) -> &str {
    psl::domain_str(host).unwrap_or(host)
}

fn host_of(u: &str) -> Option<String> {
    let url = Url::parse(u).ok()?;
    Some(url.host_str()?.to_ascii_lowercase())
}

/// Bit 1 = known tracker (third-party only), bit 2 = third-party request.
/// An unknown top-level page counts as first-party so nothing is blocked by mistake.
#[napi]
pub fn classify(url: String, top: String) -> u32 {
    let Some(h) = host_of(&url) else { return 0 };
    let Some(t) = host_of(&top) else { return 0 };
    if site(&h) == site(&t) {
        return 0;
    }
    2 | if host_blocked(&h) { 1 } else { 0 }
}

#[napi]
pub fn is_blocked(host: String) -> bool {
    host_blocked(&host.to_ascii_lowercase())
}

#[napi]
pub fn blocklist_size() -> u32 {
    block().len() as u32
}

// ───────────────────────── URL cleaning ─────────────────────────

fn is_tracking(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    k.starts_with("utm_")
        || matches!(
            k.as_str(),
            "fbclid" | "gclid" | "dclid" | "gbraid" | "wbraid" | "msclkid" | "mc_eid" | "mc_cid"
                | "igshid" | "yclid" | "twclid" | "ttclid" | "li_fat_id" | "_hsenc" | "_hsmi"
                | "vero_id" | "oly_enc_id" | "oly_anon_id" | "wickedid" | "_openstat" | "__s"
        )
}

/// Returns the cleaned URL, or `null` if nothing had to be removed.
/// Works on the raw query string so the encoding of kept parameters is untouched.
#[napi]
pub fn clean_url(url: String) -> Option<String> {
    let mut u = Url::parse(&url).ok()?;
    if !matches!(u.scheme(), "http" | "https") {
        return None;
    }
    let q = u.query()?.to_string();
    let parts: Vec<&str> = q.split('&').collect();
    let kept: Vec<&str> = parts
        .iter()
        .copied()
        .filter(|p| !is_tracking(p.split('=').next().unwrap_or("")))
        .collect();
    if kept.len() == parts.len() {
        return None;
    }
    if kept.is_empty() {
        u.set_query(None);
    } else {
        u.set_query(Some(&kept.join("&")));
    }
    Some(u.into())
}

// ───────────────────────── type-ahead ─────────────────────────

struct Entry {
    name: String, // "youtube" ("" when the entry should only match by host)
    host: String, // "youtube.com" (no leading www.)
    url: String,  // "https://www.youtube.com"
    hits: u32,    // times the user actually visited it
    order: usize, // built-in popularity order (lower = more popular)
}

static SITES: OnceLock<Mutex<Vec<Entry>>> = OnceLock::new();

fn strip_www(h: &str) -> &str {
    h.strip_prefix("www.").unwrap_or(h)
}

fn sites() -> &'static Mutex<Vec<Entry>> {
    SITES.get_or_init(|| {
        let mut v = Vec::new();
        for (i, line) in include_str!("../data/sites.txt").lines().enumerate() {
            let line = line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            let mut it = line.split_whitespace();
            let (Some(name), Some(url)) = (it.next(), it.next()) else { continue };
            let Some(host) = host_of(url) else { continue };
            v.push(Entry {
                name: name.to_string(),
                host: strip_www(&host).to_string(),
                url: url.to_string(),
                hits: 0,
                order: i,
            });
        }
        Mutex::new(v)
    })
}

#[napi(object)]
pub struct Suggestion {
    /// Full text to show in the bar ("youtube" or "youtube.com").
    pub text: String,
    /// Where Tab should go.
    pub url: String,
}

#[napi]
pub fn suggest(prefix: String) -> Option<Suggestion> {
    let p = prefix.trim().to_lowercase();
    if p.is_empty() || p.contains(char::is_whitespace) || p.contains('/') || p.contains(':') {
        return None;
    }
    let list = sites().lock().ok()?;
    let mut best: Option<(&Entry, &str)> = None;
    for e in list.iter() {
        let cand = if !e.name.is_empty() && e.name.starts_with(&p) {
            e.name.as_str()
        } else if e.host.starts_with(&p) {
            e.host.as_str()
        } else {
            continue;
        };
        let better = match &best {
            None => true,
            // most-visited first, then built-in popularity order, then shorter text
            Some((b, bc)) => (e.hits, std::cmp::Reverse(e.order), std::cmp::Reverse(cand.len()))
                > (b.hits, std::cmp::Reverse(b.order), std::cmp::Reverse(bc.len())),
        };
        if better {
            best = Some((e, cand));
        }
    }
    best.map(|(e, c)| Suggestion { text: c.to_string(), url: e.url.clone() })
}

fn learn_n(host_seen: &str, n: u32) {
    let host = host_seen.to_ascii_lowercase();
    let bare = strip_www(&host).to_string();
    let Some(reg) = psl::domain_str(&bare) else { return }; // skips IPs / localhost
    let Ok(mut list) = sites().lock() else { return };
    if let Some(e) = list.iter_mut().find(|e| e.host == bare) {
        e.hits = e.hits.saturating_add(n);
        return;
    }
    let name = if bare == reg { reg.split('.').next().unwrap_or("").to_string() } else { String::new() };
    list.push(Entry { name, host: bare, url: format!("https://{}", host), hits: n, order: usize::MAX });
}

#[napi]
pub fn learn(host: String) {
    learn_n(&host, 1);
}

/// "host<TAB>hits" per line, learned sites only.
#[napi]
pub fn export_sites() -> String {
    let Ok(list) = sites().lock() else { return String::new() };
    list.iter()
        .filter(|e| e.hits > 0)
        .map(|e| format!("{}\t{}\n", host_of(&e.url).unwrap_or_else(|| e.host.clone()), e.hits))
        .collect()
}

#[napi]
pub fn import_sites(data: String) {
    for line in data.lines() {
        let mut it = line.split('\t');
        if let (Some(h), Some(n)) = (it.next(), it.next()) {
            if let Ok(n) = n.trim().parse::<u32>() {
                learn_n(h.trim(), n.min(100_000));
            }
        }
    }
}

/// Forget everything learned from browsing (built-in sites stay).
#[napi]
pub fn forget() {
    if let Ok(mut list) = sites().lock() {
        list.retain(|e| e.order != usize::MAX);
        for e in list.iter_mut() {
            e.hits = 0;
        }
    }
}
