//! Dauerhafte Spielzeit-Daten je Jahr, unabhängig vom 500er-Verlauf.
//! `<daten>/year-review/<jahr>.json`, nach UTC-Jahr des Sitzungsendes.

use std::collections::{BTreeMap, HashSet};
use std::path::Path;

use chrono::{DateTime, Datelike, Local, NaiveDate, TimeZone, Timelike, Utc};
use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;

use crate::history::{self, HistoryEntry, HistoryKind};
use crate::paths::Paths;
use crate::{Error, Result, fsutil};

pub const VERSION: u32 = 1;

static WRITE_LOCK: Mutex<()> = Mutex::const_new(());

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub instance_id: String,
    pub ended_at: DateTime<Utc>,
    pub seconds: u64,
    pub crashed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModEvent {
    pub instance_id: String,
    pub at: DateTime<Utc>,
    pub subject: String,
    pub updated: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YearFile {
    #[serde(default)]
    pub version: u32,
    #[serde(default)]
    pub instance_names: BTreeMap<String, String>,
    #[serde(default)]
    pub sessions: Vec<Session>,
    #[serde(default)]
    pub mods: Vec<ModEvent>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Longest {
    pub instance_id: String,
    pub seconds: u64,
    pub ended_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceTotal {
    pub instance_id: String,
    pub name: String,
    pub seconds: u64,
    pub sessions: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YearSummary {
    pub year: i32,
    pub total_seconds: u64,
    pub session_count: u32,
    pub crash_count: u32,
    pub longest: Option<Longest>,
    /// Sekunden je lokalem Tag, Schlüssel `JJJJ-MM-TT`.
    pub days: BTreeMap<String, u64>,
    /// Sekunden je lokaler Stunde (0–23).
    pub hours: [u64; 24],
    /// Sekunden je Wochentag (Montag = 0) und Stunde.
    pub weekday_hours: [[u64; 24]; 7],
    pub instances: Vec<InstanceTotal>,
    pub mods_installed: u32,
    pub mods_updated: u32,
}

type SessionKey = (String, i64, u64, bool);
type ModKey = (String, i64, String, bool);

fn session_key(s: &Session) -> SessionKey {
    (s.instance_id.clone(), s.ended_at.timestamp_millis(), s.seconds, s.crashed)
}

fn mod_key(m: &ModEvent) -> ModKey {
    (m.instance_id.clone(), m.at.timestamp_millis(), m.subject.clone(), m.updated)
}

fn year_path(paths: &Paths, year: i32) -> std::path::PathBuf {
    paths.root().join("year-review").join(format!("{year}.json"))
}

fn extract(instance_id: &str, entries: &[HistoryEntry]) -> (Vec<Session>, Vec<ModEvent>) {
    let mut sessions = Vec::new();
    let mut mods = Vec::new();
    for e in entries {
        match e.kind {
            HistoryKind::Stopped | HistoryKind::Crashed => {
                let crashed = e.kind == HistoryKind::Crashed;
                if e.seconds.is_none() && !crashed {
                    continue;
                }
                sessions.push(Session {
                    instance_id: instance_id.to_owned(),
                    ended_at: e.at,
                    seconds: e.seconds.unwrap_or(0),
                    crashed,
                });
            }
            HistoryKind::ModInstalled | HistoryKind::ModUpdated => {
                if let Some(subject) = &e.subject {
                    mods.push(ModEvent {
                        instance_id: instance_id.to_owned(),
                        at: e.at,
                        subject: subject.clone(),
                        updated: e.kind == HistoryKind::ModUpdated,
                    });
                }
            }
            _ => {}
        }
    }
    (sessions, mods)
}

fn merge(file: &mut YearFile, sessions: Vec<Session>, mods: Vec<ModEvent>) -> bool {
    let mut changed = false;
    let mut seen: HashSet<SessionKey> = file.sessions.iter().map(session_key).collect();
    for s in sessions {
        if seen.insert(session_key(&s)) {
            file.sessions.push(s);
            changed = true;
        }
    }
    let mut seen: HashSet<ModKey> = file.mods.iter().map(mod_key).collect();
    for m in mods {
        if seen.insert(mod_key(&m)) {
            file.mods.push(m);
            changed = true;
        }
    }
    changed
}

async fn instance_name(paths: &Paths, instance_id: &str) -> Option<String> {
    let value: serde_json::Value = fsutil::read_json(&paths.instance_file(instance_id)).await.ok().flatten()?;
    value.get("name")?.as_str().map(str::to_owned)
}

/// Liest zum Schreiben; `None`, wenn die Datei von einer neueren Version stammt.
async fn load_for_write(path: &Path) -> Result<Option<YearFile>> {
    match tokio::fs::read(path).await {
        Ok(bytes) => match serde_json::from_slice::<YearFile>(&bytes) {
            Ok(file) if file.version <= VERSION => Ok(Some(file)),
            Ok(_) => Ok(None),
            Err(_) => {
                fsutil::set_aside_corrupt(path).await;
                Ok(Some(YearFile::default()))
            }
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Some(YearFile::default())),
        Err(e) => Err(Error::io(path, e)),
    }
}

async fn update_year(
    paths: &Paths,
    year: i32,
    name: Option<(&str, &str)>,
    sessions: Vec<Session>,
    mods: Vec<ModEvent>,
) -> Result<()> {
    let path = year_path(paths, year);
    let Some(mut file) = load_for_write(&path).await? else { return Ok(()) };
    let mut changed = merge(&mut file, sessions, mods);
    if let Some((id, name)) = name {
        if file.instance_names.get(id).map(String::as_str) != Some(name) {
            file.instance_names.insert(id.to_owned(), name.to_owned());
            changed = true;
        }
    }
    if changed {
        file.version = VERSION;
        fsutil::ensure_dir(path.parent().unwrap_or(Path::new("."))).await?;
        fsutil::write_json(&path, &file).await?;
    }
    Ok(())
}

async fn try_ingest(paths: &Paths, instance_id: &str, entries: &[HistoryEntry]) -> Result<()> {
    let (sessions, mods) = extract(instance_id, entries);
    if sessions.is_empty() && mods.is_empty() {
        return Ok(());
    }
    let name = instance_name(paths, instance_id).await;
    let _guard = WRITE_LOCK.lock().await;
    let mut by_year: BTreeMap<i32, (Vec<Session>, Vec<ModEvent>)> = BTreeMap::new();
    for s in sessions {
        by_year.entry(s.ended_at.year()).or_default().0.push(s);
    }
    for m in mods {
        by_year.entry(m.at.year()).or_default().1.push(m);
    }
    for (year, (sessions, mods)) in by_year {
        let name = name.as_deref().map(|n| (instance_id, n));
        update_year(paths, year, name, sessions, mods).await?;
    }
    Ok(())
}

/// Übernimmt Sitzungen und Mod-Ereignisse aus dem Verlauf; idempotent.
pub async fn ingest(paths: &Paths, instance_id: &str, entries: &[HistoryEntry]) {
    if let Err(e) = try_ingest(paths, instance_id, entries).await {
        tracing::warn!("Jahresrückblick für '{instance_id}' konnte nicht gespeichert werden: {e}");
    }
}

/// Übernimmt alle noch vorhandenen Verläufe, z. B. beim Start.
pub async fn backfill(paths: &Paths, instance_ids: &[String]) {
    for id in instance_ids {
        let entries = history::list(paths, id).await.unwrap_or_default();
        ingest(paths, id, &entries).await;
    }
}

async fn read_year(paths: &Paths, year: i32) -> Option<YearFile> {
    let path = year_path(paths, year);
    let bytes = match tokio::fs::read(&path).await {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return None,
        Err(e) => {
            tracing::warn!("Jahresdatei {year} nicht lesbar: {e}");
            return None;
        }
    };
    match serde_json::from_slice::<YearFile>(&bytes) {
        Ok(file) => Some(file),
        Err(e) => {
            tracing::warn!("Jahresdatei {year} defekt: {e}");
            None
        }
    }
}

/// Teilt eine Sitzung in Stundenstücke nach lokaler Zeit (auch bei Sommerzeit).
fn split_hours<Tz: TimeZone>(start: i64, end: i64, tz: &Tz, mut put: impl FnMut(NaiveDate, usize, u64)) {
    let mut t = start;
    while t < end {
        let Some(at) = Utc.timestamp_opt(t, 0).single() else { break };
        let local = at.with_timezone(tz);
        let step = 3600 - (local.minute() as i64 * 60 + local.second() as i64);
        let next = (t + step).min(end);
        put(local.date_naive(), local.hour() as usize, (next - t) as u64);
        t = next;
    }
}

#[derive(Default)]
struct InstanceAcc {
    seconds: u64,
    sessions: u32,
}

/// Rechnet die Jahresdaten aus Dateien der Jahre Y-1 bis Y+1 in lokaler Zeit `tz`.
pub fn summarize<Tz: TimeZone>(files: &[YearFile], year: i32, tz: &Tz) -> YearSummary {
    let mut out = YearSummary { year, ..Default::default() };
    let mut names: BTreeMap<&str, &str> = BTreeMap::new();
    let mut per_instance: BTreeMap<&str, InstanceAcc> = BTreeMap::new();
    for file in files {
        for (id, name) in &file.instance_names {
            names.insert(id, name);
        }
    }
    for file in files {
        for s in &file.sessions {
            let end_local = s.ended_at.with_timezone(tz);
            if end_local.year() == year {
                out.session_count += 1;
                if s.crashed {
                    out.crash_count += 1;
                }
                per_instance.entry(&s.instance_id).or_default().sessions += 1;
                if out.longest.as_ref().is_none_or(|l| s.seconds > l.seconds) {
                    out.longest = Some(Longest { instance_id: s.instance_id.clone(), seconds: s.seconds, ended_at: s.ended_at });
                }
            }
            let end = s.ended_at.timestamp();
            let start = end - s.seconds as i64;
            split_hours(start, end, tz, |date, hour, secs| {
                if date.year() != year {
                    return;
                }
                *out.days.entry(date.format("%Y-%m-%d").to_string()).or_default() += secs;
                out.hours[hour] += secs;
                out.weekday_hours[date.weekday().num_days_from_monday() as usize][hour] += secs;
                out.total_seconds += secs;
                per_instance.entry(&s.instance_id).or_default().seconds += secs;
            });
        }
        for m in &file.mods {
            if m.at.with_timezone(tz).year() != year {
                continue;
            }
            if m.updated {
                out.mods_updated += 1;
            } else {
                out.mods_installed += 1;
            }
        }
    }
    let mut instances: Vec<InstanceTotal> = per_instance
        .into_iter()
        .map(|(id, acc)| InstanceTotal {
            instance_id: id.to_owned(),
            name: names.get(id).map_or_else(|| id.to_owned(), |n| (*n).to_owned()),
            seconds: acc.seconds,
            sessions: acc.sessions,
        })
        .collect();
    instances.sort_by(|a, b| b.seconds.cmp(&a.seconds).then_with(|| a.instance_id.cmp(&b.instance_id)));
    out.instances = instances;
    out
}

/// Jahresrückblick für das Jahr in der lokalen Zeitzone des Rechners.
pub async fn summary(paths: &Paths, year: i32) -> YearSummary {
    let mut files = Vec::new();
    for y in [year - 1, year, year + 1] {
        if let Some(file) = read_year(paths, y).await {
            files.push(file);
        }
    }
    summarize(&files, year, &Local)
}

#[cfg(test)]
mod tests {
    use chrono::{FixedOffset, TimeZone, Utc};

    use super::*;

    fn session(id: &str, end: DateTime<Utc>, seconds: u64, crashed: bool) -> Session {
        Session { instance_id: id.to_owned(), ended_at: end, seconds, crashed }
    }

    #[test]
    fn merge_skips_known_sessions() {
        let end = Utc.with_ymd_and_hms(2026, 5, 1, 12, 0, 0).unwrap();
        let mut file = YearFile::default();
        assert!(merge(&mut file, vec![session("a", end, 60, false)], vec![]));
        assert!(!merge(&mut file, vec![session("a", end, 60, false)], vec![]));
        assert_eq!(file.sessions.len(), 1);
    }

    #[test]
    fn splits_session_over_midnight_and_hours() {
        let tz = FixedOffset::east_opt(3600).unwrap();
        let end = Utc.with_ymd_and_hms(2026, 3, 2, 0, 30, 0).unwrap();
        let file = YearFile {
            sessions: vec![session("a", end, 2 * 3600, false)],
            ..Default::default()
        };
        let out = summarize(&[file], 2026, &tz);
        assert_eq!(out.total_seconds, 7200);
        assert_eq!(out.days.get("2026-03-01"), Some(&1800));
        assert_eq!(out.days.get("2026-03-02"), Some(&5400));
        assert_eq!(out.hours[23], 1800);
        assert_eq!(out.hours[0], 3600);
        assert_eq!(out.hours[1], 1800);
    }

    #[test]
    fn year_boundary_counts_each_year_once() {
        let tz = FixedOffset::east_opt(0).unwrap();
        let end = Utc.with_ymd_and_hms(2027, 1, 1, 0, 30, 0).unwrap();
        let files = [YearFile { sessions: vec![session("a", end, 3600, true)], ..Default::default() }];
        let y26 = summarize(&files, 2026, &tz);
        let y27 = summarize(&files, 2027, &tz);
        assert_eq!(y26.total_seconds, 1800);
        assert_eq!(y27.total_seconds, 1800);
        assert_eq!(y27.crash_count, 1);
        assert_eq!(y26.crash_count, 0);
    }

    #[test]
    fn counts_mods_and_sorts_instances() {
        let tz = FixedOffset::east_opt(0).unwrap();
        let at = Utc.with_ymd_and_hms(2026, 6, 1, 10, 0, 0).unwrap();
        let file = YearFile {
            instance_names: BTreeMap::from([("b".to_owned(), "Beta".to_owned())]),
            sessions: vec![session("a", at, 60, false), session("b", at, 600, false)],
            mods: vec![
                ModEvent { instance_id: "a".into(), at, subject: "x".into(), updated: false },
                ModEvent { instance_id: "a".into(), at, subject: "y".into(), updated: true },
            ],
            ..Default::default()
        };
        let out = summarize(&[file], 2026, &tz);
        assert_eq!((out.mods_installed, out.mods_updated), (1, 1));
        assert_eq!(out.instances[0].name, "Beta");
        assert_eq!(out.instances[1].name, "a");
        assert_eq!(out.longest.unwrap().instance_id, "b");
    }

    #[tokio::test]
    async fn ingest_survives_instance_deletion_and_is_idempotent() {
        let dir = tempfile::tempdir().unwrap();
        let paths = Paths::new(dir.path());
        fsutil::write_json(&paths.instance_file("da"), &serde_json::json!({ "name": "Test" })).await.unwrap();
        let at = Utc.with_ymd_and_hms(2026, 7, 1, 10, 0, 0).unwrap();
        let mut entry = HistoryEntry::new(HistoryKind::Stopped).seconds(600);
        entry.at = at;
        let entries = vec![entry];
        ingest(&paths, "da", &entries).await;
        ingest(&paths, "da", &entries).await;
        std::fs::remove_file(paths.instance_file("da")).unwrap();
        ingest(&paths, "da", &entries).await;
        let out = summary(&paths, 2026).await;
        assert_eq!(out.session_count, 1);
        assert_eq!(out.instances[0].name, "Test");
    }
}
