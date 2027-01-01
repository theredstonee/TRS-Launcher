
use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration as StdDuration, Instant};

use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, NaiveTime, TimeZone, Utc};
use serde::Serialize;

use super::logs::{self, Context, LogDigest};
use super::{YearFile, summarize, summarize_with_spans};
use crate::trs_api::chat::DmCount;
use crate::instance::LoaderKind;
use crate::paths::Paths;
use crate::{Error, Launcher, Result};

pub const MIN_DAYS: u32 = 3;
const LOG_BUDGET: StdDuration = StdDuration::from_secs(120);
const DAY_SECS: i64 = 86_400;
const TOP_INSTANCES: usize = 8;
const TOP_SERVERS: usize = 6;
const TOP_FRIENDS: usize = 6;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableYear {
    pub year: i32,
    pub days: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayTotal {
    pub day: String,
    pub seconds: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LongestSession {
    pub start: String,
    pub end: String,
    pub seconds: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceLine {
    pub name: String,
    pub seconds: u64,
    pub version: Option<String>,
    pub loader: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerLine {
    pub host: String,
    pub seconds: u64,
    pub joins: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendLine {
    pub uuid: String,
    pub name: String,
    pub days: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatLine {
    pub name: String,
    pub messages: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YearReview {
    pub year: i32,
    pub first_day: String,
    pub total_seconds: u64,
    pub days: Vec<DayTotal>,
    pub hours: [u64; 24],
    pub sessions: u32,
    pub crashes: u32,
    pub longest: Option<LongestSession>,
    pub instances: Vec<InstanceLine>,
    pub servers: Vec<ServerLine>,
    pub friends: Vec<FriendLine>,
    pub messages: u32,
    pub friend_messages: u32,
    pub top_chat: Option<ChatLine>,
    pub mods: u32,
    pub clips: u32,
    pub screenshots: u32,
    pub can_share: bool,
}

pub fn season_year(today: NaiveDate) -> Option<i32> {
    match today.month() {
        12 if today.day() >= 15 => Some(today.year()),
        1 => Some(today.year() - 1),
        _ => None,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstanceMeta {
    pub id: String,
    pub name: String,
    pub version: Option<String>,
    pub loader: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Friend {
    pub uuid: String,
    pub name: String,
}

pub struct Inputs<'a> {
    pub year: i32,
    pub instances: &'a [InstanceMeta],
    pub friends: &'a [Friend],
    pub dms: &'a [DmCount],
    pub clip_times: &'a [DateTime<Utc>],
    pub shot_times: &'a [DateTime<Utc>],
    pub can_share: bool,
}

fn local_instant(day: NaiveDate, secs: u32) -> Option<i64> {
    let naive = day.and_time(NaiveTime::MIN) + Duration::seconds(i64::from(secs));
    Local.from_local_datetime(&naive).earliest().map(|t| t.timestamp())
}

fn gap_spans(digests: &[LogDigest], year: i32, covered: &BTreeSet<String>) -> Vec<(i64, i64)> {
    let mut per_day: BTreeMap<&str, Vec<(i64, i64)>> = BTreeMap::new();
    for d in digests {
        let Ok(day) = NaiveDate::parse_from_str(&d.day, "%Y-%m-%d") else { continue };
        if day.year() != year || covered.contains(&d.day) {
            continue;
        }
        let (Some(first), Some(last)) = (d.first, d.last) else { continue };
        if last <= first {
            continue;
        }
        let (Some(start), Some(end)) = (local_instant(day, first), local_instant(day, last)) else { continue };
        per_day.entry(&d.day).or_default().push((start, end.min(start + DAY_SECS)));
    }
    let mut spans = Vec::new();
    for (_, mut list) in per_day {
        list.sort();
        let mut current: Option<(i64, i64)> = None;
        for (s, e) in list {
            current = match current {
                Some((cs, ce)) if s <= ce => Some((cs, ce.max(e))),
                Some(done) => {
                    spans.push(done);
                    Some((s, e))
                }
                None => Some((s, e)),
            };
        }
        spans.extend(current);
    }
    spans
}

fn plain_uuid(uuid: &str) -> String {
    uuid.replace('-', "").to_ascii_lowercase()
}

fn friend_chats(friends: &[Friend], dms: &[DmCount]) -> (u32, Option<ChatLine>) {
    let names: BTreeMap<String, &str> = friends.iter().map(|f| (plain_uuid(&f.uuid), f.name.as_str())).collect();
    let mut total = 0u32;
    let mut top: Option<ChatLine> = None;
    for dm in dms.iter().filter(|d| d.messages > 0) {
        let Some(name) = names.get(&plain_uuid(&dm.uuid)) else { continue };
        total = total.saturating_add(dm.messages);
        if top.as_ref().is_none_or(|t| dm.messages > t.messages) {
            top = Some(ChatLine { name: (*name).to_owned(), messages: dm.messages });
        }
    }
    (total, top)
}

fn year_bounds_ms(year: i32) -> Option<(i64, i64)> {
    let start = |y| NaiveDate::from_ymd_opt(y, 1, 1).and_then(|d| local_instant(d, 0));
    Some((start(year)? * 1000, start(year + 1)? * 1000))
}

pub fn assemble(inp: &Inputs<'_>, files: &[YearFile], digests: &[LogDigest]) -> YearReview {
    let year = inp.year;
    let base = summarize(files, year, &Local);
    let covered: BTreeSet<String> = base.days.keys().cloned().collect();
    let spans = gap_spans(digests, year, &covered);
    let summary = summarize_with_spans(files, &spans, year, &Local);

    let mut servers: BTreeMap<&str, (u64, u32)> = BTreeMap::new();
    let mut messages = 0u32;
    let mut friend_days: BTreeMap<&str, BTreeSet<&str>> = BTreeMap::new();
    for d in digests {
        let in_year = NaiveDate::parse_from_str(&d.day, "%Y-%m-%d").is_ok_and(|day| day.year() == year);
        if !in_year {
            continue;
        }
        messages += d.own_messages;
        for s in &d.servers {
            let e = servers.entry(&s.host).or_default();
            e.0 += s.seconds;
            e.1 += s.joins;
        }
        for f in &d.friends {
            friend_days.entry(f).or_default().insert(&d.day);
        }
    }
    let mut server_lines: Vec<ServerLine> = servers
        .into_iter()
        .map(|(host, (seconds, joins))| ServerLine { host: host.to_owned(), seconds, joins })
        .collect();
    server_lines.sort_by(|a, b| b.seconds.cmp(&a.seconds).then(b.joins.cmp(&a.joins)).then(a.host.cmp(&b.host)));
    server_lines.truncate(TOP_SERVERS);

    let mut friend_lines: Vec<FriendLine> = inp
        .friends
        .iter()
        .filter_map(|f| {
            let days = friend_days.get(f.name.to_ascii_lowercase().as_str())?.len() as u32;
            (days > 0).then(|| FriendLine { uuid: f.uuid.clone(), name: f.name.clone(), days })
        })
        .collect();
    friend_lines.sort_by(|a, b| b.days.cmp(&a.days).then(a.name.cmp(&b.name)));
    friend_lines.truncate(TOP_FRIENDS);

    let instances = summary
        .instances
        .iter()
        .take(TOP_INSTANCES)
        .map(|line| {
            let meta = inp.instances.iter().find(|m| m.id == line.instance_id);
            InstanceLine {
                name: meta.map_or_else(|| line.name.clone(), |m| m.name.clone()),
                seconds: line.seconds,
                version: meta.and_then(|m| m.version.clone()),
                loader: meta.and_then(|m| m.loader.clone()),
            }
        })
        .collect();

    let longest = summary.longest.as_ref().map(|l| {
        let end_local = l.ended_at.with_timezone(&Local).naive_local();
        LongestSession {
            start: (end_local - Duration::seconds(l.seconds as i64)).format("%Y-%m-%dT%H:%M:%S").to_string(),
            end: end_local.format("%Y-%m-%dT%H:%M:%S").to_string(),
            seconds: l.seconds,
        }
    });

    let days: Vec<DayTotal> = summary
        .days
        .iter()
        .filter(|(_, secs)| **secs > 0)
        .map(|(day, secs)| DayTotal { day: day.clone(), seconds: *secs })
        .collect();

    let in_year = |at: &DateTime<Utc>| at.with_timezone(&Local).year() == year;
    let (friend_messages, top_chat) = friend_chats(inp.friends, inp.dms);

    YearReview {
        year,
        first_day: days.first().map(|d| d.day.clone()).unwrap_or_default(),
        total_seconds: summary.total_seconds,
        days,
        hours: summary.hours,
        sessions: summary.session_count,
        crashes: summary.crash_count,
        longest,
        instances,
        servers: server_lines,
        friends: friend_lines,
        messages,
        friend_messages,
        top_chat,
        mods: summary.mods_installed + summary.mods_updated,
        clips: inp.clip_times.iter().filter(|t| in_year(t)).count() as u32,
        screenshots: inp.shot_times.iter().filter(|t| in_year(t)).count() as u32,
        can_share: inp.can_share,
    }
}

pub fn scan_all(dirs: &[PathBuf], year: i32, ctx: &Context, cache_dir: &std::path::Path, progress: &(dyn Fn(usize, usize) + Send + Sync)) -> Vec<LogDigest> {
    let files: Vec<logs::LogFile> = dirs.iter().flat_map(|d| logs::collect(d, year)).collect();
    let total = files.len();
    progress(0, total);
    let started = Instant::now();
    let mut out = Vec::with_capacity(total);
    for (i, file) in files.iter().enumerate() {
        if started.elapsed() > LOG_BUDGET {
            tracing::warn!("Jahresrückblick: Log-Zeitbudget erreicht, Rest übersprungen");
            break;
        }
        match logs::scan_cached(file, ctx, cache_dir) {
            Ok(digest) => out.push(digest),
            Err(e) => tracing::debug!("Log nicht auswertbar: {e}"),
        }
        progress(i + 1, total);
    }
    out
}

fn read_years(paths: &Paths, year: i32) -> Vec<YearFile> {
    let mut files = Vec::new();
    for y in [year - 1, year, year + 1] {
        let path = paths.root().join("year-review").join(format!("{y}.json"));
        if let Ok(bytes) = std::fs::read(&path) {
            if let Ok(file) = serde_json::from_slice::<YearFile>(&bytes) {
                files.push(file);
            }
        }
    }
    files
}

impl Launcher {
    pub async fn year_review_available(&self) -> Result<Option<AvailableYear>> {
        let Some(year) = season_year(Local::now().date_naive()) else { return Ok(None) };
        let summary = super::summary(&self.paths, year).await;
        let days = summary.days.len() as u32;
        Ok((days >= MIN_DAYS).then_some(AvailableYear { year, days }))
    }

    pub async fn year_review(&self, year: i32, progress: Arc<dyn Fn(usize, usize) + Send + Sync>) -> Result<YearReview> {
        let own = self.accounts().list().await?.into_iter().find(|a| a.active).map(|a| a.name).unwrap_or_default();
        let status = self.trs_status().await?;
        let friends: Vec<Friend> = if status.signed_in {
            self.trs_friends()
                .await
                .map(|view| view.friends.into_iter().map(|f| Friend { uuid: f.uuid, name: f.name }).collect())
                .unwrap_or_default()
        } else {
            Vec::new()
        };
        let dms = match year_bounds_ms(year) {
            Some((from, to)) if !friends.is_empty() => self.chat_stats(from, to).await.unwrap_or_else(|e| {
                tracing::warn!("Nachrichten mit Freunden nicht zählbar: {e}");
                Vec::new()
            }),
            _ => Vec::new(),
        };
        let instances = self.instances.list().await?;
        let metas: Vec<InstanceMeta> = instances
            .iter()
            .map(|i| InstanceMeta {
                id: i.id.clone(),
                name: i.name.clone(),
                version: Some(i.game_version.clone()).filter(|v| !v.is_empty()),
                loader: match i.loader.kind {
                    LoaderKind::Vanilla => None,
                    kind => serde_json::to_value(kind).ok().and_then(|v| v.as_str().map(str::to_owned)),
                },
            })
            .collect();

        let clips_root = self.clips_root().await;
        let clips = tokio::task::spawn_blocking(move || crate::clips::library::list(&clips_root))
            .await
            .map_err(|e| Error::Internal(e.to_string()))?;
        let clip_times: Vec<DateTime<Utc>> = clips.iter().filter_map(|c| c.created_at).collect();
        let mut shot_times = Vec::new();
        for meta in &metas {
            if let Ok(shots) = crate::extras::list_screenshots(&self.paths, &meta.id).await {
                shot_times.extend(shots.iter().filter_map(|s| s.taken_at));
            }
        }

        let log_dirs: Vec<PathBuf> = instances.iter().map(|i| self.paths.instance_game_dir(&i.id).join("logs")).collect();
        let cache_dir = self.paths.root().join("year-review").join("logs");
        let ctx = Context::new(&own, friends.iter().map(|f| f.name.as_str()));
        let digests = tokio::task::spawn_blocking(move || scan_all(&log_dirs, year, &ctx, &cache_dir, progress.as_ref()))
            .await
            .map_err(|e| Error::Internal(e.to_string()))?;

        let files = read_years(&self.paths, year);
        let inputs = Inputs {
            year,
            instances: &metas,
            friends: &friends,
            dms: &dms,
            clip_times: &clip_times,
            shot_times: &shot_times,
            can_share: status.signed_in,
        };
        Ok(assemble(&inputs, &files, &digests))
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;

    use super::*;
    use crate::year_review::{ModEvent, Session, YearFile};

    fn utc(y: i32, m: u32, d: u32, h: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(y, m, d, h, 0, 0).unwrap()
    }

    fn session(end: DateTime<Utc>, seconds: u64) -> Session {
        Session { instance_id: "main".into(), ended_at: end, seconds, crashed: false }
    }

    fn digest(day: &str, first: u32, last: u32) -> LogDigest {
        LogDigest { day: day.into(), first: Some(first), last: Some(last), ..Default::default() }
    }

    fn inputs<'a>(instances: &'a [InstanceMeta], friends: &'a [Friend], clips: &'a [DateTime<Utc>], shots: &'a [DateTime<Utc>]) -> Inputs<'a> {
        Inputs { year: 2026, instances, friends, dms: &[], clip_times: clips, shot_times: shots, can_share: true }
    }

    #[test]
    fn season_window() {
        let d = |m, day| NaiveDate::from_ymd_opt(2026, m, day).unwrap();
        assert_eq!(season_year(d(12, 14)), None);
        assert_eq!(season_year(d(12, 15)), Some(2026));
        assert_eq!(season_year(d(1, 1)), Some(2025));
        assert_eq!(season_year(d(2, 1)), None);
    }

    #[test]
    fn gap_day_from_logs_without_double_counting() {
        let covered_day = utc(2026, 3, 2, 12);
        let file = YearFile { sessions: vec![session(covered_day, 3600)], ..Default::default() };
        let digests = vec![
            digest("2026-03-02", 9 * 3600, 11 * 3600),
            digest("2026-03-05", 9 * 3600, 10 * 3600),
            digest("2026-03-05", 9 * 3600 + 1800, 10 * 3600 + 1800),
        ];
        let out = assemble(&inputs(&[], &[], &[], &[]), &[file], &digests);
        let day = |d: &str| out.days.iter().find(|x| x.day == d).map(|x| x.seconds);
        assert_eq!(day("2026-03-02"), Some(3600));
        assert_eq!(day("2026-03-05"), Some(5400));
        assert_eq!(out.first_day, "2026-03-02");
        assert_eq!(out.sessions, 1);
    }

    #[test]
    fn counts_only_chats_with_friends() {
        let friend = |uuid: &str, name: &str| Friend { uuid: uuid.into(), name: name.into() };
        let dm = |uuid: &str, messages| DmCount { uuid: uuid.into(), messages };
        let friends = [friend("AA-11", "Kumpel"), friend("bb22", "Freundin")];
        let (total, top) = friend_chats(&friends, &[dm("aa11", 5), dm("bb22", 9), dm("cc33", 100)]);
        assert_eq!(total, 14);
        assert_eq!(top, Some(ChatLine { name: "Freundin".into(), messages: 9 }));
        assert_eq!(friend_chats(&friends, &[dm("aa11", 0)]), (0, None));
        let (from, to) = year_bounds_ms(2026).unwrap();
        assert!((to - from) / 86_400_000 >= 364 && to - from <= 367 * 86_400_000);
    }

    #[test]
    fn servers_friends_messages_and_media() {
        let digests = vec![
            LogDigest {
                day: "2026-06-01".into(),
                first: Some(10),
                last: Some(20),
                own_messages: 3,
                servers: vec![logs::ServerTally { host: "play.example.net".into(), seconds: 7200, joins: 2 }],
                friends: vec!["kumpel".into()],
                ..Default::default()
            },
            LogDigest { day: "2026-06-02".into(), own_messages: 4, friends: vec!["kumpel".into()], ..Default::default() },
            LogDigest { day: "2025-06-02".into(), own_messages: 100, ..Default::default() },
        ];
        let friends = vec![Friend { uuid: "u1".into(), name: "Kumpel".into() }, Friend { uuid: "u2".into(), name: "Niemand".into() }];
        let clips = vec![utc(2026, 7, 1, 10), utc(2025, 7, 1, 10)];
        let shots = vec![utc(2026, 7, 1, 10), utc(2026, 8, 1, 10)];
        let out = assemble(&inputs(&[], &friends, &clips, &shots), &[], &digests);
        assert_eq!(out.messages, 7);
        assert_eq!(out.servers, vec![ServerLine { host: "play.example.net".into(), seconds: 7200, joins: 2 }]);
        assert_eq!(out.friends, vec![FriendLine { uuid: "u1".into(), name: "Kumpel".into(), days: 2 }]);
        assert_eq!(out.clips, 1);
        assert_eq!(out.screenshots, 2);
        assert!(out.can_share);
    }

    #[test]
    fn instances_mods_and_longest() {
        let end = utc(2026, 4, 10, 18);
        let file = YearFile {
            instance_names: BTreeMap::from([("main".into(), "Hauptinstanz".into())]),
            sessions: vec![session(end, 9 * 3600), session(utc(2026, 4, 11, 8), 600)],
            mods: vec![ModEvent { instance_id: "main".into(), at: end, subject: "x".into(), updated: true }],
            ..Default::default()
        };
        let metas = vec![InstanceMeta { id: "main".into(), name: "Hauptinstanz".into(), version: Some("1.21.11".into()), loader: Some("fabric".into()) }];
        let out = assemble(&inputs(&metas, &[], &[], &[]), &[file], &[]);
        assert_eq!(out.mods, 1);
        assert_eq!(out.instances[0].version.as_deref(), Some("1.21.11"));
        assert_eq!(out.instances[0].loader.as_deref(), Some("fabric"));
        let longest = out.longest.unwrap();
        assert_eq!(longest.seconds, 9 * 3600);
        assert_eq!(longest.start.len(), 19);
        assert_eq!(out.days.len(), 2);
    }

    #[test]
    fn full_year_of_days() {
        let mut sessions = Vec::new();
        let mut day = NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
        while day.year() == 2026 {
            sessions.push(session(Utc.from_utc_datetime(&day.and_hms_opt(12, 0, 0).unwrap()), 1800));
            day = day.succ_opt().unwrap();
        }
        let file = YearFile { sessions, ..Default::default() };
        let out = assemble(&inputs(&[], &[], &[], &[]), &[file], &[]);
        assert_eq!(out.days.len(), 365);
        assert_eq!(out.total_seconds, 365 * 1800);
    }

    #[test]
    fn empty_year_has_no_days() {
        let out = assemble(&inputs(&[], &[], &[], &[]), &[], &[]);
        assert!(out.days.is_empty());
        assert_eq!(out.first_day, "");
        assert!(out.longest.is_none());
    }
}
