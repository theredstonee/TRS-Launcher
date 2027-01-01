
use std::collections::hash_map::DefaultHasher;
use std::collections::{BTreeMap, BTreeSet};
use std::hash::{Hash, Hasher};
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};

use chrono::{DateTime, Datelike, Local, NaiveDate};
use flate2::read::MultiGzDecoder;
use serde::{Deserialize, Serialize};

pub const FORMAT: u32 = 1;
const MAX_COMPRESSED: u64 = 64 << 20;
const MAX_TEXT: u64 = 512 << 20;
const MAX_LINE: u64 = 8192;
const MAX_HOST_LEN: usize = 253;
const MAX_SESSION_SECS: u64 = 12 * 3600;
const DAY_SECS: u32 = 86_400;
const WRAP_GAP_SECS: u32 = 3600;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerTally {
    pub host: String,
    pub seconds: u64,
    pub joins: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogDigest {
    pub day: String,
    pub first: Option<u32>,
    pub last: Option<u32>,
    pub own_messages: u32,
    pub servers: Vec<ServerTally>,
    pub friends: Vec<String>,
}

#[derive(Debug, Clone, Default)]
pub struct Context {
    pub own: String,
    pub friends: Vec<String>,
}

impl Context {
    pub fn new(own: &str, friends: impl IntoIterator<Item = impl AsRef<str>>) -> Self {
        let mut friends: Vec<String> = friends.into_iter().map(|f| f.as_ref().to_ascii_lowercase()).collect();
        friends.sort();
        friends.dedup();
        Self { own: own.to_ascii_lowercase(), friends }
    }

    fn fingerprint(&self) -> String {
        let mut hasher = DefaultHasher::new();
        FORMAT.hash(&mut hasher);
        self.own.hash(&mut hasher);
        self.friends.hash(&mut hasher);
        format!("{:016x}", hasher.finish())
    }

    fn is_friend(&self, name: &str) -> Option<&str> {
        self.friends.binary_search_by(|f| f.as_str().cmp(name)).ok().map(|i| self.friends[i].as_str())
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LogFile {
    pub path: PathBuf,
    pub day: NaiveDate,
}

pub fn collect(logs_dir: &Path, year: i32) -> Vec<LogFile> {
    let Ok(entries) = std::fs::read_dir(logs_dir) else { return Vec::new() };
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = entry.file_name().to_str().map(str::to_owned) else { continue };
        let day = if name == "latest.log" {
            entry.metadata().ok().and_then(|m| m.modified().ok()).map(|t| DateTime::<Local>::from(t).date_naive())
        } else if name.ends_with(".log.gz") && name.len() >= 10 {
            NaiveDate::parse_from_str(&name[..10], "%Y-%m-%d").ok()
        } else {
            None
        };
        if let Some(day) = day.filter(|d| d.year() == year) {
            files.push(LogFile { path, day });
        }
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    files
}

fn is_name_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

fn last_name(text: &str) -> Option<&str> {
    let end = text.trim_end_matches(|c: char| !is_name_char(c));
    let start = end.char_indices().rev().find(|(_, c)| !is_name_char(*c)).map_or(0, |(i, c)| i + c.len_utf8());
    let word = &end[start..];
    (3..=16).contains(&word.len()).then_some(word)
}

fn clean_host(host: &str) -> Option<String> {
    if host.is_empty() || host.len() > MAX_HOST_LEN || !host.contains('.') {
        return None;
    }
    if !host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-') {
        return None;
    }
    if !host.bytes().any(|b| b.is_ascii_alphabetic()) {
        return None;
    }
    let lower = host.to_ascii_lowercase();
    (lower != "localhost").then_some(lower)
}

fn clock(line: &str) -> Option<u32> {
    let b = line.as_bytes();
    if b.len() < 10 || b[0] != b'[' || b[3] != b':' || b[6] != b':' || b[9] != b']' {
        return None;
    }
    let h: u32 = line.get(1..3)?.parse().ok()?;
    let m: u32 = line.get(4..6)?.parse().ok()?;
    let s: u32 = line.get(7..9)?.parse().ok()?;
    (h < 24 && m < 60 && s < 60).then_some(h * 3600 + m * 60 + s)
}

fn message(line: &str) -> Option<&str> {
    let head = &line.as_bytes()[..80.min(line.len())];
    let at = head.windows(3).position(|w| w == b"]: ")?;
    line.get(at + 3..)
}

fn strip_codes(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars();
    while let Some(c) = chars.next() {
        if c == '§' {
            chars.next();
        } else {
            out.push(c);
        }
    }
    out
}

fn chat_author(text: &str) -> Option<String> {
    let head: String = text.chars().take(120).collect();
    let cut = [": ", " » ", " > ", " › ", "» "]
        .iter()
        .filter_map(|sep| head.find(sep).filter(|&i| head[..i].chars().count() < 60))
        .min()?;
    last_name(&head[..cut]).map(str::to_owned)
}

struct Sessions {
    open: Option<(String, u32)>,
    tallies: BTreeMap<String, ServerTally>,
}

impl Sessions {
    fn close(&mut self, at: u32) {
        if let Some((host, start)) = self.open.take() {
            let secs = u64::from(at.saturating_sub(start)).min(MAX_SESSION_SECS);
            let tally = self.tallies.entry(host.clone()).or_insert(ServerTally { host, seconds: 0, joins: 0 });
            tally.seconds += secs;
        }
    }

    fn join(&mut self, host: String, at: u32) {
        let tally = self.tallies.entry(host.clone()).or_insert(ServerTally { host: host.clone(), seconds: 0, joins: 0 });
        tally.joins += 1;
        self.open = Some((host, at));
    }
}

fn next_line(reader: &mut impl BufRead, buf: &mut Vec<u8>) -> bool {
    buf.clear();
    let mut chunk = Vec::new();
    let mut first = true;
    loop {
        chunk.clear();
        let n = match reader.by_ref().take(MAX_LINE).read_until(b'\n', &mut chunk) {
            Ok(n) => n,
            Err(_) => return false,
        };
        if n == 0 {
            return !first;
        }
        if first {
            buf.extend_from_slice(&chunk);
            first = false;
        }
        if chunk.last() == Some(&b'\n') {
            return true;
        }
    }
}

pub fn digest(reader: &mut impl BufRead, day: &str, ctx: &Context) -> LogDigest {
    let mut out = LogDigest { day: day.to_owned(), ..Default::default() };
    let mut sessions = Sessions { open: None, tallies: BTreeMap::new() };
    let mut friends = BTreeSet::new();
    let mut offset = 0u32;
    let mut previous = None::<u32>;
    let mut last = 0u32;
    let mut buf = Vec::new();
    while next_line(reader, &mut buf) {
        let text = String::from_utf8_lossy(&buf);
        for line in text.split(['\r', '\n']) {
        let Some(raw) = clock(line) else { continue };
        if let Some(prev) = previous {
            if raw + WRAP_GAP_SECS < prev {
                offset += DAY_SECS;
            }
        }
        previous = Some(raw);
        let at = offset + raw;
        if out.first.is_none() {
            out.first = Some(raw);
        }
        last = at;
        let Some(msg) = message(line) else { continue };

        if msg.contains("Connecting to ") && !msg.contains("voice chat") {
            sessions.close(at);
            let rest = &msg[msg.find("Connecting to ").map_or(0, |i| i + 14)..];
            if let Some((host, port)) = rest.split_once(", ") {
                if !port.is_empty() && port.len() <= 5 && port.bytes().all(|b| b.is_ascii_digit()) {
                    if let Some(host) = clean_host(host) {
                        sessions.join(host, at);
                    }
                }
            }
        } else if msg.starts_with("Stopping!") || msg.contains("ClientOnly mode disconnecting") || msg.contains("Client disconnected with reason") {
            sessions.close(at);
        }

        if msg.contains(" joined the game") || msg.contains(" joined using") {
            let cut = msg.find(" joined").unwrap_or(0);
            if let Some(name) = last_name(&msg[..cut]) {
                if let Some(friend) = ctx.is_friend(&name.to_ascii_lowercase()) {
                    friends.insert(friend.to_owned());
                }
            }
        }

        if let Some(chat) = msg.find("[CHAT] ").map(|i| &msg[i + 7..]) {
            let plain = strip_codes(chat);
            if let Some(author) = chat_author(&plain) {
                let lower = author.to_ascii_lowercase();
                if lower == ctx.own {
                    out.own_messages += 1;
                } else if let Some(friend) = ctx.is_friend(&lower) {
                    friends.insert(friend.to_owned());
                }
            }
        }
        }
    }
    sessions.close(last);
    out.last = (out.first.is_some()).then_some(last);
    out.servers = sessions.tallies.into_values().collect();
    out.friends = friends.into_iter().collect();
    out
}

pub fn scan(file: &LogFile, ctx: &Context) -> std::io::Result<LogDigest> {
    let handle = std::fs::File::open(&file.path)?;
    let gz = file.path.extension().is_some_and(|e| e == "gz");
    if gz && handle.metadata()?.len() > MAX_COMPRESSED {
        return Ok(LogDigest { day: file.day.to_string(), ..Default::default() });
    }
    let day = file.day.to_string();
    if gz {
        let mut reader = BufReader::new(MultiGzDecoder::new(handle).take(MAX_TEXT));
        Ok(digest(&mut reader, &day, ctx))
    } else {
        let mut reader = BufReader::new(handle.take(MAX_TEXT));
        Ok(digest(&mut reader, &day, ctx))
    }
}

#[derive(Serialize, Deserialize)]
struct CacheEntry {
    format: u32,
    size: u64,
    modified_ms: i64,
    fingerprint: String,
    digest: LogDigest,
}

fn cache_file(cache_dir: &Path, path: &Path) -> PathBuf {
    let mut hasher = DefaultHasher::new();
    path.to_string_lossy().hash(&mut hasher);
    cache_dir.join(format!("{:016x}.json", hasher.finish()))
}

pub fn scan_cached(file: &LogFile, ctx: &Context, cache_dir: &Path) -> std::io::Result<LogDigest> {
    let meta = std::fs::metadata(&file.path)?;
    let size = meta.len();
    let modified_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as i64);
    let fingerprint = ctx.fingerprint();
    let cache_path = cache_file(cache_dir, &file.path);
    if let Ok(bytes) = std::fs::read(&cache_path) {
        if let Ok(entry) = serde_json::from_slice::<CacheEntry>(&bytes) {
            if entry.format == FORMAT && entry.size == size && entry.modified_ms == modified_ms && entry.fingerprint == fingerprint {
                return Ok(entry.digest);
            }
        }
    }
    let digest = scan(file, ctx)?;
    let entry = CacheEntry { format: FORMAT, size, modified_ms, fingerprint, digest: digest.clone() };
    if let Ok(bytes) = serde_json::to_vec(&entry) {
        let _ = std::fs::create_dir_all(cache_dir);
        let tmp = cache_path.with_extension("tmp");
        if std::fs::write(&tmp, bytes).is_ok() {
            let _ = std::fs::rename(&tmp, &cache_path);
        }
    }
    Ok(digest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn run(text: &str, ctx: &Context) -> LogDigest {
        digest(&mut Cursor::new(text.as_bytes().to_vec()), "2026-06-01", ctx)
    }

    fn ctx() -> Context {
        Context::new("Spieler", ["Freundin", "Kumpel"])
    }

    #[test]
    fn counts_own_messages_and_friend_days() {
        let text = "\
[10:00:00] [Render thread/INFO]: [CHAT] [Spieler head]{} Spieler » hallo
[10:00:01] [Render thread/INFO]: [CHAT] [Freundin head]Freundin » hi
[10:00:02] [Render thread/INFO]: [CHAT] NETZ » Vulcan » [Kumpel head]Kumpel joined using Nrc:1!
[10:00:03] [Render thread/INFO]: [CHAT] [Fremder head]Fremder » nix
";
        let out = run(text, &ctx());
        assert_eq!(out.own_messages, 1);
        assert_eq!(out.friends, vec!["freundin".to_owned(), "kumpel".to_owned()]);
        assert_eq!(out.first, Some(10 * 3600));
        assert_eq!(out.last, Some(10 * 3600 + 3));
    }

    #[test]
    fn strips_color_codes_before_author() {
        let text = "[10:00:00] [Render thread/INFO]: [CHAT] §a[§bSpieler§a] §fSpieler » x\n";
        assert_eq!(run(text, &ctx()).own_messages, 1);
    }

    #[test]
    fn author_after_resource_pack_glyphs() {
        let text = "[12:24:05] [Render thread/INFO]: [CHAT] \u{e01c} Spieler [\u{e023}\u{e02d}] \u{bb} Also\n";
        assert_eq!(run(text, &ctx()).own_messages, 1);
    }

    #[test]
    fn foreign_names_are_not_kept() {
        let text = "[10:00:00] [Render thread/INFO]: [CHAT] [Fremder head]Fremder joined using X!\n";
        let out = run(text, &ctx());
        assert!(out.friends.is_empty());
        assert_eq!(out.own_messages, 0);
    }

    #[test]
    fn servers_and_sessions() {
        let text = "\
[15:00:00] [Render thread/INFO]: Connecting to play.example.net, 25565
[15:00:01] [Render thread/INFO]: [voicechat] Connecting to voice chat server: '1.2.3.4:25502'
[16:00:00] [Render thread/INFO]: Stopping!
[16:30:00] [Render thread/INFO]: Connecting to Play.Example.NET, 25565
[17:00:00] [Render thread/INFO]: Connecting to 127.0.0.1, 25565
[17:00:01] [Render thread/INFO]: Connecting to localhost, 25565
[17:10:00] [Render thread/INFO]: Connecting to 192.168.1.5, 25565
[17:20:00] [Render thread/INFO]: Connecting to eu.minemen.club, 25565
[18:20:00] [Render thread/INFO]: Client on ClientOnly mode disconnecting.
";
        let out = run(text, &ctx());
        let cool = out.servers.iter().find(|s| s.host == "play.example.net").unwrap();
        assert_eq!(cool.joins, 2);
        assert_eq!(cool.seconds, 3600 + 1800);
        let minemen = out.servers.iter().find(|s| s.host == "eu.minemen.club").unwrap();
        assert_eq!((minemen.joins, minemen.seconds), (1, 3600));
        assert_eq!(out.servers.len(), 2);
    }

    #[test]
    fn midnight_wrap_adds_a_day() {
        let text = "\
[23:50:00] [Render thread/INFO]: Connecting to play.example.net, 25565
[00:20:00] [Render thread/INFO]: Stopping!
";
        let out = run(text, &ctx());
        assert_eq!(out.last, Some(DAY_SECS + 20 * 60));
        assert_eq!(out.servers[0].seconds, 30 * 60);
    }

    #[test]
    fn overlong_lines_are_cut_without_panic() {
        let long = format!("[10:00:00] [Render thread/INFO]: [CHAT] Spieler » {}\n", "x".repeat(20_000));
        let text = format!("{long}[10:00:05] [Render thread/INFO]: [CHAT] Spieler » ok\n");
        let out = run(&text, &ctx());
        assert_eq!(out.own_messages, 2);
        assert_eq!(out.last, Some(10 * 3600 + 5));
    }

    #[test]
    fn cache_reuses_until_friends_change() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("2026-06-01-1.log.gz");
        let file = std::fs::File::create(&path).unwrap();
        let mut gz = flate2::write::GzEncoder::new(file, flate2::Compression::fast());
        std::io::Write::write_all(&mut gz, b"[10:00:00] [Render thread/INFO]: [CHAT] Spieler \xc2\xbb hi\n").unwrap();
        gz.finish().unwrap();
        let log = LogFile { path, day: NaiveDate::from_ymd_opt(2026, 6, 1).unwrap() };
        let cache = dir.path().join("cache");
        let first = scan_cached(&log, &ctx(), &cache).unwrap();
        assert_eq!(first.own_messages, 1);
        let again = scan_cached(&log, &ctx(), &cache).unwrap();
        assert_eq!(again, first);
        let other = Context::new("Spieler", ["Neu"]);
        assert_eq!(scan_cached(&log, &other, &cache).unwrap().own_messages, 1);
        assert_eq!(std::fs::read_dir(&cache).unwrap().count(), 1);
    }

    #[test]
    fn collects_only_matching_year() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["2026-01-02-1.log.gz", "2025-12-31-1.log.gz", "junk.txt", "2026-xx.log.gz"] {
            std::fs::write(dir.path().join(name), b"").unwrap();
        }
        let files = collect(dir.path(), 2026);
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].day, NaiveDate::from_ymd_opt(2026, 1, 2).unwrap());
    }
}
