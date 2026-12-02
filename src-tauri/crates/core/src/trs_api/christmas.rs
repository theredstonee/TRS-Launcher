//! Weihnachten 2026: Adventskalender, Geschenke-Suche und Wichteln (`/v1/me/christmas…`, API §45).
//!
//! Wie bei Halloween großzügig gelesen: Eine API ohne die Routen liefert „nichts los“.

use serde::Serialize;
use serde_json::{Value, json};

use super::halloween::{LocalText, item_id};
use super::live::LiveEvent;
use super::{Req, validate};
use crate::{Error, Launcher, Result};

pub const DOORS: u8 = 24;
pub const GIFTS: [&str; 12] = [
    "gift-web-1",
    "gift-web-2",
    "gift-web-3",
    "gift-web-4",
    "gift-launcher-1",
    "gift-launcher-2",
    "gift-launcher-3",
    "gift-launcher-4",
    "gift-client-1",
    "gift-client-2",
    "gift-client-3",
    "gift-client-4",
];
pub const LAUNCHER_GIFTS: [&str; 4] = ["gift-launcher-1", "gift-launcher-2", "gift-launcher-3", "gift-launcher-4"];
pub const PRESENT_KINDS: [&str; 3] = ["sticker", "emote", "cape"];
const REWARD_KINDS: [&str; 6] = ["sticker", "emote", "cape", "badge", "cosmetic", "other"];
const DOOR_STATES: [&str; 4] = ["open", "today", "locked", "missed"];
const MAX_PRESENTS: usize = 100;
const MAX_GIVABLE: usize = 200;
const MAX_FRIENDS: usize = 500;

fn iso(v: Option<&Value>) -> Option<String> {
    v.and_then(Value::as_str)
        .filter(|s| (10..=40).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit() || matches!(b, b'-' | b':' | b'T' | b'Z' | b'.' | b'+')))
        .map(str::to_owned)
}

fn ids(raw: Option<&Value>, max: usize) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for v in raw.and_then(Value::as_array).into_iter().flatten() {
        if let Some(id) = v.as_str().filter(|s| item_id(s))
            && !out.iter().any(|x| x == id)
            && out.len() < max
        {
            out.push(id.to_owned());
        }
    }
    out
}

fn text(v: Option<&Value>, max: usize) -> LocalText {
    let raw: LocalText = v.and_then(|v| serde_json::from_value(v.clone()).ok()).unwrap_or_default();
    LocalText { de: validate::text(raw.de.trim(), max), en: validate::text(raw.en.trim(), max), es: validate::text(raw.es.trim(), max) }
}

fn is_empty(t: &LocalText) -> bool {
    t.de.is_empty() && t.en.is_empty() && t.es.is_empty()
}

fn small(v: Option<&Value>, max: u64) -> Option<u8> {
    v.and_then(Value::as_u64).filter(|n| (1..=max).contains(n)).map(|n| n as u8)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChristmasReward {
    pub kind: String,
    pub id: String,
    pub name: LocalText,
    pub transferable: bool,
    pub available: bool,
}

impl ChristmasReward {
    fn from_value(v: Option<&Value>) -> Option<Self> {
        let v = v.filter(|v| v.is_object())?;
        let id = v.get("id").and_then(Value::as_str).filter(|s| item_id(s))?.to_owned();
        let kind = v.get("kind").and_then(Value::as_str).map(str::to_ascii_lowercase).filter(|k| REWARD_KINDS.contains(&k.as_str())).unwrap_or_else(|| "other".into());
        Some(Self {
            kind,
            id,
            name: text(v.get("name"), 48),
            transferable: v.get("transferable").and_then(Value::as_bool).unwrap_or(false),
            available: v.get("available").and_then(Value::as_bool).unwrap_or(true),
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Door {
    pub door: u8,
    pub big: bool,
    pub state: String,
    pub opens_at: Option<String>,
    pub opened_at: Option<String>,
    pub reward: Option<ChristmasReward>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GiftHint {
    pub id: String,
    pub place: String,
    pub hint: LocalText,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GiftHunt {
    pub total: u32,
    pub found: Vec<String>,
    pub hints: Vec<GiftHint>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresentsSummary {
    pub unopened: u32,
    pub unwrap_from: Option<String>,
    pub can_unwrap: bool,
}

/// Stand von `GET /v1/me/christmas` (auch Nutzlast von `christmas_updated`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChristmasState {
    pub active: bool,
    pub doors_active: bool,
    pub starts_at: Option<String>,
    pub ends_at: Option<String>,
    pub catch_up_ends_at: Option<String>,
    pub new_year_at: Option<String>,
    /// Heutiges Türchen (0 vor dem 1. Dezember).
    pub today: u8,
    pub next_door_at: Option<String>,
    pub doors: Vec<Door>,
    pub gifts: GiftHunt,
    pub badges: Vec<String>,
    pub presents: PresentsSummary,
}

impl ChristmasState {
    pub fn from_value(v: &Value) -> Option<Self> {
        if !v.is_object() {
            return None;
        }
        let gifts = v.get("gifts");
        let mut doors: Vec<Door> = Vec::new();
        for d in v.get("doors").and_then(Value::as_array).into_iter().flatten().take(DOORS as usize) {
            let Some(door) = small(d.get("door"), u64::from(DOORS)) else { continue };
            if doors.iter().any(|x| x.door == door) {
                continue;
            }
            let state = d.get("state").and_then(Value::as_str).filter(|s| DOOR_STATES.contains(s)).unwrap_or("locked").to_owned();
            doors.push(Door {
                door,
                big: d.get("big").and_then(Value::as_bool).unwrap_or(false),
                state,
                opens_at: iso(d.get("opensAt")),
                opened_at: iso(d.get("openedAt")),
                reward: ChristmasReward::from_value(d.get("reward")),
            });
        }
        doors.sort_by_key(|d| d.door);
        let mut hints: Vec<GiftHint> = Vec::new();
        for h in gifts.and_then(|g| g.get("hints")).and_then(Value::as_array).into_iter().flatten().take(GIFTS.len()) {
            let Some(id) = h.get("id").and_then(Value::as_str).filter(|s| GIFTS.contains(s)) else { continue };
            let place = h.get("place").and_then(Value::as_str).filter(|p| matches!(*p, "web" | "launcher" | "client")).unwrap_or("web");
            let hint = text(h.get("hint"), 200);
            if !is_empty(&hint) && !hints.iter().any(|x| x.id == id) {
                hints.push(GiftHint { id: id.to_owned(), place: place.to_owned(), hint });
            }
        }
        let presents = v.get("presents");
        Some(Self {
            active: v.get("active").and_then(Value::as_bool).unwrap_or(false),
            doors_active: v.get("doorsActive").and_then(Value::as_bool).unwrap_or(false),
            starts_at: iso(v.get("startsAt")),
            ends_at: iso(v.get("endsAt")),
            catch_up_ends_at: iso(v.get("catchUpEndsAt")),
            new_year_at: iso(v.get("newYearAt")),
            today: v.get("today").and_then(Value::as_u64).map_or(0, |n| n.min(u64::from(DOORS)) as u8),
            next_door_at: iso(v.get("nextDoorAt")),
            doors,
            gifts: GiftHunt {
                total: gifts.and_then(|g| g.get("total")).and_then(Value::as_u64).filter(|t| (1..=64).contains(t)).unwrap_or(GIFTS.len() as u64) as u32,
                found: ids(gifts.and_then(|g| g.get("found")), GIFTS.len()),
                hints,
            },
            badges: ids(v.get("badges"), 16),
            presents: PresentsSummary {
                unopened: presents.and_then(|p| p.get("unopened")).and_then(Value::as_u64).map_or(0, |n| n.min(999) as u32),
                unwrap_from: iso(presents.and_then(|p| p.get("unwrapFrom"))),
                can_unwrap: presents.and_then(|p| p.get("canUnwrap")).and_then(Value::as_bool).unwrap_or(false),
            },
        })
    }

    pub fn inactive() -> Self {
        Self {
            active: false,
            doors_active: false,
            starts_at: None,
            ends_at: None,
            catch_up_ends_at: None,
            new_year_at: None,
            today: 0,
            next_door_at: None,
            doors: Vec::new(),
            gifts: GiftHunt { total: GIFTS.len() as u32, found: Vec::new(), hints: Vec::new() },
            badges: Vec::new(),
            presents: PresentsSummary { unopened: 0, unwrap_from: None, can_unwrap: false },
        }
    }
}

/// Antwort auf `POST /v1/me/christmas/doors/{n}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DoorOpened {
    pub door: u8,
    pub opened_at: Option<String>,
    pub reward: Option<ChristmasReward>,
}

/// Antwort auf `POST /v1/me/christmas/gifts/{id}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GiftFound {
    pub found: Vec<String>,
    pub count: u32,
    pub complete: bool,
    pub badge: Option<String>,
    pub cape: Option<String>,
}

impl GiftFound {
    fn from_value(v: &Value) -> Self {
        let found = ids(v.get("found"), GIFTS.len());
        let count = v.get("count").and_then(Value::as_u64).filter(|c| *c <= 64).map_or(found.len() as u32, |c| c as u32);
        let reward = v.get("reward").filter(|r| r.is_object());
        let pick = |key: &str| reward.and_then(|r| r.get(key)).and_then(Value::as_str).filter(|s| item_id(s)).map(str::to_owned);
        Self { found, count, complete: v.get("complete").and_then(Value::as_bool).unwrap_or(false), badge: pick("badge"), cape: pick("cape") }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresentPlayer {
    pub uuid: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresentItem {
    pub id: String,
    pub name: LocalText,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Present {
    pub id: String,
    pub from: Option<PresentPlayer>,
    pub to: Option<PresentPlayer>,
    pub kind: String,
    /// Für den Empfänger leer, bis das Paket ausgepackt ist.
    pub item: Option<PresentItem>,
    pub paper: u8,
    pub created_at: Option<String>,
    pub opened_at: Option<String>,
    pub can_unwrap: bool,
}

fn player(v: Option<&Value>) -> Option<PresentPlayer> {
    let v = v?;
    let uuid = validate::uuid(v.get("uuid")?.as_str()?)?;
    let name = v.get("name").and_then(Value::as_str).map(validate::display_name).unwrap_or_default();
    Some(PresentPlayer { uuid, name })
}

fn present_id(id: &str) -> bool {
    (1..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

impl Present {
    pub(super) fn from_value(v: &Value) -> Option<Self> {
        let id = v.get("id")?.as_str().filter(|s| present_id(s))?.to_owned();
        let kind = v.get("kind").and_then(Value::as_str).filter(|k| PRESENT_KINDS.contains(k))?.to_owned();
        let item = v
            .get("item")
            .filter(|i| i.is_object())
            .and_then(|i| Some(PresentItem { id: i.get("id")?.as_str().filter(|s| item_id(s))?.to_owned(), name: text(i.get("name"), 48) }));
        Some(Self {
            id,
            from: player(v.get("from")),
            to: player(v.get("to")),
            kind,
            item,
            paper: v.get("paper").and_then(Value::as_u64).filter(|p| *p <= 2).unwrap_or(0) as u8,
            created_at: iso(v.get("createdAt")),
            opened_at: iso(v.get("openedAt")),
            can_unwrap: v.get("canUnwrap").and_then(Value::as_bool).unwrap_or(false),
        })
    }
}

/// Ein übertragbares Teil aus der eigenen Sammlung.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Giftable {
    pub kind: String,
    pub id: String,
    pub name: LocalText,
}

fn giftable_from(v: Option<&Value>) -> Vec<Giftable> {
    let mut out: Vec<Giftable> = Vec::new();
    for g in v.and_then(Value::as_array).into_iter().flatten().take(MAX_GIVABLE) {
        let Some(id) = g.get("id").and_then(Value::as_str).filter(|s| item_id(s)) else { continue };
        let Some(kind) = g.get("kind").and_then(Value::as_str).map(str::to_ascii_lowercase).filter(|k| PRESENT_KINDS.contains(&k.as_str())) else { continue };
        if !out.iter().any(|x| x.kind == kind && x.id == id) {
            out.push(Giftable { kind, id: id.to_owned(), name: text(g.get("name"), 48) });
        }
    }
    out
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Presents {
    pub received: Vec<Present>,
    pub sent: Vec<Present>,
    pub unwrap_from: Option<String>,
    pub can_unwrap: bool,
    pub giftable: Vec<Giftable>,
    pub friends: Vec<PresentPlayer>,
}

impl Presents {
    fn list(v: Option<&Value>) -> Vec<Present> {
        v.and_then(Value::as_array).into_iter().flatten().take(MAX_PRESENTS).filter_map(Present::from_value).collect()
    }

    pub(super) fn from_value(v: &Value) -> Self {
        Self {
            received: Self::list(v.get("received")),
            sent: Self::list(v.get("sent")),
            unwrap_from: iso(v.get("unwrapFrom")),
            can_unwrap: v.get("canUnwrap").and_then(Value::as_bool).unwrap_or(false),
            giftable: giftable_from(v.get("giftable")),
            friends: v.get("friends").and_then(Value::as_array).into_iter().flatten().take(MAX_FRIENDS).filter_map(|f| player(Some(f))).collect(),
        }
    }

    fn empty() -> Self {
        Self::from_value(&Value::Null)
    }
}

/// Antwort auf `POST …/presents/{id}/unwrap`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unwrapped {
    pub present: Option<Present>,
    pub reward: Option<ChristmasReward>,
}

/// `christmas_updated` (§45.3) → gesäubertes Ereignis (Nutzlast = Stand, flach).
pub fn decode_live(event: &str, data: &str) -> Option<LiveEvent> {
    match event {
        "christmas_updated" => {
            let v: Value = serde_json::from_str(data).ok()?;
            Some(LiveEvent::ChristmasUpdated(Box::new(ChristmasState::from_value(&v)?)))
        }
        _ => None,
    }
}

fn gift_arg(id: &str) -> Result<&str> {
    if GIFTS.contains(&id) {
        Ok(id)
    } else {
        Err(Error::validation(crate::msg!("trsApi.gift_unknown", "Dieses Geschenk gibt es nicht.")))
    }
}

fn not_found(e: &Error) -> bool {
    e.kind() == "trs_api" && matches!(e.code(), None | Some("not_found"))
}

impl Launcher {
    pub async fn christmas_state(&self) -> Result<ChristmasState> {
        match self.trs_get::<Value>(Req::get("/v1/me/christmas")).await {
            Ok(v) => ChristmasState::from_value(&v).ok_or_else(super::bad_response),
            Err(e) if not_found(&e) => Ok(ChristmasState::inactive()),
            Err(e) => Err(e),
        }
    }

    /// Türchen öffnen; zu früh oder schon offen kommt als 409 vom Server.
    pub async fn christmas_open_door(&self, door: u8) -> Result<DoorOpened> {
        if !(1..=DOORS).contains(&door) {
            return Err(Error::validation(crate::msg!("trsApi.door_unknown", "Dieses Türchen gibt es nicht.")));
        }
        let v: Value = self.trs_get(Req::post_empty(format!("/v1/me/christmas/doors/{door}"))).await?;
        Ok(DoorOpened { door, opened_at: iso(v.get("openedAt")), reward: ChristmasReward::from_value(v.get("reward")) })
    }

    /// Geschenk gefunden melden (idempotent).
    pub async fn christmas_find_gift(&self, id: &str) -> Result<GiftFound> {
        let id = gift_arg(id)?;
        let v: Value = self.trs_get(Req::post_empty(format!("/v1/me/christmas/gifts/{id}"))).await?;
        Ok(GiftFound::from_value(&v))
    }

    /// Erhaltene und gesendete Pakete, übertragbare Teile und mögliche Empfänger.
    pub async fn christmas_presents(&self) -> Result<Presents> {
        match self.trs_get::<Value>(Req::get("/v1/me/christmas/presents")).await {
            Ok(v) => Ok(Presents::from_value(&v)),
            Err(e) if not_found(&e) => Ok(Presents::empty()),
            Err(e) => Err(e),
        }
    }

    /// Teil an einen Freund verschenken: Es wandert zum Empfänger.
    pub async fn christmas_send_present(&self, to: &str, kind: &str, item: &str, paper: u8) -> Result<()> {
        let Some(to) = validate::uuid(to) else {
            return Err(Error::validation(crate::msg!("trsOps.invalidPlayerId", "Ungültige Spieler-ID.")));
        };
        if !PRESENT_KINDS.contains(&kind) || !item_id(item) || paper > 2 {
            return Err(Error::validation(crate::msg!("trsApi.present_invalid", "Dieses Teil lässt sich nicht verschenken.")));
        }
        self.trs_do(Req::post("/v1/me/christmas/presents", json!({ "to": to, "kind": kind, "item": item, "paper": paper }))).await
    }

    pub async fn christmas_unwrap_present(&self, id: &str) -> Result<Unwrapped> {
        if !present_id(id) {
            return Err(Error::validation(crate::msg!("trsApi.present_invalid", "Dieses Teil lässt sich nicht verschenken.")));
        }
        let v: Value = self.trs_get(Req::post_empty(format!("/v1/me/christmas/presents/{id}/unwrap"))).await?;
        Ok(Unwrapped { present: v.get("present").and_then(Present::from_value), reward: ChristmasReward::from_value(v.get("reward")) })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn view() -> Value {
        json!({
            "active": true, "doorsActive": true, "startsAt": "2026-11-30T23:00:00.000Z", "endsAt": "2027-01-06T23:00:00.000Z",
            "catchUpEndsAt": "2027-01-13T23:00:00.000Z", "newYearAt": "2026-12-31T23:00:00.000Z", "today": 2, "nextDoorAt": "2026-12-02T23:00:00.000Z",
            "doors": [
                { "door": 2, "big": false, "state": "today", "opensAt": "2026-12-01T23:00:00.000Z", "openedAt": null, "reward": null },
                { "door": 1, "big": false, "state": "open", "opensAt": "2026-11-30T23:00:00.000Z", "openedAt": "2026-12-01T10:00:00.000Z",
                  "reward": { "kind": "sticker", "id": "xmas_snowball", "name": { "en": "Snowball" }, "transferable": true, "available": true } },
                { "door": 99, "state": "open" }, { "door": 1, "state": "locked" }, { "door": 3, "state": "weird" }
            ],
            "gifts": { "total": 12, "found": ["gift-web-1", "../x"], "hints": [
                { "id": "gift-launcher-1", "place": "launcher", "hint": { "de": "Ein Fenster …", "en": "A window …" } },
                { "id": "gift-nowhere", "place": "web", "hint": { "en": "x" } } ] },
            "badges": ["christmas2026", "Bad Id"],
            "presents": { "unopened": 1, "unwrapFrom": "2026-12-23T23:00:00.000Z", "canUnwrap": false }
        })
    }

    #[test]
    fn state_reads_the_real_view() {
        let s = ChristmasState::from_value(&view()).unwrap();
        assert!(s.active && s.doors_active);
        assert_eq!(s.today, 2);
        assert_eq!(s.doors.iter().map(|d| (d.door, d.state.as_str())).collect::<Vec<_>>(), [(1, "open"), (2, "today"), (3, "locked")]);
        assert_eq!(s.doors[0].reward.as_ref().unwrap().id, "xmas_snowball");
        assert!(s.doors[0].reward.as_ref().unwrap().transferable);
        assert_eq!(s.gifts.found, ["gift-web-1"]);
        assert_eq!(s.gifts.hints.len(), 1);
        assert_eq!(s.gifts.hints[0].hint.en, "A window …");
        assert_eq!(s.badges, ["christmas2026"]);
        assert_eq!((s.presents.unopened, s.presents.can_unwrap), (1, false));
        assert_eq!(serde_json::to_value(&s).unwrap()["catchUpEndsAt"], "2027-01-13T23:00:00.000Z");
    }

    #[test]
    fn empty_and_broken_answers_degrade() {
        let s = ChristmasState::from_value(&json!({})).unwrap();
        assert!(!s.active && s.doors.is_empty() && s.today == 0);
        assert_eq!(s.gifts.total, 12);
        assert!(ChristmasState::from_value(&json!("nope")).is_none());
        let s = ChristmasState::from_value(&json!({ "today": 40, "endsAt": "<b>" })).unwrap();
        assert!(s.today == 24 && s.ends_at.is_none());
    }

    #[test]
    fn rewards_and_found_answers() {
        let r = ChristmasReward::from_value(Some(&json!({ "kind": "COSMETIC", "id": "penguin_scarf", "name": { "en": "Scarf" }, "transferable": false, "available": false }))).unwrap();
        assert_eq!((r.kind.as_str(), r.available, r.transferable), ("cosmetic", false, false));
        assert_eq!(ChristmasReward::from_value(Some(&json!({ "kind": "hat", "id": "x" }))).unwrap().kind, "other");
        assert!(ChristmasReward::from_value(Some(&json!({ "kind": "sticker", "id": "../x" }))).is_none());
        let f = GiftFound::from_value(&json!({ "found": ["gift-web-1"], "count": 12, "complete": true, "reward": { "badge": "gifthunter", "cape": "xmas_star_bearer" } }));
        assert_eq!((f.count, f.complete, f.cape.as_deref()), (12, true, Some("xmas_star_bearer")));
        let f = GiftFound::from_value(&json!({ "found": ["gift-web-1", "gift-web-2"] }));
        assert_eq!((f.count, f.complete, f.badge), (2, false, None));
    }

    #[test]
    fn presents_are_cleaned() {
        let uuid = "7f5eb4a770b24574ad99382d42163623";
        let v = json!({
            "received": [
                { "id": "64f0a1b2c3d4e5f607182930", "from": { "uuid": uuid, "name": "Mira" }, "to": { "uuid": uuid, "name": "Ich" }, "kind": "sticker", "item": null, "paper": 2, "createdAt": "2026-12-03T10:00:00.000Z", "openedAt": null, "canUnwrap": false },
                { "id": "x", "kind": "cosmetic" } ],
            "sent": [], "unwrapFrom": "2026-12-23T23:00:00.000Z", "canUnwrap": false,
            "giftable": [ { "kind": "emote", "id": "bell_jingle", "name": { "en": "Bell" } }, { "kind": "emote", "id": "bell_jingle" }, { "kind": "cosmetic", "id": "x" }, { "kind": "sticker", "id": "../x" } ],
            "friends": [ { "uuid": uuid, "name": "Mira" }, { "uuid": "nope", "name": "x" } ]
        });
        let p = Presents::from_value(&v);
        assert_eq!(p.received.len(), 1);
        assert!(p.received[0].item.is_none());
        assert_eq!((p.received[0].paper, p.received[0].from.as_ref().unwrap().name.as_str()), (2, "Mira"));
        assert_eq!(p.giftable.len(), 1);
        assert_eq!(p.friends.len(), 1);
        let odd = Present::from_value(&json!({ "id": "a", "kind": "cape", "paper": 9, "item": { "id": "xmas_fir_green", "name": { "en": "Fir" } } })).unwrap();
        assert_eq!((odd.paper, odd.item.unwrap().id.as_str()), (0, "xmas_fir_green"));
    }

    #[test]
    fn live_event_is_flat() {
        let ev = decode_live("christmas_updated", &view().to_string()).unwrap();
        let json = serde_json::to_value(&ev).unwrap();
        assert_eq!(json["type"], "christmas_updated");
        assert_eq!(json["today"], 2);
        assert!(decode_live("christmas_other", "{}").is_none());
        assert!(decode_live("christmas_updated", "[]").is_none());
    }

    #[test]
    fn local_arguments_are_checked() {
        assert!(gift_arg("gift-launcher-3").is_ok());
        assert!(gift_arg("gift-launcher-9").is_err());
        assert!(LAUNCHER_GIFTS.iter().all(|g| GIFTS.contains(g)));
    }
}
