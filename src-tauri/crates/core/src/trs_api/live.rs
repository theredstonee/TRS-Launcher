//! Echtzeit-Kanal `GET /v1/events/me` (Vertrag: `api/API.md` §19).
//!
//! Der Kern hält **eine** Verbindung für den aktiven Account offen und gibt
//! jedes Ereignis gesäubert an die Oberfläche weiter (Tauri: `trs-live`,
//! Zustand der Verbindung: `trs-live-status`). So aktualisieren sich Chat,
//! Freunde, Präsenz, Umhang-Angebote, Meldungen und Einstellungen sofort –
//! ohne Neuladen und ohne Polling. Polling bleibt nur als Rückfall in der
//! Oberfläche, solange der Kanal nicht steht.
//!
//! - **Wiederaufnahme:** Die letzte Ereignis-ID je Account geht beim
//!   Neuverbinden als `Last-Event-ID` mit; der Server spielt Verpasstes nach
//!   oder schickt `resync` (dann lädt die Oberfläche per REST neu).
//! - **Backoff:** 1 s, 2 s, 5 s, 10 s, 20 s, 30 s; nach einem `hello` wieder von vorn.
//! - **Totmann:** Kommt 60 s gar nichts (auch kein `ping`), wird neu verbunden.
//! - **Account-Wechsel/Einwilligung:** `kick()` weckt die Schleife; sie prüft
//!   außerdem regelmäßig selbst und verbindet sich mit dem neuen Account.
//! - Der Token bleibt im Kern; `401` → genau einmal neu anmelden.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;

use futures::StreamExt;
use futures::future::BoxFuture;
use serde::{Deserialize, Serialize};
use tokio::sync::Notify;

use super::achievements::{Achievement, Reward};
use super::applications::MyApplication;
use super::chat::{ApiConversation, ApiMessage, ChatConversation, ChatMessage, ChatReaction, clean_reactions, conversation_id, message_id};
use super::hosting::{self, ApiRoom, HostingRoom as Room};
use super::moderation::MyReport;
use super::sanctions::{MyAppeal, MySanction};
use super::types::{PresenceView, PrivacySettings, UserRef, clean_user};
use super::{SessionSource, TrsApi, validate};
use crate::Error;

/// Größte Zeile/größtes Ereignis im Strom.
const MAX_EVENT_BYTES: usize = 1024 * 1024;

/// Zeiten der Schleife (in Tests kürzer).
#[derive(Debug, Clone)]
pub struct LiveConfig {
    /// Ohne jedes Byte so lange → neu verbinden (Server pingt alle 20 s).
    pub ping_timeout: Duration,
    /// Wartezeiten nach Fehlern, der letzte Wert gilt danach dauerhaft.
    pub backoff: Vec<Duration>,
    /// So oft prüft eine offene Verbindung, ob Account/Einwilligung noch passen.
    pub recheck: Duration,
    /// Pause bei gesperrtem Konto.
    pub banned_wait: Duration,
}

impl Default for LiveConfig {
    fn default() -> Self {
        Self {
            ping_timeout: Duration::from_secs(60),
            backoff: [1, 2, 5, 10, 20, 30].into_iter().map(Duration::from_secs).collect(),
            recheck: Duration::from_secs(5),
            banned_wait: Duration::from_secs(10 * 60),
        }
    }
}

impl LiveConfig {
    /// Wartezeit nach `failures` Fehlschlägen in Folge (1 = erster).
    pub fn backoff(&self, failures: u32) -> Duration {
        let i = (failures.max(1) as usize - 1).min(self.backoff.len().saturating_sub(1));
        self.backoff.get(i).copied().unwrap_or(Duration::from_secs(30))
    }
}

// --- SSE-Parser -----------------------------------------------------------------------

/// Ein Ereignis aus dem Strom.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SseFrame {
    pub event: String,
    pub data: String,
    /// `id:` beim Abschluss des Ereignisses (wie `lastEventId`).
    pub id: Option<String>,
}

/// Zu große Zeile (Schutz vor endlosem Speicherverbrauch).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SseOverflow;

/// Inkrementeller Parser für `text/event-stream` (Zeilenenden `\n`, `\r\n`, `\r`).
#[derive(Debug, Default)]
pub struct SseParser {
    line: Vec<u8>,
    event: Option<String>,
    data: Option<String>,
    skip_lf: bool,
    /// Letzte gesehene `id:` (wie `lastEventId` im Browser).
    pub last_id: Option<String>,
}

impl SseParser {
    pub fn feed(&mut self, chunk: &[u8]) -> std::result::Result<Vec<SseFrame>, SseOverflow> {
        let mut out = Vec::new();
        for &b in chunk {
            if std::mem::take(&mut self.skip_lf) && b == b'\n' {
                continue;
            }
            match b {
                b'\r' => {
                    self.skip_lf = true;
                    self.end_line(&mut out)?;
                }
                b'\n' => self.end_line(&mut out)?,
                _ => {
                    if self.line.len() >= MAX_EVENT_BYTES {
                        return Err(SseOverflow);
                    }
                    self.line.push(b);
                }
            }
        }
        Ok(out)
    }

    fn end_line(&mut self, out: &mut Vec<SseFrame>) -> std::result::Result<(), SseOverflow> {
        let line = std::mem::take(&mut self.line);
        if line.is_empty() {
            let event = self.event.take();
            if let Some(data) = self.data.take() {
                out.push(SseFrame { event: event.unwrap_or_else(|| "message".into()), data, id: self.last_id.clone() });
            }
            return Ok(());
        }
        if line[0] == b':' {
            return Ok(());
        }
        let line = String::from_utf8_lossy(&line);
        let (field, value) = match line.split_once(':') {
            Some((f, v)) => (f, v.strip_prefix(' ').unwrap_or(v)),
            None => (line.as_ref(), ""),
        };
        match field {
            "event" => self.event = Some(value.to_owned()),
            "data" => match &mut self.data {
                Some(data) => {
                    if data.len() + value.len() + 1 > MAX_EVENT_BYTES {
                        return Err(SseOverflow);
                    }
                    data.push('\n');
                    data.push_str(value);
                }
                None => self.data = Some(value.to_owned()),
            },
            "id" if !value.contains('\0') => self.last_id = Some(value.to_owned()),
            _ => {}
        }
        Ok(())
    }
}

/// Ereignis-IDs der API: `<epoch>.<n>` – nur harmlose Zeichen gehen als Header zurück.
pub fn valid_event_id(id: &str) -> bool {
    (3..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
}

// --- Ereignisse -----------------------------------------------------------------------

/// Gesäubertes Ereignis für die Oberfläche (`trs-live`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum LiveEvent {
    /// Verbindung steht. `first` = erste Verbindung dieses Accounts seit dem Start.
    Hello { resumed: bool, first: bool },
    /// Lücke nicht füllbar: alles per REST neu laden.
    Resync { reason: String },
    ChatMessage { conversation_id: String, message: Box<ChatMessage> },
    ChatMessageEdited { conversation_id: String, message: Box<ChatMessage> },
    ChatMessageDeleted { conversation_id: String, message: Box<ChatMessage> },
    ChatReactions { conversation_id: String, message_id: String, reactions: Vec<ChatReaction> },
    ChatTyping { conversation_id: String, uuid: String, typing: bool, expires_in_ms: u32 },
    ChatRead { conversation_id: String, uuid: String, seq: u64, at: Option<String> },
    ChatState {
        conversation_id: String,
        unread: u32,
        marked_unread: bool,
        read_seq: u64,
        muted: bool,
        muted_until: Option<String>,
    },
    ChatConversation { conversation: Box<ChatConversation> },
    ChatConversationRemoved { conversation_id: String, reason: String },
    ChatReload { conversation_id: String },
    FriendRequest { from: UserRef },
    FriendRequestCancelled { uuid: String },
    FriendAdded { friend: UserRef },
    FriendRemoved { uuid: String },
    FriendsChanged,
    Presence { uuid: String, presence: Option<PresenceView> },
    FriendOnline { friend: UserRef, presence: Option<PresenceView> },
    CapeOffer { from: Option<UserRef>, cape: Option<String> },
    CapeOfferAccepted { cape_id: String, by: Option<UserRef> },
    CapeShareRemoved { cape_id: String },
    ReportUpdate { report: Box<MyReport> },
    Moderation { action: String, reason: Option<String>, until: Option<String>, auto: Option<String> },
    /// Neue Strafe gegen dich (auch Verwarnungen, §22.9). Bei `account_ban` schließt der Server danach den Kanal.
    SanctionAdded { sanction: Box<MySanction> },
    /// Strafe aufgehoben, verkürzt, verlängert – oder dein Einspruch wurde (auf einem anderen Gerät) eingelegt.
    SanctionUpdated { sanction: Box<MySanction> },
    /// Das Team hat über deinen Einspruch entschieden.
    AppealDecided { sanction_id: u64, appeal: MyAppeal, sanction: Box<MySanction> },
    /// Eigene Team-Bewerbung eingereicht, Status/Antwort geändert oder zurückgezogen (§24.3).
    ApplicationUpdated { application: Box<MyApplication> },
    Settings { settings: PrivacySettings },
    /// Einladung in eine gehostete Welt (§21.5). `from` = Host.
    HostingInvite { room: Box<Room>, from: Option<UserRef> },
    HostingInviteRevoked { room_id: String },
    /// Nur an den Host: jemand möchte in die eigene Welt.
    HostingJoinRequest { room_id: String, from: UserRef },
    /// Der Host hat die eigene Anfrage angenommen – jetzt kann das Spiel verbinden.
    HostingJoinAccepted { room: Box<Room> },
    HostingJoinDeclined { room_id: String },
    HostingKicked { room_id: String, banned: bool },
    /// Nur an den Host (alle Geräte): voller Stand der eigenen Welt.
    HostingRoom { room: Box<Room> },
    /// Einstellungen/Spielerzahl einer sichtbaren Welt, oder eine neue Welt eines Freundes.
    HostingRoomUpdated { room: Box<Room> },
    HostingRoomClosed { room_id: String, reason: String },
    /// Ein Freund hat dir ein Modpack geschickt (§27.4).
    PackShared { pack: Box<super::packs::SharedPack>, from: UserRef, sent_at: Option<String> },
    /// Ein Pack in deiner Liste hat eine neue Version.
    PackUpdated { pack: Box<super::packs::SharedPack> },
    /// Ein Pack in deiner Liste wurde gelöscht.
    PackRemoved { pack_id: String },
    /// Ein Issue, dem du folgst, hat sich geändert (§28.6): Status, Team-Antwort, „Erledigt in“ oder zusammengeführt.
    IssueUpdated(Box<IssueUpdate>),
    /// Erfolg freigeschaltet: Katalog-Eintrag (auch geheime jetzt mit Titel), Zeitpunkt, ggf. Belohnung.
    AchievementUnlocked { achievement: Box<Achievement>, at: Option<String>, reward: Option<Reward> },
    /// Die aktiven Events dieses Spielers haben sich geändert (§31, z. B. Halloween an/aus).
    /// `look` = davon die Events, deren Look der Spieler sehen soll (fehlt beim Server ⇒ = `events`).
    EventsChanged { events: Vec<String>, look: Vec<String> },
    /// Halloween 2026 (§36): Kürbis gefunden, angeklopft oder Abzeichen bekommen – voller Stand.
    HalloweenUpdated(Box<super::halloween::HalloweenState>),
    /// Weihnachten 2026 (§45): Türchen, Geschenk, Abzeichen oder Paket – voller Stand.
    ChristmasUpdated(Box<super::christmas::ChristmasState>),
    /// Creator-Programm (§35.7): eigenes Symbol/Umhang geprüft, Stufe geändert, entzogen, Antrag beantwortet …
    /// `action`: nur bei `team_changed` – was das Team im Team-Modus geändert hat (z. B. `code.create`).
    CreatorUpdated { kind: String, reason: Option<String>, tier: Option<String>, milestone: Option<String>, helper: Option<UserRef>, action: Option<String> },
    /// Der unterstützte Creator hat einen neuen Meilenstein erreicht (an alle Fans).
    CreatorMilestone { creator: UserRef, milestone: String },
    /// Einladung, Helfer eines Creators zu werden (§35.9).
    CreatorHelperInvite { creator: UserRef, rights: Vec<String> },
    /// Der Creator hat dich als Helfer entfernt.
    CreatorHelperRemoved { creator: Option<UserRef> },
    /// Partner-Programm (§44.8): eigener Partner geändert (Einlösen, Beenden) – neu laden.
    PartnerSupportChanged,
    /// An Partner-Mitglieder: Antrag entschieden, Kontingent geändert …
    PartnerUpdated { slug: String, kind: Option<String> },
    /// Fernbedienung (§33): geprüfter Befehl vom Handy an DIESEN PC (Signatur, Ziel und Argumente geprüft).
    RemoteCommand { command: Box<super::remote::RemoteCommand> },
    /// Ein Befehl wurde am PC abgeholt (`running`), ist fertig (`done`) oder gescheitert (`failed`).
    RemoteCommandUpdate {
        command_id: String,
        desktop_id: String,
        phone_id: String,
        command_type: String,
        state: String,
        error: Option<String>,
    },
    /// Neuer Stand eines PCs (Instanzen, Aufgaben, erlaubte Befehle).
    RemoteStatus { desktop_id: String, online: bool, status: Box<super::remote::RemoteStatus>, at: Option<String> },
    /// Handy und PC gekoppelt (`added`) oder getrennt (`removed`).
    RemotePairing {
        action: String,
        desktop_id: String,
        phone_id: String,
        desktop: Option<Box<super::remote::RemotePeer>>,
        phone: Option<Box<super::remote::RemotePeer>>,
    },
}

/// Inhalt von `issue_updated` (Felder liegen im JSON neben `type`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IssueUpdate {
    /// `status` | `team_comment` | `fixed` | `merged`
    pub change: String,
    pub issue: IssueRef,
    pub by: Option<UserRef>,
    pub status: String,
    pub fixed_in: Option<String>,
    pub merged_into: Option<IssueRef>,
    pub excerpt: Option<String>,
    pub at: Option<String>,
}

/// Issue in `issue_updated` (§28.6) – gesäubert, Link immer auf die eigene Website.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IssueRef {
    pub number: u64,
    pub title: String,
    /// `bug` | `feature` (fehlt bei `mergedInto`).
    pub kind: Option<String>,
    /// `launcher` | `client` | `website` (fehlt bei `mergedInto`).
    pub area: Option<String>,
    pub url: String,
}

#[derive(Deserialize)]
struct ApiIssueRef {
    number: u64,
    #[serde(default)]
    title: String,
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    area: Option<String>,
    #[serde(default)]
    url: Option<String>,
}

const ISSUE_STATUSES: [&str; 7] = ["open", "planned", "in_progress", "in_review", "done", "rejected", "duplicate"];

/// Link nur, wenn er genau auf `…/issues/<nr>` einer bekannten TRS-Adresse zeigt – sonst selbst gebaut.
fn clean_issue_ref(raw: ApiIssueRef, bases: &[&str], own: &str) -> Option<IssueRef> {
    if raw.number == 0 || raw.number > 1_000_000_000 {
        return None;
    }
    let path = format!("/issues/{}", raw.number);
    let url = raw
        .url
        .filter(|u| bases.iter().any(|b| b.starts_with("https://") && *u == format!("{b}{path}")))
        .unwrap_or_else(|| format!("{own}{path}"));
    let title = validate::text(raw.title.trim(), 120);
    Some(IssueRef {
        number: raw.number,
        title: if title.is_empty() { format!("#{}", raw.number) } else { title },
        kind: raw.kind.filter(|k| matches!(k.as_str(), "bug" | "feature")),
        area: raw.area.filter(|a| matches!(a.as_str(), "launcher" | "client" | "website")),
        url,
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct D {
    #[serde(default)]
    conversation_id: Option<String>,
    #[serde(default)]
    message: Option<ApiMessage>,
    #[serde(default)]
    message_id: Option<String>,
    #[serde(default)]
    reactions: Option<Vec<ChatReaction>>,
    #[serde(default)]
    uuid: Option<String>,
    #[serde(default)]
    typing: Option<bool>,
    #[serde(default)]
    expires_in_ms: Option<u32>,
    #[serde(default)]
    seq: Option<u64>,
    #[serde(default)]
    at: Option<String>,
    #[serde(default)]
    unread: Option<u32>,
    #[serde(default)]
    marked_unread: Option<bool>,
    #[serde(default)]
    read_seq: Option<u64>,
    #[serde(default)]
    muted: Option<bool>,
    #[serde(default)]
    muted_until: Option<String>,
    #[serde(default)]
    conversation: Option<ApiConversation>,
    #[serde(default)]
    reason: Option<String>,
    #[serde(default)]
    from: Option<UserRef>,
    #[serde(default)]
    friend: Option<UserRef>,
    #[serde(default)]
    presence: Option<PresenceView>,
    #[serde(default)]
    offer: Option<ApiOffer>,
    #[serde(default)]
    cape_id: Option<String>,
    #[serde(default)]
    by: Option<UserRef>,
    #[serde(default)]
    report: Option<LiveReport>,
    #[serde(default)]
    action: Option<String>,
    #[serde(default)]
    until: Option<String>,
    #[serde(default)]
    auto: Option<String>,
    #[serde(default)]
    settings: Option<PrivacySettings>,
    #[serde(default)]
    resumed: Option<bool>,
    #[serde(default)]
    room: Option<ApiRoom>,
    #[serde(default)]
    room_id: Option<String>,
    #[serde(default)]
    banned: Option<bool>,
    #[serde(default)]
    sanction: Option<serde_json::Value>,
    #[serde(default)]
    sanction_id: Option<u64>,
    #[serde(default)]
    appeal: Option<MyAppeal>,
    #[serde(default)]
    application: Option<serde_json::Value>,
    #[serde(default)]
    pack: Option<super::packs::ApiPack>,
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    sent_at: Option<String>,
    #[serde(default)]
    change: Option<String>,
    #[serde(default)]
    issue: Option<ApiIssueRef>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    fixed_in: Option<String>,
    #[serde(default)]
    merged_into: Option<ApiIssueRef>,
    #[serde(default)]
    excerpt: Option<String>,
    #[serde(default)]
    achievement: Option<serde_json::Value>,
    #[serde(default)]
    reward: Option<serde_json::Value>,
    #[serde(default)]
    events: Option<Vec<String>>,
    #[serde(default)]
    look: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct ApiOfferCape {
    #[serde(default)]
    name: String,
    #[serde(default)]
    id: String,
}

#[derive(Deserialize)]
struct ApiOffer {
    #[serde(default)]
    from: Option<UserRef>,
    #[serde(default)]
    cape: Option<ApiOfferCape>,
}

/// `report_update` trägt nur einen Teil von `MyReportView`.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LiveReport {
    id: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    reason: Option<String>,
    #[serde(default)]
    status: String,
    #[serde(default)]
    outcome: Option<String>,
    #[serde(default)]
    created_at: Option<String>,
    #[serde(default)]
    updated_at: Option<String>,
}

fn conv(id: Option<String>) -> Option<String> {
    id.filter(|c| conversation_id(c))
}

fn room(id: Option<String>) -> Option<String> {
    id.filter(|r| hosting::room_id(r))
}

fn time(t: Option<String>) -> Option<String> {
    t.map(|t| validate::text(&t, 40)).filter(|t| !t.is_empty())
}

/// Links in Pack-Ereignissen: nur zur echten API (ohne Launcher-Zustand).
fn live_pack(raw: super::packs::ApiPack) -> Option<Box<super::packs::SharedPack>> {
    raw.cleaned(&super::KNOWN_BASES, super::DEFAULT_BASE).map(|(p, ..)| Box::new(p))
}

/// Wandelt ein Ereignis der API in ein gesäubertes [`LiveEvent`]. Unbekannte
/// oder kaputte Ereignisse → `None` (neue Typen kommen dazu, §19).
pub fn decode(event: &str, data: &str) -> Option<LiveEvent> {
    // Fernbedienung (§33) hat eigene Felder (`status` ist dort ein Objekt).
    if event.starts_with("remote_") {
        return super::remote::decode_live(event, data);
    }
    // Creator-Programm (§35.7): eigene Felder (`kind`, `tier`, `milestone`).
    if event.starts_with("creator_") {
        return super::creator::decode_live(event, data);
    }
    if event.starts_with("partner_") {
        return super::partner::decode_live(event, data);
    }
    // Halloween (§36): Nutzlast = Stand von `GET /v1/me/halloween`.
    if event.starts_with("halloween_") {
        return super::halloween::decode_live(event, data);
    }
    if event.starts_with("christmas_") {
        return super::christmas::decode_live(event, data);
    }
    let d: D = serde_json::from_str(data).ok()?;
    let message = |d: D| -> Option<(String, Box<ChatMessage>)> {
        let c = conv(d.conversation_id)?;
        let m = d.message?.cleaned()?;
        (m.conversation_id == c).then(|| (c, Box::new(m)))
    };
    Some(match event {
        "resync" => LiveEvent::Resync {
            reason: d.reason.filter(|r| matches!(r.as_str(), "restart" | "gap" | "invalid")).unwrap_or_else(|| "gap".into()),
        },
        "chat_message" => {
            let (conversation_id, message) = message(d)?;
            LiveEvent::ChatMessage { conversation_id, message }
        }
        "chat_message_edited" => {
            let (conversation_id, message) = message(d)?;
            LiveEvent::ChatMessageEdited { conversation_id, message }
        }
        "chat_message_deleted" => {
            let (conversation_id, message) = message(d)?;
            LiveEvent::ChatMessageDeleted { conversation_id, message }
        }
        "chat_reactions" => LiveEvent::ChatReactions {
            conversation_id: conv(d.conversation_id)?,
            message_id: d.message_id.filter(|m| message_id(m))?,
            reactions: clean_reactions(d.reactions.unwrap_or_default()),
        },
        "chat_typing" => LiveEvent::ChatTyping {
            conversation_id: conv(d.conversation_id)?,
            uuid: validate::uuid(&d.uuid?)?,
            typing: d.typing.unwrap_or(false),
            expires_in_ms: d.expires_in_ms.unwrap_or(8000).clamp(1000, 30_000),
        },
        "chat_read" => LiveEvent::ChatRead {
            conversation_id: conv(d.conversation_id)?,
            uuid: validate::uuid(&d.uuid?)?,
            seq: d.seq?,
            at: time(d.at),
        },
        "chat_state" => LiveEvent::ChatState {
            conversation_id: conv(d.conversation_id)?,
            unread: d.unread.unwrap_or(0).min(100_000),
            marked_unread: d.marked_unread.unwrap_or(false),
            read_seq: d.read_seq.unwrap_or(0),
            muted: d.muted.unwrap_or(false),
            muted_until: time(d.muted_until),
        },
        "chat_conversation" => LiveEvent::ChatConversation { conversation: Box::new(d.conversation?.cleaned()?) },
        "chat_conversation_removed" => LiveEvent::ChatConversationRemoved {
            conversation_id: conv(d.conversation_id)?,
            reason: d.reason.filter(|r| matches!(r.as_str(), "left" | "removed" | "deleted")).unwrap_or_else(|| "removed".into()),
        },
        "chat_reload" => LiveEvent::ChatReload { conversation_id: conv(d.conversation_id)? },
        "friend_request" => LiveEvent::FriendRequest { from: clean_user(d.from?)? },
        "friend_request_cancelled" => LiveEvent::FriendRequestCancelled { uuid: validate::uuid(&d.uuid?)? },
        "friend_added" => LiveEvent::FriendAdded { friend: clean_user(d.friend?)? },
        "friend_removed" => LiveEvent::FriendRemoved { uuid: validate::uuid(&d.uuid?)? },
        "friends_changed" => LiveEvent::FriendsChanged,
        "presence" => LiveEvent::Presence { uuid: validate::uuid(&d.uuid?)?, presence: d.presence.and_then(PresenceView::cleaned) },
        "friend_online" => LiveEvent::FriendOnline {
            friend: clean_user(d.friend?)?,
            presence: d.presence.and_then(PresenceView::cleaned),
        },
        "cape_offer" => {
            let offer = d.offer?;
            LiveEvent::CapeOffer {
                from: offer.from.and_then(clean_user),
                cape: offer.cape.map(|c| validate::cape_name(&c.name, &c.id)).filter(|n| !n.is_empty()),
            }
        }
        "cape_offer_accepted" => LiveEvent::CapeOfferAccepted {
            cape_id: d.cape_id.filter(|c| validate::cape_id(c))?,
            by: d.by.and_then(clean_user),
        },
        "cape_share_removed" => LiveEvent::CapeShareRemoved { cape_id: d.cape_id.filter(|c| validate::cape_id(c))? },
        "report_update" => {
            let r = d.report?;
            let report = MyReport {
                id: r.id,
                kind: r.kind,
                reason: r.reason.unwrap_or_else(|| "other".into()),
                status: r.status,
                outcome: r.outcome,
                created_at: r.created_at,
                updated_at: r.updated_at,
            }
            .cleaned()?;
            LiveEvent::ReportUpdate { report: Box::new(report) }
        }
        "moderation" => LiveEvent::Moderation {
            action: d.action.filter(|a| matches!(a.as_str(), "warn" | "mute" | "unmute"))?,
            reason: d.reason.map(|r| super::chat::chat_text(&r, 200)).filter(|r| !r.is_empty()),
            until: time(d.until),
            auto: d.auto.filter(|a| matches!(a.as_str(), "reports" | "spam")),
        },
        "sanction_added" => LiveEvent::SanctionAdded { sanction: Box::new(MySanction::from_value(&d.sanction?)?) },
        "sanction_updated" => LiveEvent::SanctionUpdated { sanction: Box::new(MySanction::from_value(&d.sanction?)?) },
        "appeal_decided" => {
            let sanction = MySanction::from_value(&d.sanction?)?;
            let appeal = d.appeal?.cleaned()?;
            LiveEvent::AppealDecided { sanction_id: d.sanction_id.filter(|id| *id == sanction.id)?, appeal, sanction: Box::new(sanction) }
        }
        "application_updated" => {
            LiveEvent::ApplicationUpdated { application: Box::new(MyApplication::from_value(&d.application?)?) }
        }
        "settings" => LiveEvent::Settings { settings: d.settings? },
        // --- Welt-Hosting (§21.5). `hosting_signal` bleibt bewusst draußen: Verbindungs-
        // kandidaten (IP-Adressen) sind Sache des Spiels, nicht der Oberfläche.
        "hosting_invite" => LiveEvent::HostingInvite { room: Box::new(d.room?.cleaned()?), from: d.from.and_then(clean_user) },
        "hosting_invite_revoked" => LiveEvent::HostingInviteRevoked { room_id: room(d.room_id)? },
        "hosting_join_request" => {
            LiveEvent::HostingJoinRequest { room_id: room(d.room_id)?, from: clean_user(d.from?)? }
        }
        "hosting_join_accepted" => LiveEvent::HostingJoinAccepted { room: Box::new(d.room?.cleaned()?) },
        "hosting_join_declined" => LiveEvent::HostingJoinDeclined { room_id: room(d.room_id)? },
        "hosting_kicked" => LiveEvent::HostingKicked { room_id: room(d.room_id)?, banned: d.banned.unwrap_or(false) },
        "hosting_room" => LiveEvent::HostingRoom { room: Box::new(d.room?.cleaned()?) },
        "hosting_room_updated" => LiveEvent::HostingRoomUpdated { room: Box::new(d.room?.cleaned()?) },
        "hosting_room_closed" => LiveEvent::HostingRoomClosed {
            room_id: room(d.room_id)?,
            reason: d.reason.filter(|r| hosting::CLOSE_REASONS.contains(&r.as_str())).unwrap_or_else(|| "closed".into()),
        },
        "pack_shared" => LiveEvent::PackShared { pack: live_pack(d.pack?)?, from: clean_user(d.from?)?, sent_at: time(d.sent_at) },
        "pack_updated" => LiveEvent::PackUpdated { pack: live_pack(d.pack?)? },
        "pack_removed" => LiveEvent::PackRemoved { pack_id: d.pack_id.filter(|id| super::packs::pack_id(id))? },
        "issue_updated" => {
            let bases = &super::KNOWN_BASES;
            let own = super::DEFAULT_BASE;
            LiveEvent::IssueUpdated(Box::new(IssueUpdate {
                change: d.change.filter(|c| matches!(c.as_str(), "status" | "team_comment" | "fixed" | "merged"))?,
                issue: clean_issue_ref(d.issue?, bases, own)?,
                by: d.by.and_then(clean_user),
                status: d.status.filter(|s| ISSUE_STATUSES.contains(&s.as_str()))?,
                fixed_in: d.fixed_in.map(|v| validate::text(&v, 40)).filter(|v| !v.is_empty()),
                merged_into: d.merged_into.and_then(|m| clean_issue_ref(m, bases, own)),
                excerpt: d.excerpt.map(|e| super::chat::chat_text(&e, 160)).filter(|e| !e.is_empty()),
                at: time(d.at),
            }))
        }
        "achievement_unlocked" => {
            let achievement = Achievement::from_value(&d.achievement?)?;
            // Belohnung des Ereignisses, sonst die aus dem Katalog-Eintrag.
            let reward = Reward::from_value(d.reward).or_else(|| achievement.reward.clone());
            LiveEvent::AchievementUnlocked { achievement: Box::new(achievement), at: time(d.at), reward }
        }
        "events_changed" => {
            let events = super::events::clean_events(d.events?);
            let look = super::events::clean_look(&events, d.look);
            LiveEvent::EventsChanged { events, look }
        }
        _ => return None,
    })
}

// --- Zustand & Schleife ---------------------------------------------------------------

/// Zustand der Verbindung (`trs-live-status`).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveStatus {
    /// `off` (keine Einwilligung/kein Account), `connecting`, `live` oder `down`.
    pub state: &'static str,
    pub account: Option<String>,
    /// Nächster Versuch in … ms (nur bei `down`).
    pub retry_in_ms: Option<u64>,
}

/// Was an die Oberfläche geht.
#[derive(Debug, Clone, PartialEq)]
pub enum LiveOut {
    Status(LiveStatus),
    Event(LiveEvent),
    /// Nachgeholtes Ereignis, das schon als System-Benachrichtigung (Push) zu sehen war: Zustand übernehmen,
    /// aber keinen Hinweis in der App zeigen.
    Notified(LiveEvent),
}

/// So viele schon per Push gezeigte Ereignisse merkt sich der Kanal höchstens.
const MAX_NOTIFIED: usize = 500;

pub type LiveSink = Arc<dyn Fn(LiveOut) + Send + Sync>;
/// Empfänger für rohe `hosting_signal`-Daten (nur im Kern: lokale Server als Host).
pub type SignalHook = Arc<dyn Fn(&str) + Send + Sync>;

#[derive(Default)]
struct Inner {
    status: LiveStatus,
    last_ids: HashMap<String, String>,
    connected: HashSet<String>,
    sink: Option<LiveSink>,
    /// IDs der Ereignisse, die schon als Push-Benachrichtigung kamen (§33.5 `id` = Ereignis-ID).
    notified: HashSet<String>,
}

#[derive(Default)]
pub(crate) struct LiveState {
    notify: Notify,
    inner: StdMutex<Inner>,
    /// Handy-App im Hintergrund: Kanal zu, damit der Server Push-Nachrichten schickt (§33.6).
    paused: std::sync::atomic::AtomicBool,
    /// `hosting_signal` geht nie ans Webview – nur hierhin (falls gesetzt).
    signal_hook: StdMutex<Option<SignalHook>>,
}

impl LiveState {
    fn inner(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// Schleife wecken (Account-Wechsel, Einwilligung, „jetzt neu verbinden“).
    pub fn kick(&self) {
        self.notify.notify_one();
    }

    /// Diese Ereignisse kamen schon als Push-Benachrichtigung – nachgeholt nur still übernehmen.
    pub fn mark_notified(&self, ids: impl IntoIterator<Item = String>) {
        let mut inner = self.inner();
        for id in ids.into_iter().filter(|id| valid_event_id(id)) {
            if inner.notified.len() >= MAX_NOTIFIED {
                inner.notified.clear();
            }
            inner.notified.insert(id);
        }
    }

    fn take_notified(&self, id: Option<&str>) -> bool {
        id.is_some_and(|id| self.inner().notified.remove(id))
    }

    /// App im Hintergrund (`true`) bzw. wieder vorn (`false`).
    pub fn set_paused(&self, paused: bool) {
        if self.paused.swap(paused, std::sync::atomic::Ordering::SeqCst) != paused {
            self.kick();
        }
    }

    fn paused(&self) -> bool {
        self.paused.load(std::sync::atomic::Ordering::SeqCst)
    }

    pub fn set_sink(&self, sink: LiveSink) {
        self.inner().sink = Some(sink);
    }

    /// `hosting_signal` an den Kern weiterreichen (`None` = verwerfen).
    pub fn set_signal_hook(&self, hook: Option<SignalHook>) {
        *self.signal_hook.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = hook;
    }

    fn signal(&self, data: &str) {
        let hook = self.signal_hook.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone();
        if let Some(hook) = hook {
            hook(data);
        }
    }

    pub fn status(&self) -> LiveStatus {
        let s = self.inner().status.clone();
        if s.state.is_empty() { LiveStatus { state: "off", ..s } } else { s }
    }

    fn emit(&self, out: LiveOut) {
        let sink = self.inner().sink.clone();
        if let Some(sink) = sink {
            sink(out);
        }
    }

    fn set_status(&self, state: &'static str, account: Option<&str>, retry: Option<Duration>) {
        let next = LiveStatus {
            state,
            account: account.map(str::to_owned),
            retry_in_ms: retry.map(|d| d.as_millis().min(u128::from(u64::MAX)) as u64),
        };
        {
            let mut inner = self.inner();
            if inner.status == next {
                return;
            }
            inner.status = next.clone();
        }
        self.emit(LiveOut::Status(next));
    }

    fn last_id(&self, account: &str) -> Option<String> {
        self.inner().last_ids.get(account).cloned()
    }

    fn remember_id(&self, account: &str, id: &str) {
        if valid_event_id(id) {
            self.inner().last_ids.insert(account.to_owned(), id.to_owned());
        }
    }

    /// `true` beim ersten `hello` dieses Accounts seit dem Start.
    fn first_hello(&self, account: &str) -> bool {
        self.inner().connected.insert(account.to_owned())
    }
}

/// Liefert den aktiven Account (im Launcher: `AccountStore`).
pub trait ActiveAccount: Send + Sync {
    fn active(&self) -> BoxFuture<'_, Option<String>>;
}

/// Wie eine Verbindung endete.
enum Ended {
    /// Account/Einwilligung geändert → sofort neu.
    Switch,
    /// Fehler/Abbruch → nach Backoff (mindestens so lange).
    Retry { at_least: Duration, was_live: bool },
}

impl TrsApi {
    /// Zustand des Echtzeit-Kanals.
    pub fn live_status(&self) -> LiveStatus {
        self.live.status()
    }

    pub fn set_live_sink(&self, sink: LiveSink) {
        self.live.set_sink(sink);
    }

    /// Account, für den gerade verbunden sein sollte (`None` = aus).
    async fn live_target(&self, active: &dyn ActiveAccount) -> Option<String> {
        if self.live.paused() || !self.enabled().await {
            return None;
        }
        active.active().await
    }

    /// Hintergrund-Schleife – läuft, solange der Launcher läuft.
    pub(crate) async fn run_live(&self, sessions: &dyn SessionSource, active: &dyn ActiveAccount, cfg: &LiveConfig) {
        let mut failures = 0u32;
        loop {
            let Some(account) = self.live_target(active).await else {
                failures = 0;
                self.live.set_status("off", None, None);
                tokio::select! {
                    () = self.live.notify.notified() => {}
                    () = tokio::time::sleep(cfg.recheck) => {}
                }
                continue;
            };
            self.live.set_status("connecting", Some(&account), None);
            match self.live_session(sessions, active, &account, cfg).await {
                Ended::Switch => failures = 0,
                Ended::Retry { at_least, was_live } => {
                    failures = if was_live { 1 } else { failures.saturating_add(1) };
                    let wait = cfg.backoff(failures).max(at_least);
                    self.live.set_status("down", Some(&account), Some(wait));
                    tokio::select! {
                        () = self.live.notify.notified() => {}
                        () = tokio::time::sleep(wait) => {}
                    }
                }
            }
        }
    }

    /// Fehler beim Anmelden/Verbinden → wie lange mindestens warten.
    fn retry_after_error(e: &Error, cfg: &LiveConfig) -> Ended {
        let at_least = match e {
            Error::TrsApi { kind: "trs_banned", .. } => cfg.banned_wait,
            Error::TrsApi { kind: "trs_auth" | "trs_no_account", .. } => cfg.backoff(u32::MAX),
            _ => Duration::ZERO,
        };
        Ended::Retry { at_least, was_live: false }
    }

    async fn live_session(
        &self,
        sessions: &dyn SessionSource,
        active: &dyn ActiveAccount,
        account: &str,
        cfg: &LiveConfig,
    ) -> Ended {
        let mut relogged = false;
        // Handy: Stream dieses Push-Geräts – solange er offen ist, schickt der Server keine Push-Nachrichten.
        let mut push_device: Option<String>;
        let response = loop {
            let token = match self.store.token(account).await {
                Some(t) => t,
                None => {
                    relogged = true;
                    match self.login(sessions, account).await {
                        Ok(t) => t,
                        Err(Error::TrsApi { kind: "trs_disabled", .. }) => return Ended::Switch,
                        Err(e) => return Self::retry_after_error(&e, cfg),
                    }
                }
            };
            push_device = self.push_live_device(account).await;
            let url = match &push_device {
                Some(id) => format!("{}/v1/events/me?pushDevice={id}", self.base),
                None => format!("{}/v1/events/me", self.base),
            };
            let mut req = self
                .stream_http
                .get(url)
                .header("Accept", "text/event-stream")
                .header("Cache-Control", "no-cache")
                .bearer_auth(&token);
            if let Some(id) = self.live.last_id(account) {
                req = req.header("Last-Event-ID", id);
            }
            // Nach Standby kann die Verbindung halb offen sein – dann käme nie eine Antwort.
            let response = match tokio::time::timeout(cfg.ping_timeout, req.send()).await {
                Ok(Ok(r)) => r,
                Ok(Err(e)) => {
                    tracing::debug!("Echtzeit-Kanal nicht erreichbar: {e}");
                    return Ended::Retry { at_least: Duration::ZERO, was_live: false };
                }
                Err(_) => {
                    tracing::debug!("Echtzeit-Kanal: keine Antwort – neu verbinden");
                    return Ended::Retry { at_least: Duration::ZERO, was_live: false };
                }
            };
            let status = response.status().as_u16();
            match status {
                200..=299 => break response,
                401 if !relogged => {
                    let _ = self.store.take_token_if(account, &token).await;
                    relogged = true;
                }
                401 => {
                    let _ = self.store.take_token_if(account, &token).await;
                    return Ended::Retry { at_least: cfg.backoff(u32::MAX), was_live: false };
                }
                403 => return Ended::Retry { at_least: cfg.banned_wait, was_live: false },
                429 => {
                    let secs = response
                        .headers()
                        .get(reqwest::header::RETRY_AFTER)
                        .and_then(|v| v.to_str().ok())
                        .and_then(|v| v.trim().parse::<u64>().ok())
                        .unwrap_or(30)
                        .min(600);
                    return Ended::Retry { at_least: Duration::from_secs(secs), was_live: false };
                }
                _ => return Ended::Retry { at_least: Duration::ZERO, was_live: false },
            }
        };

        let mut stream = response.bytes_stream();
        let mut parser = SseParser { last_id: self.live.last_id(account), ..SseParser::default() };
        let mut was_live = false;
        let mut deadline = tokio::time::Instant::now() + cfg.ping_timeout;
        loop {
            tokio::select! {
                chunk = stream.next() => {
                    let Some(Ok(chunk)) = chunk else {
                        return Ended::Retry { at_least: Duration::ZERO, was_live };
                    };
                    deadline = tokio::time::Instant::now() + cfg.ping_timeout;
                    let Ok(frames) = parser.feed(&chunk) else {
                        tracing::warn!("Echtzeit-Kanal: zu großes Ereignis – neu verbinden");
                        return Ended::Retry { at_least: Duration::ZERO, was_live };
                    };
                    // Nur vollständige Ereignisse zählen – ein halb empfangenes käme sonst nie wieder.
                    if let Some(id) = frames.last().and_then(|f| f.id.as_deref()) {
                        self.live.remember_id(account, id);
                    }
                    for frame in frames {
                        if frame.event == "hello" {
                            was_live = true;
                            let resumed = serde_json::from_str::<D>(&frame.data).ok().and_then(|d| d.resumed).unwrap_or(false);
                            self.live.set_status("live", Some(account), None);
                            let first = self.live.first_hello(account);
                            self.live.emit(LiveOut::Event(LiveEvent::Hello { resumed, first }));
                        } else if frame.event == "remote_command" {
                            // Nur geprüfte Befehle an das eigene PC-Gerät erreichen die Oberfläche.
                            if let Some(command) = self.remote_verify(account, &frame.data).await {
                                self.live.emit(LiveOut::Event(LiveEvent::RemoteCommand { command: Box::new(command) }));
                            }
                        } else if frame.event == "hosting_signal" {
                            self.live.signal(&frame.data);
                        } else if let Some(event) = decode(&frame.event, &frame.data) {
                            if let LiveEvent::EventsChanged { events, look } = &event {
                                self.set_active_events(events, Some(look));
                            }
                            if self.live.take_notified(frame.id.as_deref()) {
                                self.live.emit(LiveOut::Notified(event));
                            } else {
                                self.live.emit(LiveOut::Event(event));
                            }
                        }
                    }
                }
                () = tokio::time::sleep_until(deadline) => {
                    tracing::debug!("Echtzeit-Kanal: kein Lebenszeichen – neu verbinden");
                    return Ended::Retry { at_least: Duration::ZERO, was_live };
                }
                () = self.live.notify.notified() => {
                    if self.live_target(active).await.as_deref() != Some(account) || self.push_live_device(account).await != push_device {
                        return Ended::Switch;
                    }
                }
                () = tokio::time::sleep(cfg.recheck) => {
                    if self.live_target(active).await.as_deref() != Some(account) {
                        return Ended::Switch;
                    }
                }
            }
        }
    }
}

impl ActiveAccount for crate::auth::AccountStore {
    fn active(&self) -> BoxFuture<'_, Option<String>> {
        Box::pin(async move { self.active_id().await.ok().flatten() })
    }
}

impl crate::Launcher {
    /// Echtzeit-Kanal im Hintergrund (ohne Einwilligung/Account passiert nichts).
    pub async fn run_trs_live(self: Arc<Self>) {
        tokio::time::sleep(Duration::from_secs(2)).await;
        self.trs.run_live(self.accounts(), self.accounts(), &LiveConfig::default()).await;
    }

    pub fn set_trs_live_sink(&self, sink: LiveSink) {
        self.trs.set_live_sink(sink);
    }

    pub fn trs_live_status(&self) -> LiveStatus {
        self.trs.live_status()
    }

    /// „Jetzt neu verbinden“ (z. B. nach dem Aufwachen aus dem Standby).
    pub fn trs_live_kick(&self) {
        self.trs.live.kick();
    }

    /// Handy: App im Hintergrund → Kanal schließen (Push übernimmt), wieder vorn → neu verbinden.
    pub fn trs_live_pause(&self, paused: bool) {
        self.trs.live.set_paused(paused);
    }

    /// Handy: Diese Ereignisse waren schon als Push-Benachrichtigung zu sehen (vor dem Wiederverbinden setzen).
    pub fn trs_live_mark_notified(&self, ids: Vec<String>) {
        self.trs.live.mark_notified(ids);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parser_handles_split_chunks_and_line_endings() {
        let mut p = SseParser::default();
        let text = "id: e.1\r\nevent: hello\r\ndata: {\"type\":\"hello\"}\r\n\r\n: kommentar\nevent: ping\ndata: {}\n\nid: e.2\nevent: chat\ndata: a\ndata: b\n\n";
        let mut frames = Vec::new();
        for chunk in text.as_bytes().chunks(3) {
            frames.extend(p.feed(chunk).unwrap());
        }
        assert_eq!(frames.len(), 3);
        assert_eq!(frames[0], SseFrame { event: "hello".into(), data: "{\"type\":\"hello\"}".into(), id: Some("e.1".into()) });
        assert_eq!(frames[1].id.as_deref(), Some("e.1"), "ohne eigene id gilt die letzte");
        assert_eq!(frames[1].event, "ping");
        assert_eq!(frames[2].data, "a\nb");
        assert_eq!(p.last_id.as_deref(), Some("e.2"));
    }

    #[test]
    fn parser_keeps_last_id_without_new_id_and_limits_lines() {
        let mut p = SseParser { last_id: Some("e.9".into()), ..Default::default() };
        let frames = p.feed(b"event: chat_typing\ndata: {}\n\n").unwrap();
        assert_eq!(frames.len(), 1);
        assert_eq!(p.last_id.as_deref(), Some("e.9"), "Tippen hat keine ID");
        let mut p = SseParser::default();
        let big = vec![b'x'; MAX_EVENT_BYTES + 1];
        assert_eq!(p.feed(&big), Err(SseOverflow));
        let mut p = SseParser::default();
        assert!(p.feed(b"data\n\n").unwrap()[0].data.is_empty(), "Feld ohne Doppelpunkt");
        assert!(p.feed(b"id: bad\0id\n").unwrap().is_empty());
        assert!(p.last_id.is_none(), "IDs mit NUL werden ignoriert");
    }

    #[test]
    fn event_ids_are_checked_before_they_go_back_as_header() {
        assert!(valid_event_id("mfz2k1a3b4c.1842"));
        assert!(!valid_event_id("a\r\nX-Evil: 1") && !valid_event_id("") && !valid_event_id(&"a".repeat(65)));
    }

    #[test]
    fn backoff_grows_and_caps() {
        let cfg = LiveConfig::default();
        let secs: Vec<u64> = (1..=8).map(|n| cfg.backoff(n).as_secs()).collect();
        assert_eq!(secs, [1, 2, 5, 10, 20, 30, 30, 30]);
        assert_eq!(cfg.backoff(0).as_secs(), 1);
    }

    fn msg(conv: &str) -> serde_json::Value {
        json!({ "id": "m0a1b2c3d4e5f60718293", "conversationId": conv, "seq": 7, "kind": "text",
            "sender": { "uuid": "b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "name": "Bob" }, "text": "Hi\u{202E}",
            "attachments": [], "reactions": [], "createdAt": "2026-09-26T10:00:00.000Z", "deleted": false, "hidden": false })
    }

    #[test]
    fn sanction_events_are_decoded() {
        let sanction = json!({ "id": 7, "kind": "chat_mute", "reasonCode": "spam", "reason": "Links\u{202E}",
            "startsAt": "2026-09-26T10:00:00.000Z", "endsAt": "2026-09-27T10:00:00.000Z", "status": "active",
            "liftedAt": null, "appeal": null, "appealable": true });
        let added = decode("sanction_added", &json!({ "type": "sanction_added", "sanction": sanction }).to_string()).unwrap();
        let out = serde_json::to_value(&added).unwrap();
        assert_eq!(out["type"], "sanction_added");
        assert_eq!(out["sanction"]["kind"], "chat_mute");
        assert_eq!(out["sanction"]["reason"], "Links");
        assert!(decode("sanction_updated", &json!({ "sanction": { "id": 7, "kind": "nuke", "status": "active", "reasonCode": "x" } }).to_string()).is_none());
        let mut decided = sanction.clone();
        decided["status"] = json!("lifted");
        decided["appeal"] = json!({ "id": 3, "status": "lifted", "createdAt": "x", "decidedAt": "y", "response": "Ok, aufgehoben." });
        let ev = decode("appeal_decided", &json!({ "sanctionId": 7, "appeal": decided["appeal"], "sanction": decided }).to_string()).unwrap();
        let out = serde_json::to_value(&ev).unwrap();
        assert_eq!(out["type"], "appeal_decided");
        assert_eq!(out["sanctionId"], 7);
        assert_eq!(out["appeal"]["response"], "Ok, aufgehoben.");
        // Falsche Zuordnung → verworfen.
        assert!(decode("appeal_decided", &json!({ "sanctionId": 8, "appeal": decided["appeal"], "sanction": decided }).to_string()).is_none());
    }

    #[test]
    fn application_events_are_decoded() {
        let application = json!({ "id": "a0123456789abcdef", "job": { "id": "moderator", "title": { "en": "Moderator" }, "open": true },
            "status": "accepted", "response": "Willkommen\u{202E} im Team!", "createdAt": "2026-09-27T08:00:00.000Z",
            "updatedAt": "2026-09-27T09:00:00.000Z", "decidedAt": "2026-09-27T09:00:00.000Z", "canWithdraw": true });
        let ev = decode("application_updated", &json!({ "type": "application_updated", "application": application }).to_string()).unwrap();
        let out = serde_json::to_value(&ev).unwrap();
        assert_eq!(out["type"], "application_updated");
        assert_eq!(out["application"]["status"], "accepted");
        assert_eq!(out["application"]["job"]["title"]["en"], "Moderator");
        assert_eq!(out["application"]["canWithdraw"], false, "entschieden");
        assert_eq!(out["application"]["response"], "Willkommen im Team!");
        let mut bad = application.clone();
        bad["status"] = json!("hired");
        assert!(decode("application_updated", &json!({ "application": bad }).to_string()).is_none());
        assert!(decode("application_updated", "{}").is_none());
    }

    #[test]
    fn events_are_decoded_and_cleaned() {
        let c = "c1f0e2d3c4b5a6978899a";
        let ev = decode("chat_message", &json!({ "type": "chat_message", "conversationId": c, "message": msg(c) }).to_string()).unwrap();
        let LiveEvent::ChatMessage { message, .. } = &ev else { panic!("{ev:?}") };
        assert_eq!(message.text.as_deref(), Some("Hi"));
        let out = serde_json::to_value(&ev).unwrap();
        assert_eq!(out["type"], "chat_message");
        assert_eq!(out["conversationId"], c);

        // Nachricht aus einer anderen Unterhaltung als angegeben → verworfen.
        assert!(decode("chat_message", &json!({ "conversationId": c, "message": msg("c0000000000000000000a") }).to_string()).is_none());

        let typing = decode("chat_typing", &json!({ "conversationId": c, "uuid": "B0B0B0B0B0B0B0B0B0B0B0B0B0B0B0B0", "typing": true, "expiresInMs": 8000 }).to_string()).unwrap();
        assert_eq!(serde_json::to_value(&typing).unwrap(), json!({ "type": "chat_typing", "conversationId": c, "uuid": "b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "typing": true, "expiresInMs": 8000 }));

        let presence = decode("presence", &json!({ "uuid": "b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "presence": { "state": "in-game", "game": { "version": "1.21.1", "loader": "evil", "server": "x y" } } }).to_string()).unwrap();
        let LiveEvent::Presence { presence: Some(p), .. } = presence else { panic!() };
        assert_eq!(p.game.as_ref().unwrap().loader, "vanilla");
        assert!(p.game.unwrap().server.is_none());

        assert_eq!(decode("friends_changed", "{}"), Some(LiveEvent::FriendsChanged));
        assert!(decode("brand_new_event", "{}").is_none(), "unbekannte Typen ignorieren");
        assert!(decode("chat_reload", "{\"conversationId\":\"../x\"}").is_none());
        assert!(decode("moderation", "{\"action\":\"nuke\"}").is_none());
        let m = decode("moderation", "{\"action\":\"mute\",\"reason\":null,\"until\":null,\"auto\":\"spam\"}").unwrap();
        assert_eq!(serde_json::to_value(&m).unwrap()["auto"], "spam");
        let r = decode("report_update", "{\"report\":{\"id\":\"r0123456789abcdef\",\"kind\":\"message\",\"status\":\"resolved\",\"outcome\":\"actioned\",\"updatedAt\":\"x\"}}").unwrap();
        assert!(matches!(r, LiveEvent::ReportUpdate { .. }));
        let s = decode("settings", &json!({ "settings": { "showBadge": true, "showCapeToOthers": true, "presenceVisibility": "friends", "shareServer": false } }).to_string()).unwrap();
        let LiveEvent::Settings { settings } = s else { panic!() };
        assert!(settings.chat_read_receipts, "fehlende Chat-Schalter = an");
        let offer = decode("cape_offer", &json!({ "offer": { "cape": { "id": "u0123456789abcdef0123", "name": "Blitz" }, "from": { "uuid": "b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "name": "Bob" } } }).to_string()).unwrap();
        assert_eq!(serde_json::to_value(&offer).unwrap()["cape"], "Blitz");
    }

    fn room_view() -> serde_json::Value {
        json!({ "id": "h0123456789abcdef0123", "name": "Insel", "host": { "uuid": "75c1a6f3112240abbdb57b9d21c64232", "name": "Theredstonee" },
                "mcVersion": "1.21.11", "loader": "fabric", "maxPlayers": 4, "gameMode": "survival", "pvp": true, "cheats": false,
                "open": true, "players": 2, "createdAt": "2026-09-26T10:00:00Z", "myState": "invited" })
    }

    #[test]
    fn hosting_events_are_decoded() {
        let bob = json!({ "uuid": "b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "name": "Bob" });
        let invite = decode("hosting_invite", &json!({ "room": room_view(), "from": bob }).to_string()).unwrap();
        let out = serde_json::to_value(&invite).unwrap();
        assert_eq!(out["type"], "hosting_invite");
        assert_eq!(out["room"]["myState"], "invited");
        assert_eq!(out["room"]["mcVersion"], "1.21.11");
        assert_eq!(out["from"]["name"], "Bob");
        assert!(out["room"]["code"].is_null(), "Gäste sehen den Code nicht");

        let accepted = decode("hosting_join_accepted", &json!({ "room": room_view() }).to_string()).unwrap();
        assert_eq!(serde_json::to_value(&accepted).unwrap()["type"], "hosting_join_accepted");
        let closed = decode("hosting_room_closed", "{\"roomId\":\"h0123456789abcdef0123\",\"reason\":\"exploded\"}").unwrap();
        assert_eq!(serde_json::to_value(&closed).unwrap(), json!({ "type": "hosting_room_closed", "roomId": "h0123456789abcdef0123", "reason": "closed" }));
        let kicked = decode("hosting_kicked", "{\"roomId\":\"h0123456789abcdef0123\",\"banned\":true}").unwrap();
        assert_eq!(kicked, LiveEvent::HostingKicked { room_id: "h0123456789abcdef0123".into(), banned: true });
        let request = decode("hosting_join_request", &json!({ "roomId": "h0123456789abcdef0123", "from": bob }).to_string()).unwrap();
        assert!(matches!(request, LiveEvent::HostingJoinRequest { .. }));

        assert!(decode("hosting_join_declined", "{\"roomId\":\"../x\"}").is_none());
        assert!(decode("hosting_invite", "{\"room\":{\"id\":\"h0123456789abcdef0123\"}}").is_none(), "Raum ohne Host/Version");
        let signal = json!({ "roomId": "h0123456789abcdef0123", "from": "b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "kind": "offer", "data": "{\"ip\":\"203.0.113.9\"}" });
        assert!(decode("hosting_signal", &signal.to_string()).is_none(), "Signale (IP-Adressen) gehen nie ans Webview");
    }

    #[test]
    fn issue_events_are_cleaned_and_only_link_to_the_own_site() {
        let by = json!({ "uuid": "0123456789abcdef0123456789abcdef", "name": "Sup" });
        let ev = json!({
            "type": "issue_updated", "change": "fixed",
            "issue": { "number": 57, "title": "Crash\u{202e} on start", "type": "bug", "area": "launcher", "status": "done", "url": "https://trs-launcher.theredstonee.de/issues/57" },
            "by": by, "status": "done", "fixedIn": "0.13.0", "mergedInto": null, "excerpt": null, "at": "2026-09-28T10:00:00.000Z",
        });
        let LiveEvent::IssueUpdated(u) = decode("issue_updated", &ev.to_string()).unwrap() else { panic!("falsches Ereignis") };
        let IssueUpdate { change, issue, by, status, fixed_in, merged_into, .. } = *u;
        assert_eq!((change.as_str(), status.as_str(), fixed_in.as_deref()), ("fixed", "done", Some("0.13.0")));
        assert_eq!(issue.url, "https://trs-launcher.theredstonee.de/issues/57");
        assert_eq!(issue.title, "Crash on start", "Bidi-Zeichen raus");
        assert_eq!((issue.kind.as_deref(), issue.area.as_deref()), (Some("bug"), Some("launcher")));
        assert_eq!(by.unwrap().name, "Sup");
        assert!(merged_into.is_none());

        // Fremde Adresse → eigener Link; zusammengeführt mit Ziel.
        let evil = json!({
            "change": "merged", "status": "duplicate",
            "issue": { "number": 3, "title": "x", "url": "https://evil.example/issues/3" },
            "mergedInto": { "number": 1, "title": "Main", "url": "javascript:alert(1)" },
        });
        let LiveEvent::IssueUpdated(u) = decode("issue_updated", &evil.to_string()).unwrap() else { panic!() };
        let IssueUpdate { issue, merged_into, .. } = *u;
        assert_eq!(issue.url, "https://trs-launcher.theredstonee.de/issues/3");
        assert_eq!(merged_into.unwrap().url, "https://trs-launcher.theredstonee.de/issues/1");

        let out = serde_json::to_value(decode("issue_updated", &ev.to_string()).unwrap()).unwrap();
        assert_eq!(out["type"], "issue_updated");
        assert_eq!(out["issue"]["kind"], "bug");
        assert_eq!(out["fixedIn"], "0.13.0");

        for bad in [
            json!({ "change": "hacked", "status": "done", "issue": { "number": 1 } }),
            json!({ "change": "status", "status": "burning", "issue": { "number": 1 } }),
            json!({ "change": "status", "status": "open", "issue": { "number": 0 } }),
            json!({ "change": "status", "status": "open" }),
        ] {
            assert!(decode("issue_updated", &bad.to_string()).is_none(), "{bad}");
        }
    }

    #[test]
    fn events_changed_carries_the_look_list() {
        // Neuer Server: `look` ohne gesperrte Events, nur Teilmenge von `events`.
        let ev = decode("events_changed", r#"{"events":["halloween","xmas"],"look":["xmas","ghost","Bad"]}"#).unwrap();
        assert_eq!(ev, LiveEvent::EventsChanged { events: vec!["halloween".into(), "xmas".into()], look: vec!["xmas".into()] });
        let out = serde_json::to_value(&ev).unwrap();
        assert_eq!(out, json!({ "type": "events_changed", "events": ["halloween", "xmas"], "look": ["xmas"] }));
        // Team-Sperre: Look leer, Features bleiben.
        let blocked = decode("events_changed", r#"{"events":["halloween"],"look":[]}"#).unwrap();
        assert_eq!(blocked, LiveEvent::EventsChanged { events: vec!["halloween".into()], look: vec![] });
        // Älterer Server ohne `look`: Look = Events.
        let old = decode("events_changed", r#"{"events":["halloween"]}"#).unwrap();
        assert_eq!(old, LiveEvent::EventsChanged { events: vec!["halloween".into()], look: vec!["halloween".into()] });
    }

    #[test]
    fn achievement_events_are_cleaned() {
        let ev = json!({
            "type": "achievement_unlocked", "at": "2026-09-28T21:00:00.000Z",
            "achievement": { "id": "night_owl", "category": "secret", "secret": true, "icon": "moon", "points": 25,
                "rarity": "epic", "goal": null,
                "title": { "en": "Night owl", "de": "Nacht\u{202e}eule" }, "description": { "en": "Start a game after midnight" },
                "reward": { "kind": "cape", "id": "owl", "name": "Owl cape" } },
            "reward": { "kind": "cape", "id": "owl", "name": "Eulen-Umhang" },
        });
        // So schickt es die API (§31.6): Belohnung nur mit Art und ID.
        let plain = json!({ "achievement": { "id": "secret_02", "category": "secret", "secret": true, "hidden": false,
            "title": { "en": "Owl", "de": "Eule", "es": "Búho" }, "icon": "moon", "points": 20, "order": 31 },
            "at": "2026-09-28T03:00:00.000Z", "reward": { "kind": "cosmetic", "id": "secret-crown" } });
        let LiveEvent::AchievementUnlocked { achievement, reward, .. } = decode("achievement_unlocked", &plain.to_string()).unwrap() else {
            panic!()
        };
        assert!(!achievement.hidden && achievement.title.is_some());
        assert_eq!(reward.map(|r| (r.id, r.name)), Some(("secret-crown".to_owned(), None)));
        let LiveEvent::AchievementUnlocked { achievement, at, reward } = decode("achievement_unlocked", &ev.to_string()).unwrap()
        else {
            panic!("falsches Ereignis")
        };
        assert_eq!(achievement.id, "night_owl");
        assert_eq!(achievement.title.as_ref().unwrap().de.as_deref(), Some("Nachteule"), "Bidi-Zeichen raus");
        assert_eq!((achievement.points, achievement.rarity.as_str()), (25, "epic"));
        assert_eq!(at.as_deref(), Some("2026-09-28T21:00:00.000Z"));
        assert_eq!(reward.unwrap().name.as_deref(), Some("Eulen-Umhang"));

        let out = serde_json::to_value(decode("achievement_unlocked", &ev.to_string()).unwrap()).unwrap();
        assert_eq!(out["type"], "achievement_unlocked");
        assert_eq!(out["achievement"]["title"]["en"], "Night owl");
        assert_eq!(out["reward"]["kind"], "cape");

        // Ohne eigene Belohnung → die aus dem Katalog; kaputte Belohnung fällt weg.
        let mut no_reward = ev.clone();
        no_reward["reward"] = json!(null);
        let LiveEvent::AchievementUnlocked { reward, .. } = decode("achievement_unlocked", &no_reward.to_string()).unwrap() else {
            panic!()
        };
        assert_eq!(reward.unwrap().id, "owl");
        let mut evil = ev.clone();
        evil["reward"] = json!({ "kind": "money", "id": "x", "name": "y" });
        evil["achievement"]["reward"] = json!({ "kind": "cape", "id": "../x", "name": "y" });
        let LiveEvent::AchievementUnlocked { reward, .. } = decode("achievement_unlocked", &evil.to_string()).unwrap() else {
            panic!()
        };
        assert!(reward.is_none());

        for bad in [json!({}), json!({ "achievement": { "id": "../x" } }), json!({ "achievement": "x" })] {
            assert!(decode("achievement_unlocked", &bad.to_string()).is_none(), "{bad}");
        }
    }
}
