//! Anbindung an die TRS API (`trs-launcher.theredstonee.de`, früher nur
//! `api.theredstonee.de` – beide Adressen bleiben gültig; Vertrag: `api/API.md`).
//!
//! - **Anmeldung je Minecraft-Account** wie bei einem Minecraft-Server:
//!   `challenge` → Mojang `join` mit dem Minecraft-Token des Accounts →
//!   `verify` → Bearer-Token. Der Token liegt DPAPI-verschlüsselt in
//!   `<daten>/trs-api.json` und erreicht nie das Webview.
//! - Bei `401` wird genau einmal neu angemeldet, `429` respektiert
//!   `Retry-After`, Netzwerkfehler werden zu `trs_offline` (die Oberfläche
//!   zeigt dann still „offline“ statt Fehlermeldungen).
//! - **Einwilligung:** Solange der Nutzer nicht zugestimmt hat (oder
//!   abgelehnt hat), geht keine einzige Anfrage an die API.
//! - **Präsenz:** Der Launcher meldet alle 60 s `online` – aber nur, solange
//!   kein Spiel dieses Accounts läuft. Während eines Spiels meldet der
//!   TRS Client im Spiel selbst `in-game` (mit Server, falls geteilt); nach
//!   dem Spielende übernimmt der Launcher sofort wieder. Der Launcher gibt
//!   seinen Token nie an das Spiel weiter, der Mod meldet sich selbst an.

pub mod access;
pub mod achievements;
pub mod minigames;
pub mod applications;
pub mod cape_import;
pub mod cape_video;
pub mod chat;
pub mod christmas;
pub mod craftinghosting;
pub mod craftinghosting_backups;
pub mod craftinghosting_files;
pub mod craftinghosting_mods_upload;
pub mod craftinghosting_world;
pub mod craftinghosting_worlds;
pub mod creator;
pub mod creator_pet;
pub mod creator_stats;
pub mod events;
pub mod featured;
pub mod halloween;
mod head_cosmetics;
pub mod hosting;
pub mod moderation;
pub mod packs;
pub mod live;
pub mod media;
mod ops;
pub mod partner;
pub mod png;
mod presence;
pub mod push;
pub mod remote;
pub mod sanctions;
pub mod share;
pub mod store;
pub mod sync;
pub mod team;
mod texture;
pub mod types;
pub mod validate;
pub mod web_login;

use std::sync::Arc;
use std::time::Duration;

use futures::future::BoxFuture;
use reqwest::Method;
use serde::de::DeserializeOwned;

use crate::auth::AccountStore;
use crate::launch::Session;
use crate::paths::Paths;
use crate::error::Msg;
use crate::{Error, Result, USER_AGENT};
pub use presence::{PRESENCE_INTERVAL, PresenceGame};
use presence::PresenceState;
pub(crate) use ops::encode_query;
pub use store::Consent;
use store::Store;
use types::{ApiChallenge, ApiMe, ApiVerify};

/// Adresse der TRS API (dort liegt auch die Website).
pub const DEFAULT_BASE: &str = "https://trs-launcher.theredstonee.de";
/// Bisherige Adresse – bleibt parallel erreichbar. Umhang-URLs mit diesem Host
/// (z. B. aus älteren Antworten oder Caches) gelten weiter als vertrauenswürdig.
pub const LEGACY_BASE: &str = "https://api.theredstonee.de";
/// Anmeldeseite der Website (Microsoft §24.1 oder TRS Launcher §29, Bestätigung in `web_login`).
pub const WEBSITE_LOGIN_URL: &str = "https://trs-launcher.theredstonee.de/login";
/// Alle Adressen, unter denen die echte TRS API läuft.
pub const KNOWN_BASES: [&str; 2] = [DEFAULT_BASE, LEGACY_BASE];
pub const MOJANG_SESSION: &str = "https://sessionserver.mojang.com";
pub const MOJANG_API: &str = "https://api.mojang.com";

/// Größte JSON-Antwort, die angenommen wird.
const MAX_JSON_BYTES: usize = 4 * 1024 * 1024;
/// Kurze `429`-Wartezeiten wartet der Kern selbst ab (einmal), längere gehen als Fehler raus.
const MAX_INLINE_RETRY: Duration = Duration::from_secs(3);

/// Liefert die Minecraft-Sitzung eines Accounts (für den Mojang-Join).
pub trait SessionSource: Send + Sync {
    fn session<'a>(&'a self, account: &'a str, force_refresh: bool) -> BoxFuture<'a, Result<Option<Session>>>;
}

impl SessionSource for AccountStore {
    fn session<'a>(&'a self, account: &'a str, force_refresh: bool) -> BoxFuture<'a, Result<Option<Session>>> {
        Box::pin(self.session_for(account, force_refresh))
    }
}

/// Anfrage-Body.
#[derive(Debug, Clone)]
pub(crate) enum Body {
    Empty,
    Json(serde_json::Value),
    Png(Vec<u8>),
    /// Rohes Bild (Chat-Upload) mit seinem Typ.
    Image(&'static str, Vec<u8>),
    /// Rohe Bytes (Chunk eines Modpacks), ohne JSON.
    Raw(Vec<u8>),
}

/// Eine Anfrage an die API (Pfad ab `/v1/...`, Query schon kodiert angehängt).
#[derive(Debug, Clone)]
pub(crate) struct Req {
    pub method: Method,
    pub path: String,
    pub body: Body,
    /// Größte angenommene Antwort (JSON: [`MAX_JSON_BYTES`], Bilder mehr).
    pub limit: usize,
    /// Eigene Zeitgrenze statt der üblichen 20 s (große Uploads/Downloads, z. B. Modpacks).
    pub timeout: Option<Duration>,
    /// Zusätzliche Header (z. B. `X-Chunk-Sha256`, `Range`).
    pub extra_headers: Vec<(String, String)>,
}

impl Req {
    pub fn get(path: impl Into<String>) -> Self {
        Self { method: Method::GET, path: path.into(), body: Body::Empty, limit: MAX_JSON_BYTES, timeout: None, extra_headers: Vec::new() }
    }
    pub fn post(path: impl Into<String>, body: serde_json::Value) -> Self {
        Self { method: Method::POST, path: path.into(), body: Body::Json(body), limit: MAX_JSON_BYTES, timeout: None, extra_headers: Vec::new() }
    }
    pub fn post_empty(path: impl Into<String>) -> Self {
        Self { method: Method::POST, path: path.into(), body: Body::Empty, limit: MAX_JSON_BYTES, timeout: None, extra_headers: Vec::new() }
    }
    pub fn put(path: impl Into<String>, body: serde_json::Value) -> Self {
        Self { method: Method::PUT, path: path.into(), body: Body::Json(body), limit: MAX_JSON_BYTES, timeout: None, extra_headers: Vec::new() }
    }
    pub fn patch(path: impl Into<String>, body: serde_json::Value) -> Self {
        Self { method: Method::PATCH, path: path.into(), body: Body::Json(body), limit: MAX_JSON_BYTES, timeout: None, extra_headers: Vec::new() }
    }
    pub fn delete(path: impl Into<String>) -> Self {
        Self { method: Method::DELETE, path: path.into(), body: Body::Empty, limit: MAX_JSON_BYTES, timeout: None, extra_headers: Vec::new() }
    }
    /// Beliebiger Body mit eigener Grenze für die Antwort.
    pub fn with(method: Method, path: impl Into<String>, body: Body, limit: usize) -> Self {
        Self { method, path: path.into(), body, limit, timeout: None, extra_headers: Vec::new() }
    }
    /// Längere Zeitgrenze für diese Anfrage.
    pub fn timeout(mut self, timeout: Duration) -> Self {
        self.timeout = Some(timeout);
        self
    }
    /// Ein zusätzlicher Header. Ungültige Werte scheitern erst beim Senden.
    pub fn header(mut self, name: impl Into<String>, value: impl Into<String>) -> Self {
        self.extra_headers.push((name.into(), value.into()));
        self
    }
}

/// Warum eine Anfrage scheiterte (vor der Übersetzung in [`Error`]).
#[derive(Debug)]
pub(crate) enum Failure {
    Network,
    Api {
        status: u16,
        code: String,
        retry_after: Option<u64>,
        current: Option<serde_json::Value>,
        /// Strafe (und ggf. Einspruch-Token) bei `sanctioned`/`chat_muted`/`banned` (§22).
        detail: Option<Box<sanctions::SanctionDetail>>,
        /// Fehlendes Recht bei `missing_permission` (§24.2).
        permission: Option<String>,
        /// Weitere Angaben aus `error.details` (z. B. `cooldownUntil`).
        params: Box<[(&'static str, String)]>,
    },
}

impl Failure {
    fn into_error(self) -> Error {
        match self {
            Self::Network => offline(),
            Self::Api { status, code, retry_after, detail, permission, params, .. } => {
                let error = match api_error(status, &code, retry_after) {
                    Error::TrsApi { kind, code, mut msg } if !params.is_empty() => {
                        msg.params.extend(params.into_vec());
                        Error::TrsApi { kind, code, msg }
                    }
                    other => other,
                };
                let error = match (error, permission) {
                    (Error::TrsApi { kind, code, mut msg }, Some(permission)) => {
                        msg.params.push(("permission", permission));
                        Error::TrsApi { kind, code, msg }
                    }
                    (error, _) => error,
                };
                match (error, detail.and_then(|d| d.sanction)) {
                    (Error::TrsApi { kind, code, msg }, Some(sanction)) => {
                        Error::TrsApi { kind, code, msg: sanctions::with_sanction(msg, &sanction) }
                    }
                    (error, _) => error,
                }
            }
        }
    }
}

/// Ergebnis einer Anfrage, bei der der Server einen neueren Stand melden darf
/// (`409 stale` mit `error.current`, „letzter Schreiber gewinnt“).
#[derive(Debug)]
pub(crate) enum Outcome {
    Done(Vec<u8>),
    Stale(serde_json::Value),
}

pub(crate) fn offline() -> Error {
    trs_error("trs_offline", "", crate::msg!("trs.offline", "Der TRS-Server ist gerade nicht erreichbar."))
}

pub(crate) fn disabled() -> Error {
    trs_error(
        "trs_disabled",
        "",
        crate::msg!("trs.disabled", "Die TRS-Dienste sind ausgeschaltet (Einstellungen → Datenschutz)."),
    )
}

pub(crate) fn no_account() -> Error {
    trs_error(
        "trs_no_account",
        "",
        crate::msg!("trs.noAccount", "Bitte melde dich zuerst unter „Accounts“ mit deinem Minecraft-Konto an."),
    )
}

pub(crate) fn bad_response() -> Error {
    trs_error("trs_api", "bad_response", crate::msg!("trs.badResponse", "Die TRS API hat unerwartet geantwortet."))
}

fn auth_failed(msg: Msg) -> Error {
    trs_error("trs_auth", "", msg)
}

fn trs_error(kind: &'static str, code: &str, msg: Msg) -> Error {
    Error::TrsApi { kind, code: code.to_owned(), msg }
}

/// API-Fehler → stabiler `kind` + Meldung mit Übersetzungs-Code.
pub(crate) fn api_error(status: u16, code: &str, retry_after: Option<u64>) -> Error {
    let (kind, msg): (&'static str, Msg) = match (status, code) {
        (_, "banned") => ("trs_banned", crate::msg!("trs.banned", "Dein Konto ist für die TRS-Dienste gesperrt.")),
        (429, _) => (
            "trs_rate_limited",
            crate::msg!(
                "trs.rateLimited",
                "Zu viele Anfragen – bitte in {seconds} s erneut versuchen.",
                seconds = retry_after.unwrap_or(60).max(1)
            ),
        ),
        (401, "not_joined") => (
            "trs_auth",
            crate::msg!("trs.notJoined", "Mojang hat die Anmeldung nicht bestätigt – bitte später erneut versuchen."),
        ),
        (401, "invalid_challenge") => (
            "trs_auth",
            crate::msg!("trs.challengeExpired", "Die Anmeldung hat zu lange gedauert – bitte erneut versuchen."),
        ),
        (401, _) => {
            ("trs_auth", crate::msg!("trs.sessionExpired", "Die TRS-Anmeldung ist abgelaufen – bitte erneut versuchen."))
        }
        (403, "forbidden") => ("trs_forbidden", crate::msg!("trs.forbidden", "Dafür fehlen dir die Rechte.")),
        // Anmeldung per Launcher-Code gibt es nicht mehr (§24.1) – Hinweis auf die Website.
        (_, "web_login_removed") => (
            "trs_api",
            crate::msg!(
                "trsApi.web_login_removed",
                "Die Anmeldung per Launcher-Code gibt es nicht mehr – melde dich auf der Website mit Microsoft an: {url}",
                url = WEBSITE_LOGIN_URL
            ),
        ),
        // Welt-Hosting ohne Relay auf dem Server (503) ist kein „offline“.
        (_, "hosting_unavailable") => ("trs_api", message_for(code)),
        // Server ohne VAPID-Schlüssel (§33.2): nur Abholen geht.
        (_, "push_unavailable") => ("trs_api", message_for(code)),
        // Empfohlene Modpacks: CurseForge fehlt auf dem Server bzw. Modrinth/CurseForge antwortet nicht – kein „offline“.
        (_, "curseforge_unavailable" | "upstream_failed") => ("trs_api", message_for(code)),
        // CraftingHosting nicht eingerichtet, in Wartung oder nicht erreichbar – der TRS-Server selbst läuft.
        (_, "craftinghosting_unavailable" | "craftinghosting_maintenance" | "craftinghosting_upstream" | "dns_unavailable" | "feature_unavailable" | "hosting_maintenance") => {
            ("trs_api", message_for(code))
        }
        (500..=599, _) => ("trs_offline", crate::msg!("trs.offline", "Der TRS-Server ist gerade nicht erreichbar.")),
        (_, code) => ("trs_api", message_for(code)),
    };
    trs_error(kind, code, msg)
}

fn message_for(code: &str) -> Msg {
    use crate::msg;
    match code {
        "cape_not_found" => msg!("trsApi.cape_not_found", "Diesen Umhang gibt es nicht (mehr)."),
        "cape_locked" => msg!("trsApi.cape_locked", "Dieser Umhang ist für dich noch nicht freigeschaltet."),
        "invalid_code" => msg!("trsApi.invalid_code", "Dieser Code ist ungültig."),
        "code_expired" => msg!("trsApi.code_expired", "Dieser Code ist abgelaufen."),
        "code_used_up" => msg!("trsApi.code_used_up", "Dieser Code wurde bereits zu oft eingelöst."),
        "player_not_found" => msg!(
            "trsApi.player_not_found",
            "Spieler nicht gefunden – er muss den TRS Launcher schon einmal benutzt haben."
        ),
        "cannot_target_self" => msg!("trsApi.cannot_target_self", "Das bist du selbst."),
        "blocked" => msg!("trsApi.blocked", "Du hast diesen Spieler blockiert – entsperre ihn zuerst."),
        "already_friends" => msg!("trsApi.already_friends", "Ihr seid schon befreundet."),
        "already_requested" => msg!("trsApi.already_requested", "Du hast diesem Spieler schon eine Anfrage geschickt."),
        "too_many_requests" => msg!("trsApi.too_many_requests", "Du hast zu viele offene Anfragen (höchstens 50)."),
        "target_inbox_full" => msg!("trsApi.target_inbox_full", "Dieser Spieler hat zu viele offene Anfragen."),
        "friend_limit" => msg!("trsApi.friend_limit", "Deine Freundesliste ist voll (höchstens 200)."),
        "target_friend_limit" => msg!("trsApi.target_friend_limit", "Die Freundesliste dieses Spielers ist voll."),
        "request_not_found" => msg!("trsApi.request_not_found", "Diese Anfrage gibt es nicht mehr."),
        "friend_not_found" => msg!("trsApi.friend_not_found", "Ihr seid nicht (mehr) befreundet."),
        "block_not_found" => msg!("trsApi.block_not_found", "Dieser Spieler ist nicht blockiert."),
        "invalid_png" => msg!("trsApi.invalid_png", "Die Datei ist kein gültiges PNG-Bild."),
        "animated_png" => msg!("trsApi.animated_png", "Animierte PNGs sind für eigene Umhänge nicht erlaubt."),
        "invalid_dimensions" => {
            msg!("trsApi.invalid_dimensions", "Das Bild hat nicht die richtige Größe für einen Umhang.")
        }
        "empty_cape" => msg!("trsApi.empty_cape", "Der Umhang ist komplett durchsichtig."),
        "frame_time_required" => {
            msg!("trsApi.frame_time_required", "Animierte Umhänge brauchen ein Bildtempo.")
        }
        "too_many_pending" => {
            msg!("trsApi.too_many_pending", "Du hast schon 3 Umhänge in Prüfung – warte auf die Freigabe.")
        }
        "upload_limit" => msg!("trsApi.upload_limit", "Du hast schon 10 eigene Umhänge."),
        "duplicate_cape" => msg!("trsApi.duplicate_cape", "Diesen Umhang hast du schon hochgeladen."),
        "payload_too_large" => msg!("trsApi.payload_too_large", "Die Datei ist zu groß."),
        "unsupported_media_type" => msg!("trsApi.unsupported_media_type", "Dieses Dateiformat wird nicht unterstützt."),
        "user_not_found" => msg!("trsApi.user_not_found", "Dieser Spieler hat die TRS-Dienste noch nie benutzt."),
        "builtin_cape" => msg!("trsApi.builtin_cape", "Standard-Umhänge können nicht gelöscht werden."),
        "cape_is_free" => msg!("trsApi.cape_is_free", "Für freie Umhänge braucht es keinen Code."),
        "grant_not_found" => msg!("trsApi.grant_not_found", "Dieser Spieler hat den Umhang nicht."),
        "cannot_ban_admin" => msg!("trsApi.cannot_ban_admin", "Admins können nicht gesperrt werden."),
        "not_banned" => msg!("trsApi.not_banned", "Dieser Spieler ist nicht gesperrt."),
        "cape_not_approved" => {
            msg!("trsApi.cape_not_approved", "Teilen geht erst, wenn das Team den Umhang freigegeben hat.")
        }
        "cape_not_shareable" => msg!("trsApi.cape_not_shareable", "Nur eigene hochgeladene Umhänge können geteilt werden."),
        "already_shared" => msg!("trsApi.already_shared", "Dieser Spieler hat den Umhang schon oder ein Angebot dafür."),
        "share_limit" => msg!("trsApi.share_limit", "Dieser Umhang ist schon mit 20 Spielern geteilt."),
        "offer_inbox_full" => msg!("trsApi.offer_inbox_full", "Dieser Spieler hat zu viele offene Umhang-Angebote."),
        "offer_not_found" => msg!("trsApi.offer_not_found", "Dieses Angebot gibt es nicht mehr."),
        "holder_not_found" => msg!("trsApi.holder_not_found", "Dieser Spieler hat den Umhang nicht (mehr) von dir."),
        // --- Chat (§18) ---
        "not_friends" => msg!("trsApi.not_friends", "Ihr seid nicht (mehr) befreundet."),
        "chat_muted" => msg!("trsApi.chat_muted", "Du bist im Chat gerade stummgeschaltet."),
        "sanctioned" => msg!("trsApi.sanctioned", "Das ist für dein Konto wegen einer Strafe gerade gesperrt."),
        "conversation_not_found" => msg!("trsApi.conversation_not_found", "Diese Unterhaltung gibt es nicht (mehr)."),
        "message_not_found" => msg!("trsApi.message_not_found", "Diese Nachricht gibt es nicht (mehr)."),
        "attachment_not_found" => msg!("trsApi.attachment_not_found", "Dieses Bild gibt es nicht (mehr)."),
        "message_too_long" => msg!("trsApi.message_too_long", "Die Nachricht ist zu lang (höchstens 2000 Zeichen)."),
        "empty_message" => msg!("trsApi.empty_message", "Die Nachricht ist leer."),
        "too_many_attachments" => msg!("trsApi.too_many_attachments", "Höchstens 10 Bilder je Nachricht."),
        "links_not_allowed" => msg!(
            "trsApi.links_not_allowed",
            "In dieser Gruppe dürfen nur der Besitzer und Spieler, die mit allen befreundet sind, Links und Einladungen senden."
        ),
        "message_blocked" => msg!("trsApi.message_blocked", "Die Nachricht enthält ein gesperrtes Wort."),
        "spam_detected" => msg!("trsApi.spam_detected", "Das sieht nach Spam aus – bitte nicht dieselbe Nachricht mehrfach senden."),
        "not_sender" => msg!("trsApi.not_sender", "Das geht nur bei eigenen Nachrichten."),
        "message_deleted" => msg!("trsApi.message_deleted", "Die Nachricht wurde gelöscht."),
        "not_owner" => msg!("trsApi.not_owner", "Das darf nur der Besitzer der Gruppe."),
        "group_full" => msg!("trsApi.group_full", "Die Gruppe ist voll (höchstens 25 Mitglieder)."),
        "group_limit" => msg!("trsApi.group_limit", "Du bist schon in zu vielen Gruppen."),
        "target_group_limit" => msg!("trsApi.target_group_limit", "Ein Spieler ist schon in zu vielen Gruppen."),
        "invalid_name" => msg!("trsApi.invalid_name", "Gruppenname: 1 bis 32 Zeichen."),
        "member_not_found" => msg!("trsApi.member_not_found", "Dieser Spieler ist nicht in der Gruppe."),
        "nonce_reused" => msg!("trsApi.nonce_reused", "Die Nachricht konnte nicht gesendet werden – bitte erneut versuchen."),
        "invalid_until" => msg!("trsApi.invalid_until", "Dieser Zeitpunkt liegt in der Vergangenheit."),
        "invalid_cursor" => msg!("trsApi.invalid_cursor", "Die Liste hat sich geändert – bitte neu laden."),
        "image_too_large" => msg!("trsApi.image_too_large", "Das Bild ist zu groß (höchstens 8192 Pixel je Seite)."),
        "animated_image" => msg!("trsApi.animated_image", "Animierte Bilder können nicht gesendet werden."),
        "invalid_image" => msg!("trsApi.invalid_image", "Das Bild ist beschädigt."),
        "too_many_pending_attachments" => {
            msg!("trsApi.too_many_pending_attachments", "Zu viele Bilder warten aufs Senden – schick erst die vorigen ab.")
        }
        "storage_quota" => msg!("trsApi.storage_quota", "Dein Speicher für Chat-Bilder ist voll – lösch ein paar alte Bilder."),
        "storage_full" => msg!("trsApi.storage_full", "Der TRS-Server nimmt gerade keine Bilder an – bitte später erneut versuchen."),
        // --- Meldungen und Moderation (§20) ---
        "already_reported" => msg!("trsApi.already_reported", "Das hast du schon gemeldet – wir schauen es uns an."),
        "too_many_open_reports" => msg!("trsApi.too_many_open_reports", "Du hast schon viele offene Meldungen – warte auf die Prüfung."),
        "not_reportable" => msg!("trsApi.not_reportable", "Das kann nicht gemeldet werden."),
        "report_resolved" => msg!("trsApi.report_resolved", "Diese Meldung ist schon erledigt."),
        "report_not_found" => msg!("trsApi.report_not_found", "Diese Meldung gibt es nicht (mehr)."),
        "no_message" => msg!("trsApi.no_message", "Zu dieser Meldung gehört keine Nachricht."),
        "no_target" => msg!("trsApi.no_target", "Zu dieser Meldung gehört kein Spieler."),
        "cannot_moderate_admin" => msg!("trsApi.cannot_moderate_admin", "Admins können nicht stummgeschaltet werden."),
        "not_muted" => msg!("trsApi.not_muted", "Dieser Spieler ist nicht stummgeschaltet."),
        "invalid_word" => msg!("trsApi.invalid_word", "Wort: 2 bis 48 Buchstaben oder Ziffern."),
        "word_exists" => msg!("trsApi.word_exists", "Dieses Wort steht schon im Filter."),
        "word_not_found" => msg!("trsApi.word_not_found", "Dieses Wort steht nicht (mehr) im Filter."),
        // --- Welt-Hosting (§21) ---
        "room_not_found" => msg!("trsApi.room_not_found", "Diese Welt gibt es nicht (mehr) oder du kannst sie nicht sehen."),
        "banned_from_world" => msg!("trsApi.banned_from_world", "Du bist aus dieser Welt verbannt."),
        "world_closed" => msg!("trsApi.world_closed", "Diese Welt nimmt gerade keine neuen Anfragen an."),
        "room_full" => msg!("trsApi.room_full", "Diese Welt ist voll."),
        "cannot_join_own_world" => msg!("trsApi.cannot_join_own_world", "Das ist deine eigene Welt."),
        "not_accepted" => msg!("trsApi.not_accepted", "Der Host hat dich (noch) nicht in die Welt gelassen."),
        "hosting_unavailable" => {
            msg!("trsApi.hosting_unavailable", "Welt-Hosting ist auf dem TRS-Server gerade nicht verfügbar.")
        }
        // --- Moderation v2 (§22) ---
        "sanction_not_found" => msg!("trsApi.sanction_not_found", "Diese Strafe gibt es nicht (mehr)."),
        "sanction_not_active" => msg!("trsApi.sanction_not_active", "Diese Strafe ist nicht mehr aktiv."),
        "appeal_exists" => msg!("trsApi.appeal_exists", "Gegen diese Strafe hast du schon Einspruch eingelegt."),
        "appeal_not_found" => msg!("trsApi.appeal_not_found", "Diesen Einspruch gibt es nicht (mehr)."),
        "appeal_decided" => msg!("trsApi.appeal_decided", "Über diesen Einspruch wurde schon entschieden."),
        "own_sanction" => msg!("trsApi.own_sanction", "Über Einsprüche gegen eigene Strafen entscheidet jemand anderes."),
        "admin_only" => msg!("trsApi.admin_only", "Das dürfen nur Admins."),
        "duration_not_allowed" => msg!("trsApi.duration_not_allowed", "Diese Dauer darfst du nicht vergeben."),
        "cannot_moderate_staff" => msg!("trsApi.cannot_moderate_staff", "Team-Mitglieder kannst du nicht bestrafen."),
        "invalid_duration" => msg!("trsApi.invalid_duration", "Das Ende muss in der Zukunft liegen – zum Beenden „Aufheben“ nutzen."),
        "no_change" => msg!("trsApi.no_change", "Das ist schon das aktuelle Ende."),
        "role_locked" => msg!("trsApi.role_locked", "Diese Rolle ist fest eingestellt und lässt sich hier nicht ändern."),
        "cannot_change_self" => msg!("trsApi.cannot_change_self", "Deine eigene Rolle kannst du nicht ändern."),
        "event_inactive" => msg!("trsApi.event_inactive", "Dieses Event läuft für dich gerade nicht."),
        "role_not_found" => msg!("trsApi.role_not_found", "Dieser Spieler hat keine Team-Rolle."),
        "note_not_found" => msg!("trsApi.note_not_found", "Diese Notiz gibt es nicht (mehr)."),
        "bulk_too_large" => msg!("trsApi.bulk_too_large", "Höchstens 50 Einträge auf einmal."),
        // --- Rollen, Rechte, Bewerbungen (§24) ---
        "missing_permission" => msg!("trsApi.missing_permission", "Deiner Rolle fehlt dafür ein Recht."),
        "rank_too_low" => msg!("trsApi.rank_too_low", "Dafür ist dein Rang im Team zu niedrig."),
        "application_closed" => msg!("trsApi.application_closed", "Diese Bewerbung ist schon abgeschlossen."),
        "application_not_found" => msg!("trsApi.application_not_found", "Diese Bewerbung gibt es nicht (mehr)."),
        "push_unavailable" => msg!("trsApi.push_unavailable", "Der TRS-Server kann gerade keine Push-Benachrichtigungen senden."),
        "too_many_devices" => msg!("trsApi.too_many_devices", "Für dein Konto sind schon 10 Geräte für Benachrichtigungen angemeldet – entferne zuerst eins."),
        "endpoint_invalid" | "endpoint_not_allowed" | "endpoint_unresolvable" => msg!(
            "trsApi.endpoint_not_allowed",
            "Die Adresse deines Push-Dienstes wird nicht angenommen – wähle in der Verteiler-App einen öffentlichen Server."
        ),
        "invalid_keys" => msg!("trsApi.invalid_keys", "Die Schlüssel für Benachrichtigungen sind ungültig – bitte erneut einschalten."),
        "device_not_found" => msg!("trsApi.device_not_found", "Dieses Gerät ist nicht (mehr) angemeldet."),
        // --- Creator-Programm (§35) ---
        "creator_code_not_found" => msg!("trsApi.creator_code_not_found", "Diesen Creator-Code gibt es nicht."),
        "creator_code_expired" => msg!("trsApi.creator_code_expired", "Dieser Creator-Code ist abgelaufen oder aufgebraucht."),
        "creator_blocked" => msg!("trsApi.creator_blocked", "Du hast diesen Creator blockiert – hebe die Blockierung zuerst auf."),
        "creator_supported" => msg!(
            "trsApi.creator_supported",
            "Du unterstützt diesen Creator gerade – erst „Nicht mehr unterstützen“, dann blockieren."
        ),
        "creator_inactive" => msg!("trsApi.creator_inactive", "Dein Creator-Status ist gerade nicht aktiv."),
        "creator_tier" => msg!("trsApi.creator_tier", "Das gibt es erst in einer höheren Creator-Stufe."),
        "creator_code_limit" => msg!("trsApi.creator_code_limit", "Du hast schon so viele Zusatz-Codes, wie deine Stufe erlaubt."),
        "creator_code_taken" => msg!("trsApi.creator_code_taken", "Diesen Code gibt es schon – bitte einen anderen wählen."),
        "invalid_symbol" => msg!("trsApi.invalid_symbol", "Das Fan-Symbol passt nicht: quadratisch, 16×16 bis 64×64, als PNG."),
        "creator_symbol_frames" => msg!("trsApi.creator_symbol_frames", "Animierte Fan-Symbole gibt es erst ab der Stufe Partner."),
        "creator_request_open" => msg!("trsApi.creator_request_open", "Du hast schon einen offenen Antrag dieser Art."),
        "already_creator" => msg!("trsApi.already_creator", "Dieser Spieler ist schon Creator."),
        "not_your_pack" => msg!("trsApi.not_your_pack", "Das ist nicht dein Modpack."),
        "creator_helper_limit" => msg!("trsApi.creator_helper_limit", "Du hast schon so viele Helfer, wie deine Stufe erlaubt."),
        "creator_helper_exists" => msg!("trsApi.creator_helper_exists", "Dieser Spieler ist schon dein Helfer oder eingeladen."),
        "creator_helper_right" => msg!("trsApi.creator_helper_right", "Dafür hat dir der Creator kein Recht gegeben."),
        "creator_self" => msg!("trsApi.creator_self", "Das ist dein eigener Creator-Code."),
        "creator_not_found" => msg!("trsApi.creator_not_found", "Diesen Creator gibt es nicht (mehr)."),
        "creator_team_forbidden" => {
            msg!("trsApi.creator_team_forbidden", "Das darf nur der Creator selbst – auch im Team-Modus nicht.")
        }
        "pack_not_found" => msg!("trsApi.pack_not_found", "Dieses Modpack gibt es nicht (mehr)."),
        "helper_not_found" => msg!("trsApi.helper_not_found", "Dieser Spieler ist (nicht mehr) Helfer."),
        "helper_invite_not_found" => msg!("trsApi.helper_invite_not_found", "Diese Einladung gibt es nicht mehr."),
        // --- Creator-Haustiere (§35) ---
        "creator_no_pet" | "creator_pet_missing" => {
            msg!("trsApi.creator_no_pet", "Du hast noch kein eigenes Haustier – wünsch dir zuerst eins vom Team.")
        }
        "limit_reached" | "creator_pet_limit" => msg!(
            "trsApi.limit_reached",
            "Das Monatslimit für Haustier-Codes reicht dafür nicht mehr – weniger Codes oder Einlösungen wählen oder bis nächsten Monat warten."
        ),
        "creator_pet_unavailable" => msg!("trsApi.creator_pet_unavailable", "Dein Haustier ist gerade nicht verfügbar – frag beim Team nach."),
        "creator_pet_owned" => msg!("trsApi.creator_pet_owned", "Du hast schon ein eigenes Haustier."),
        "request_closed" => msg!("trsApi.request_closed", "Das Team arbeitet schon an diesem Wunsch – er lässt sich nicht mehr ändern."),
        "code_not_found" => msg!("trsApi.code_not_found", "Diesen Code gibt es nicht (mehr)."),
        // --- Partner (§44) ---
        "partner_code_used" => msg!("trsApi.partner_code_used", "Dieser Einmal-Code wurde schon eingelöst oder gesperrt."),
        "partner_not_found" => msg!("trsApi.partner_not_found", "Diesen Partner gibt es nicht (mehr)."),
        // --- Halloween (§36) ---
        "pumpkin_unknown" => msg!("trsApi.pumpkin_unknown", "Diesen Kürbis gibt es nicht."),
        "trick_used" => msg!("trsApi.trick_used", "Heute hast du schon angeklopft – morgen wieder!"),
        "sticker_locked" => msg!("trsApi.sticker_locked", "Diesen Sticker hast du noch nicht."),
        "wings_chosen" => msg!("trsApi.wings_chosen", "Du hast deine Halloween-Flügel schon gewählt."),
        "hunt_incomplete" => msg!("trsApi.hunt_incomplete", "Erst alle 13 Kürbisse finden – dann darfst du Flügel wählen."),
        // --- Weihnachten (§45) ---
        "door_early" => msg!("trsApi.door_early", "Dieses Türchen öffnet sich erst an seinem Tag."),
        "door_opened" => msg!("trsApi.door_opened", "Dieses Türchen hast du schon geöffnet."),
        "door_unknown" => msg!("trsApi.door_unknown", "Dieses Türchen gibt es nicht."),
        "gift_unknown" => msg!("trsApi.gift_unknown", "Dieses Geschenk gibt es nicht."),
        "present_invalid" => msg!("trsApi.present_invalid", "Dieses Teil lässt sich nicht verschenken."),
        "invalid_recipient" => msg!("trsApi.invalid_recipient", "Du kannst dir nicht selbst etwas schenken."),
        "not_transferable" => msg!("trsApi.not_transferable", "Dieses Teil lässt sich nicht verschenken."),
        "not_owned" => msg!("trsApi.not_owned", "Dieses Teil hast du nicht."),
        "recipient_owns" => msg!("trsApi.recipient_owns", "Dein Freund hat dieses Teil schon."),
        "inbox_full" => msg!("trsApi.inbox_full", "Dein Freund hat schon zu viele ungeöffnete Pakete."),
        "present_not_found" => msg!("trsApi.present_not_found", "Dieses Paket gibt es nicht (mehr)."),
        "too_early" => msg!("trsApi.too_early", "Auspacken geht erst ab dem 24. Dezember."),
        "already_opened" => msg!("trsApi.already_opened", "Dieses Paket ist schon ausgepackt."),
        "item_unavailable" => msg!("trsApi.item_unavailable", "Dieses Teil ist gerade nicht verfügbar."),
        // --- Empfohlene Modpacks (Team, featured.manage) ---
        "invalid_link" => msg!("trsApi.invalid_link", "Das ist kein gültiger Link zu einem Modrinth- oder CurseForge-Projekt."),
        "project_not_found" => msg!("trsApi.project_not_found", "Dieses Projekt gibt es auf Modrinth bzw. CurseForge nicht."),
        "not_a_modpack" => msg!("trsApi.not_a_modpack", "Das Projekt ist kein Modpack."),
        "already_featured" => msg!("trsApi.already_featured", "Dieses Modpack ist schon empfohlen."),
        "curseforge_unavailable" => msg!("trsApi.curseforge_unavailable", "CurseForge ist auf dem TRS-Server gerade nicht verfügbar."),
        "upstream_failed" => msg!("trsApi.upstream_failed", "Modrinth bzw. CurseForge antwortet gerade nicht – bitte später erneut versuchen."),
        "invalid_window" => msg!("trsApi.invalid_window", "Der Zeitraum passt nicht: Das Ende muss nach dem Beginn liegen."),
        "invalid_order" => msg!("trsApi.invalid_order", "Die Reihenfolge passt nicht – bitte die Liste neu laden."),
        // --- CraftingHosting (§43) ---
        "craftinghosting_unavailable" => {
            msg!("trsApi.craftinghosting_unavailable", "Kostenlose Server sind auf dem TRS-Server gerade nicht verfügbar.")
        }
        "craftinghosting_maintenance" => {
            msg!("trsApi.craftinghosting_maintenance", "CraftingHosting wird gerade gewartet – versuch es später noch einmal.")
        }
        "craftinghosting_upstream" => {
            msg!("trsApi.craftinghosting_upstream", "CraftingHosting antwortet gerade nicht – versuch es gleich noch einmal.")
        }
        "craftinghosting_full" => msg!("trsApi.craftinghosting_full", "Gerade sind alle kostenlosen Server-Plätze belegt."),
        "no_server" => msg!("trsApi.no_server", "Du hast (noch) keinen Server."),
        "server_exists" => msg!("trsApi.server_exists", "Du hast schon einen Server."),
        "server_installing" => msg!("trsApi.server_installing", "Dein Server wird noch eingerichtet – einen Moment."),
        "eula_required" => msg!("trsApi.eula_required", "Vor dem ersten Start musst du die Minecraft-EULA akzeptieren."),
        "cooldown" => msg!("trsApi.cooldown", "Dein Server macht gerade eine Pflichtpause – starte ihn später wieder."),
        "not_running" => msg!("trsApi.not_running", "Dein Server läuft gerade nicht."),
        "server_failed" => msg!("trsApi.server_failed", "Beim Einrichten deines Servers ist etwas schiefgegangen."),
        "server_suspended" => msg!("trsApi.server_suspended", "Dein Server wurde von CraftingHosting gesperrt."),
        "server_type_unavailable" => msg!("trsApi.server_type_unavailable", "Diesen Servertyp gibt es gerade nicht."),
        "version_unavailable" => msg!("trsApi.version_unavailable", "Diese Version gibt es für den Servertyp gerade nicht."),
        "invalid_path" => msg!("trsApi.invalid_path", "Diesen Pfad nimmt der Server nicht an."),
        "file_rejected" => msg!("trsApi.file_rejected", "CraftingHosting hat die Datei abgelehnt."),
        "file_not_found" => msg!("trsApi.file_not_found", "Die Datei gibt es auf dem Server nicht (mehr)."),
        "file_not_text" => msg!("trsApi.file_not_text", "Das ist keine Textdatei – sie lässt sich hier nicht bearbeiten."),
        "file_too_large" => msg!("trsApi.file_too_large", "Die Datei ist zu groß für den Editor (höchstens 1 MB)."),
        "file_protected" => msg!("trsApi.file_protected", "Diese Datei verwaltet TRS – sie lässt sich nicht ändern oder löschen."),
        "property_locked" => msg!("trsApi.property_locked", "Diese Einstellung ist fest vorgegeben und lässt sich nicht ändern."),
        "mods_unsupported" => msg!("trsApi.mods_unsupported", "Dieser Servertyp kann keine Mods oder Plugins laden."),
        "server_running" => msg!("trsApi.server_running", "Stoppe den Server zuerst – das geht nur, solange er aus ist."),
        "invalid_subdomain" => msg!("trsApi.invalid_subdomain", "Diese Adresse geht nicht – 3 bis 24 Zeichen aus a–z, 0–9 und -."),
        "subdomain_taken" => msg!("trsApi.subdomain_taken", "Diese Adresse ist schon vergeben – nimm eine andere."),
        "subdomain_reserved" => msg!("trsApi.subdomain_reserved", "Diese Adresse ist reserviert – nimm eine andere."),
        "dns_unavailable" => msg!("trsApi.dns_unavailable", "Eigene Adressen sind auf dem TRS-Server gerade nicht verfügbar."),
        "feature_unavailable" => msg!("trsApi.feature_unavailable", "Das ist noch nicht verfügbar – es kommt bald."),
        "hosting_maintenance" => msg!("trsApi.hosting_maintenance", "Das Hosting wird gerade gewartet – versuch es später noch einmal."),
        "server_blocked" => msg!("trsApi.server_blocked", "Dein Server wurde vom TRS-Team gesperrt."),
        "feature_disabled" => msg!("trsApi.feature_disabled", "Diese Funktion ist gerade abgeschaltet."),
        "invalid_request" | "invalid_json" => msg!("trsApi.invalid_request", "Die Anfrage war ungültig."),
        "not_found" => msg!("trsApi.not_found", "Nicht gefunden."),
        _ => msg!("trsApi.rejected", "Die TRS API hat die Anfrage abgelehnt."),
    }
}

/// Client der TRS API. Hält Einwilligung, Tokens und den Präsenz-Zustand.
pub struct TrsApi {
    http: reqwest::Client,
    base: String,
    session_base: String,
    mojang_api: String,
    paths: Paths,
    store: Store,
    /// Es läuft höchstens eine Anmeldung gleichzeitig.
    login_lock: tokio::sync::Mutex<()>,
    pub(crate) presence: Arc<PresenceState>,
    /// Takt und Status der TRS-Synchronisation (siehe [`sync`]).
    pub(crate) sync: Arc<sync::SyncState>,
    pub(crate) sync_store: sync::SyncStore,
    /// Chat-Bilder: Zwischenspeicher, eigene Dateien, Favoriten.
    pub(crate) media: media::MediaState,
    /// Echtzeit-Kanal `GET /v1/events/me` (siehe [`live`]).
    pub(crate) live: Arc<live::LiveState>,
    /// HTTP-Client ohne Gesamt-Timeout für den Echtzeit-Kanal.
    stream_http: reqwest::Client,
    /// Einspruch-Tokens gesperrter Konten (§22.3, nur im Speicher).
    pub(crate) appeal_tokens: sanctions::AppealTokens,
    /// Wartende Meldungen für die Erfolge (nur im Speicher).
    pub(crate) achievements: achievements::ReportQueue,
    /// Adressen der v2-Kopf-Kosmetik aus dem letzten Katalog (für die 3D-Vorschau).
    head_sources: std::sync::Mutex<std::collections::HashMap<String, head_cosmetics::V2Source>>,
    /// IDs der Gefolge-Begleiter in `head_sources` (nicht im Katalog, bleiben beim Neuladen erhalten).
    extra_ids: std::sync::Mutex<Vec<String>>,
    /// Aktive Events des Spielers (aus `GET /v1/me` und `events_changed`, §31) – nur im Speicher.
    events: std::sync::Mutex<Vec<String>>,
    /// Davon die Events, deren Look (Design & Effekte) der Spieler sehen soll (`eventLook`/`look`,
    /// ohne Team-Sperre). `None` = älterer Server ohne Feld – dann gilt `events`.
    look: std::sync::Mutex<Option<Vec<String>>>,
    /// PC-Fernbedienung: Geräte-Zugang je Konto (§33).
    pub(crate) remote: remote::RemoteStore,
    /// Push-Benachrichtigungen der Handy-Apps: Schalter und angemeldetes Gerät je Konto (§33).
    pub(crate) push: push::PushStore,
    /// Laufende Sitzung beim Partner-Hosting (Heartbeat).
    pub(crate) craftinghosting: Arc<craftinghosting::SessionState>,
}

impl TrsApi {
    /// Events, die für den Spieler zuletzt als aktiv gemeldet wurden.
    pub(crate) fn active_events(&self) -> Vec<String> {
        self.events.lock().map(|e| e.clone()).unwrap_or_default()
    }

    /// Aktive Events, deren Look der Spieler sehen darf (Team-Sperre schon abgezogen).
    /// Fehlte die Liste beim Server (älterer Stand), gilt `events`. Immer Teilmenge von `events`.
    pub(crate) fn look_events(&self) -> Vec<String> {
        let events = self.active_events();
        let look = self.look.lock().map(|l| l.clone()).unwrap_or_default();
        match look {
            Some(look) => events.into_iter().filter(|e| look.contains(e)).collect(),
            None => events,
        }
    }

    /// Merkt sich die aktiven Events und – falls der Server sie schickt – die Look-Liste.
    pub(crate) fn set_active_events(&self, events: &[String], look: Option<&[String]>) {
        if let Ok(mut e) = self.events.lock() {
            e.clone_from(&events.to_vec());
        }
        if let Ok(mut l) = self.look.lock() {
            *l = look.map(<[String]>::to_vec);
        }
    }

    pub fn new(paths: Paths) -> Result<Self> {
        // Debug-Builds dürfen gegen eine lokale API testen.
        let base = std::env::var("TRS_API_BASE")
            .ok()
            .filter(|b| cfg!(debug_assertions) && (b.starts_with("http://127.0.0.1:") || b.starts_with("https://")))
            .unwrap_or_else(|| DEFAULT_BASE.to_owned());
        Self::with_endpoints(paths, &base, MOJANG_SESSION, MOJANG_API)
    }

    /// Wie [`Self::new`], mit eigenen Endpunkten (Tests).
    pub fn with_endpoints(paths: Paths, base: &str, session_base: &str, mojang_api: &str) -> Result<Self> {
        let http = crate::net::client_builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(20))
            .build()?;
        let stream_http = crate::net::client_builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(8))
            .build()?;
        Ok(Self {
            http,
            stream_http,
            media: media::MediaState::new(paths.root().to_path_buf()),
            live: Arc::default(),
            base: base.trim_end_matches('/').to_owned(),
            session_base: session_base.trim_end_matches('/').to_owned(),
            mojang_api: mojang_api.trim_end_matches('/').to_owned(),
            store: Store::new(paths.root().join("trs-api.json")),
            sync_store: sync::SyncStore::new(paths.root().join("trs-sync.json")),
            remote: remote::RemoteStore::new(paths.root().join("trs-remote.json")),
            push: push::PushStore::new(paths.root().join("trs-push.json")),
            sync: Arc::default(),
            paths,
            login_lock: tokio::sync::Mutex::new(()),
            presence: Arc::new(PresenceState::default()),
            appeal_tokens: sanctions::AppealTokens::default(),
            achievements: achievements::ReportQueue::default(),
            head_sources: std::sync::Mutex::default(),
            extra_ids: std::sync::Mutex::default(),
            events: std::sync::Mutex::default(),
            look: std::sync::Mutex::default(),
            craftinghosting: Arc::default(),
        })
    }

    /// Adressen, von denen Umhang-Texturen geladen werden dürfen: die
    /// eingestellte API und die bekannten Adressen der echten API.
    /// Eingestellte API-Adresse (ohne `/` am Ende).
    pub(crate) fn base(&self) -> &str {
        &self.base
    }

    pub(crate) fn trusted_bases(&self) -> Vec<&str> {
        let mut bases = vec![self.base.as_str()];
        bases.extend(KNOWN_BASES.iter().copied().filter(|b| *b != self.base));
        bases
    }

    pub async fn consent(&self) -> Option<Consent> {
        self.store.consent().await
    }

    pub async fn enabled(&self) -> bool {
        self.store.consent().await == Some(Consent::Accepted)
    }

    async fn ensure_enabled(&self) -> Result<()> {
        if self.enabled().await { Ok(()) } else { Err(disabled()) }
    }

    /// Präsenz außerplanmäßig senden (z. B. nach einem Account-Wechsel).
    pub fn presence_kick(&self) {
        self.presence.kick();
        self.live.kick();
    }

    pub async fn has_token(&self, account: &str) -> bool {
        self.store.token(account).await.is_some()
    }

    // --- HTTP ---------------------------------------------------------------------------

    /// Baut die Anfrage (Header, Body, Zeitgrenze). Der Body wird kopiert, damit ein
    /// Fehlversuch dieselbe Anfrage noch einmal schicken kann.
    fn prepare(&self, req: &Req, token: Option<&str>) -> reqwest::RequestBuilder {
        let url = format!("{}{}", self.base, req.path);
        let mut builder = self.http.request(req.method.clone(), &url).header("Accept", "application/json");
        if let Some(token) = token {
            builder = builder.bearer_auth(token);
        }
        if let Some(timeout) = req.timeout {
            builder = builder.timeout(timeout);
        }
        for (name, value) in &req.extra_headers {
            builder = builder.header(name, value);
        }
        match &req.body {
            Body::Empty => builder,
            Body::Json(value) => builder.json(value),
            Body::Png(bytes) => builder.header("Content-Type", "image/png").body(bytes.clone()),
            Body::Image(mime, bytes) => builder.header("Content-Type", *mime).body(bytes.clone()),
            Body::Raw(bytes) => builder.header("Content-Type", "application/octet-stream").body(bytes.clone()),
        }
    }

    /// Liegt die Antwort noch auf derselben API-Adresse? Weiterleitungen auf fremde Hosts gelten nicht.
    fn same_origin(&self, url: &reqwest::Url) -> bool {
        let Ok(base) = reqwest::Url::parse(&self.base) else { return false };
        url.scheme() == base.scheme()
            && url.host() == base.host()
            && url.port_or_known_default() == base.port_or_known_default()
    }

    /// Schickt eine Anfrage genau einmal. `Ok` = 2xx, Body noch nicht gelesen.
    /// Fremde Hosts nach einer Weiterleitung und zu große `Content-Length` werden verworfen.
    async fn send_open(&self, req: &Req, token: Option<&str>) -> std::result::Result<reqwest::Response, Failure> {
        let response = self.prepare(req, token).send().await.map_err(|e| {
            tracing::debug!("TRS API nicht erreichbar ({} {}): {e}", req.method, req.path);
            Failure::Network
        })?;
        if !self.same_origin(response.url()) {
            tracing::debug!("TRS API hat auf einen fremden Host weitergeleitet ({})", response.url());
            return Err(Failure::Network);
        }
        let status = response.status();
        let retry_after = response
            .headers()
            .get(reqwest::header::RETRY_AFTER)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.trim().parse::<u64>().ok());
        if response.content_length().is_some_and(|l| l > req.limit as u64) {
            return Err(Failure::Network);
        }
        if status.is_success() {
            return Ok(response);
        }
        let bytes = response.bytes().await.map_err(|_| Failure::Network)?;
        if bytes.len() > req.limit {
            return Err(Failure::Network);
        }
        let parsed: Option<serde_json::Value> = serde_json::from_slice(&bytes).ok();
        let error = parsed.as_ref().and_then(|v| v.get("error"));
        let code = error
            .and_then(|e| e.get("code"))
            .and_then(|c| c.as_str())
            .filter(|c| c.len() <= 64 && c.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'))
            .unwrap_or("")
            .to_owned();
        let retry_after = retry_after.or_else(|| error.and_then(|e| e.get("retryAfter")).and_then(serde_json::Value::as_u64));
        if code == "invalid_request"
            && let Some(fields) = error.and_then(|e| e.get("fields"))
        {
            tracing::warn!("TRS API lehnt {} {} ab: {fields}", req.method, req.path);
        }
        let current = (status.as_u16() == 409 && code == "stale")
            .then(|| error.and_then(|e| e.get("current")).cloned())
            .flatten();
        let detail = sanctions::SanctionDetail::parse(&code, error).map(Box::new);
        let permission = access::error_permission(&code, error);
        let params = craftinghosting::error_params(&code, error).into_boxed_slice();
        Err(Failure::Api { status: status.as_u16(), code, retry_after, current, detail, permission, params })
    }

    /// Schickt eine Anfrage genau einmal. `Ok` = 2xx mit Body-Bytes (leer bei 204).
    async fn send_once(&self, req: &Req, token: Option<&str>) -> std::result::Result<Vec<u8>, Failure> {
        let response = self.send_open(req, token).await?;
        let bytes = response.bytes().await.map_err(|_| Failure::Network)?;
        if bytes.len() > req.limit {
            return Err(Failure::Network);
        }
        Ok(bytes.to_vec())
    }

    /// Wie [`Self::send_once`], wartet aber kurze `429` einmal selbst ab.
    async fn send(&self, req: &Req, token: Option<&str>) -> std::result::Result<Vec<u8>, Failure> {
        match self.send_once(req, token).await {
            Err(Failure::Api { status: 429, retry_after: Some(secs), .. })
                if Duration::from_secs(secs) <= MAX_INLINE_RETRY =>
            {
                tokio::time::sleep(Duration::from_secs(secs.max(1))).await;
                self.send_once(req, token).await
            }
            other => other,
        }
    }

    /// Wie [`Self::send`], lässt den Body aber offen (große Downloads, `Range`).
    async fn send_response(&self, req: &Req, token: Option<&str>) -> std::result::Result<reqwest::Response, Failure> {
        match self.send_open(req, token).await {
            Err(Failure::Api { status: 429, retry_after: Some(secs), .. })
                if Duration::from_secs(secs) <= MAX_INLINE_RETRY =>
            {
                tokio::time::sleep(Duration::from_secs(secs.max(1))).await;
                self.send_open(req, token).await
            }
            other => other,
        }
    }

    /// Angemeldete Anfrage für `account`: holt/erneuert den Token, meldet sich
    /// bei `401` genau einmal neu an.
    pub(crate) async fn call_raw(&self, sessions: &dyn SessionSource, account: &str, req: &Req) -> Result<Vec<u8>> {
        match self.call_outcome(sessions, account, req).await? {
            Outcome::Done(bytes) => Ok(bytes),
            Outcome::Stale(_) => Err(api_error(409, "stale", None)),
        }
    }

    /// Wie [`Self::call_raw`], liefert bei `409 stale` aber den Stand des Servers.
    pub(crate) async fn call_outcome(&self, sessions: &dyn SessionSource, account: &str, req: &Req) -> Result<Outcome> {
        self.ensure_enabled().await?;
        let mut fresh_login = false;
        loop {
            let token = match self.store.token(account).await {
                Some(token) => token,
                None => {
                    fresh_login = true;
                    self.login(sessions, account).await?
                }
            };
            match self.send(req, Some(&token)).await {
                Ok(bytes) => return Ok(Outcome::Done(bytes)),
                Err(Failure::Api { status: 409, current: Some(current), .. }) => return Ok(Outcome::Stale(current)),
                Err(Failure::Api { status: 401, .. }) if !fresh_login => {
                    // Token abgelaufen oder widerrufen: einmal neu anmelden.
                    let _ = self.store.take_token_if(account, &token).await;
                    fresh_login = true;
                    let _ = self.login(sessions, account).await?;
                }
                Err(Failure::Api { status: 401, .. }) => {
                    let _ = self.store.take_token_if(account, &token).await;
                    return Err(auth_failed(crate::msg!("trs.loginRejected", "Die TRS-Anmeldung wurde abgelehnt – bitte später erneut versuchen.")));
                }
                Err(e) => return Err(e.into_error()),
            }
        }
    }

    /// Wie [`Self::call_raw`], der Body bleibt offen (Stream, `Range`). Bei `401` genau einmal neu anmelden.
    pub(crate) async fn call_response(
        &self,
        sessions: &dyn SessionSource,
        account: &str,
        req: &Req,
    ) -> Result<reqwest::Response> {
        self.ensure_enabled().await?;
        let mut fresh_login = false;
        loop {
            let token = match self.store.token(account).await {
                Some(token) => token,
                None => {
                    fresh_login = true;
                    self.login(sessions, account).await?
                }
            };
            match self.send_response(req, Some(&token)).await {
                Ok(response) => return Ok(response),
                Err(Failure::Api { status: 401, .. }) if !fresh_login => {
                    let _ = self.store.take_token_if(account, &token).await;
                    fresh_login = true;
                    let _ = self.login(sessions, account).await?;
                }
                Err(Failure::Api { status: 401, .. }) => {
                    let _ = self.store.take_token_if(account, &token).await;
                    return Err(auth_failed(crate::msg!("trs.loginRejected", "Die TRS-Anmeldung wurde abgelehnt – bitte später erneut versuchen.")));
                }
                Err(e) => return Err(e.into_error()),
            }
        }
    }

    pub(crate) async fn call<T: DeserializeOwned>(&self, sessions: &dyn SessionSource, account: &str, req: &Req) -> Result<T> {
        let bytes = self.call_raw(sessions, account, req).await?;
        parse(&bytes, &req.path)
    }

    // --- Anmeldung ----------------------------------------------------------------------

    /// Meldet `account` bei der API an und speichert den Token. Liefert ihn.
    pub(crate) async fn login(&self, sessions: &dyn SessionSource, account: &str) -> Result<String> {
        self.ensure_enabled().await?;
        let _guard = self.login_lock.lock().await;
        // Hat eine parallele Anfrage schon angemeldet?
        if let Some(token) = self.store.token(account).await {
            return Ok(token);
        }
        let session = sessions.session(account, false).await?.filter(|s| !s.demo).ok_or_else(no_account)?;

        let challenge: ApiChallenge = parse(
            &self.send(&Req::post("/v1/auth/challenge", serde_json::json!({})), None).await.map_err(Failure::into_error)?,
            "challenge",
        )?;
        if !validate::server_id(&challenge.server_id) {
            return Err(auth_failed(crate::msg!("trs.badChallenge", "Die TRS API hat eine ungültige Anmelde-Aufgabe geschickt.")));
        }

        let name = match self.mojang_join(&session, &challenge.server_id).await {
            Ok(()) => session.player_name.clone(),
            Err(JoinError::Rejected) => {
                // Minecraft-Token abgelaufen/widerrufen: einmal erneuern und neu versuchen.
                let renewed =
                    sessions.session(account, true).await?.filter(|s| !s.demo).ok_or_else(no_account)?;
                match self.mojang_join(&renewed, &challenge.server_id).await {
                    Ok(()) => renewed.player_name.clone(),
                    Err(e) => return Err(e.into_error()),
                }
            }
            Err(e) => return Err(e.into_error()),
        };

        let verify_req = Req::post("/v1/auth/verify", serde_json::json!({ "username": name, "serverId": challenge.server_id }));
        let verify: ApiVerify = match self.send(&verify_req, None).await {
            Ok(bytes) => parse(&bytes, "verify")?,
            Err(mut failure) => {
                // Gesperrt: Einspruch-Token merken (nur im Speicher, nie ans Webview).
                if let Failure::Api { code, detail: Some(detail), .. } = &mut failure
                    && code == "banned"
                    && let Some((token, expires)) = detail.appeal_token.take()
                {
                    self.appeal_tokens.put(account, token, expires);
                }
                return Err(failure.into_error());
            }
        };
        if !validate::session_token(&verify.token) {
            return Err(auth_failed(crate::msg!("trs.badToken", "Die TRS API hat einen ungültigen Token geschickt.")));
        }
        if verify.user.uuid != account {
            return Err(auth_failed(crate::msg!("trs.wrongAccount", "Die TRS-Anmeldung gehört zu einem anderen Account.")));
        }
        let expires_at = chrono::DateTime::parse_from_rfc3339(&verify.expires_at)
            .map(|d| d.with_timezone(&chrono::Utc))
            .unwrap_or_else(|_| chrono::Utc::now() + chrono::Duration::days(1));
        self.store.put_token(account, &verify.token, expires_at).await?;
        self.appeal_tokens.forget(account);
        tracing::info!("Bei der TRS API angemeldet: {}", verify.user.name);
        Ok(verify.token)
    }

    /// Mojang-Session-Join mit dem Minecraft-Token (wie beim Serverbeitritt).
    /// Die `serverId` geht unverändert raus – kein Hash, es gibt kein Geheimnis.
    async fn mojang_join(&self, session: &Session, server_id: &str) -> std::result::Result<(), JoinError> {
        let response = self
            .http
            .post(format!("{}/session/minecraft/join", self.session_base))
            .json(&serde_json::json!({
                "accessToken": session.access_token,
                "selectedProfile": session.uuid,
                "serverId": server_id,
            }))
            .send()
            .await
            .map_err(|_| JoinError::Network)?;
        match response.status().as_u16() {
            200..=299 => Ok(()),
            401 | 403 => Err(JoinError::Rejected),
            429 => Err(JoinError::RateLimited),
            status => {
                tracing::warn!("Mojang-Join fehlgeschlagen: HTTP {status}");
                Err(JoinError::Other)
            }
        }
    }

    /// Meldet den Account beim Server ab (nur der Token dieses Launchers) und
    /// vergisst ihn lokal. Fehler sind egal – der Token läuft sonst von selbst ab.
    pub(crate) async fn logout(&self, account: &str) {
        let Some(token) = self.store.take_token(account).await else { return };
        self.logout_token(account, &token).await;
    }

    /// Wie [`Self::logout`] mit einem schon aus dem Speicher genommenen Token.
    pub(crate) async fn logout_token(&self, account: &str, token: &str) {
        // Push-Gerät dieser Sitzung zuerst abmelden (der Server löscht es sonst mit der Sitzung).
        self.push_forget(account, token).await;
        let req = Req::post_empty("/v1/auth/logout");
        let _ = tokio::time::timeout(Duration::from_secs(5), self.send_once(&req, Some(token))).await;
    }

    /// Nimmt die Präsenz eines Accounts sofort zurück (ohne neu anzumelden).
    pub(crate) async fn send_offline(&self, account: &str) {
        let Some(token) = self.store.token(account).await else { return };
        self.send_offline_token(&token).await;
    }

    pub(crate) async fn send_offline_token(&self, token: &str) {
        // `via: launcher` nimmt nur die Meldung des Launchers zurück – die des Mods im Spiel bleibt.
        let req = Req::post("/v1/presence", serde_json::json!({ "state": "offline", "via": "launcher" }));
        let _ = tokio::time::timeout(Duration::from_secs(3), self.send_once(&req, Some(token))).await;
    }
}

#[derive(Debug)]
enum JoinError {
    Network,
    Rejected,
    RateLimited,
    Other,
}

impl JoinError {
    fn into_error(self) -> Error {
        match self {
            Self::Network => offline(),
            Self::Rejected => trs_error(
                "trs_auth",
                "",
                crate::msg!(
                    "trs.mojangRejected",
                    "Mojang hat die Anmeldung abgelehnt – bitte melde deinen Account unter „Accounts“ neu an."
                ),
            ),
            Self::RateLimited => trs_error(
                "trs_rate_limited",
                "",
                crate::msg!(
                    "trs.mojangRateLimited",
                    "Mojang begrenzt gerade die Anmeldungen – bitte in einer Minute erneut versuchen."
                ),
            ),
            Self::Other => trs_error(
                "trs_auth",
                "",
                crate::msg!("trs.mojangFailed", "Die Mojang-Anmeldung ist fehlgeschlagen – bitte später erneut versuchen."),
            ),
        }
    }
}

fn parse<T: DeserializeOwned>(bytes: &[u8], context: &str) -> Result<T> {
    let bytes = if bytes.is_empty() { b"null".as_slice() } else { bytes };
    serde_json::from_slice(bytes).map_err(|e| {
        tracing::warn!("Unerwartete Antwort der TRS API ({context}): {e}");
        bad_response()
    })
}

/// `ApiMe` → Ansicht; kaputte Antworten werden zum Fehler.
pub(crate) fn me_view(me: ApiMe) -> Result<types::Me> {
    me.into_view().ok_or_else(bad_response)
}

#[cfg(test)]
pub(crate) mod testkit;
#[cfg(test)]
pub(crate) mod tests;
#[cfg(test)]
mod sync_tests;
#[cfg(test)]
mod chat_tests;
#[cfg(test)]
mod hosting_tests;
#[cfg(test)]
mod craftinghosting_tests;
#[cfg(test)]
mod sanctions_tests;
#[cfg(test)]
mod share_tests;
#[cfg(test)]
mod team_tests;
#[cfg(test)]
mod achievements_tests;
#[cfg(test)]
mod creator_tests;
#[cfg(test)]
mod creator_pet_tests;
#[cfg(test)]
mod christmas_tests;
#[cfg(test)]
mod halloween_tests;
#[cfg(test)]
mod featured_tests;
#[cfg(test)]
mod partner_tests;
