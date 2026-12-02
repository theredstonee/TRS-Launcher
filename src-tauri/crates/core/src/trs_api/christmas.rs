//! Weihnachten 2026: Adventskalender, Geschenke-Suche und Wichteln (`/v1/me/christmas…`).
//!
//! Wie bei Halloween großzügig gelesen: Eine API ohne die Routen liefert „nichts los“.

use serde::Serialize;
use serde_json::{Value, json};

use super::halloween::{LocalText, item_id};
use super::{Req, validate};
use crate::{Error, Launcher, Result};

pub const DOORS: u8 = 24;
pub const LAUNCHER_GIFTS: [&str; 4] = ["gift-launcher-1", "gift-launcher-2", "gift-launcher-3", "gift-launcher-4"];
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
pub const PAPERS: [&str; 3] = ["berry", "fir", "gold"];
pub const PRESENT_KINDS: [&str; 3] = ["sticker", "emote", "capecolor"];
const REWARD_KINDS: [&str; 7] = ["sticker", "emote", "capecolor", "cape", "badge", "code", "other"];
const MAX_PRESENTS: usize = 100;
const MAX_GIVABLE: usize = 200;

fn iso(v: Option<&str>) -> Option<String> {
    v.filter(|s| (10..=40).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit() || matches!(b, b'-' | b':' | b'T' | b'Z' | b'.' | b'+')))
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

/// Türnummern aus Zahlen oder `{ door }`-Objekten, 1 bis 24, ohne Doppelte.
fn doors(raw: Option<&Value>) -> Vec<u8> {
    let mut out: Vec<u8> = Vec::new();
    for v in raw.and_then(Value::as_array).into_iter().flatten() {
        let n = v.as_u64().or_else(|| v.get("door").and_then(Value::as_u64));
        if let Some(n) = n.filter(|n| (1..=u64::from(DOORS)).contains(n)).map(|n| n as u8)
            && !out.contains(&n)
        {
            out.push(n);
        }
    }
    out.sort_unstable();
    out
}

fn door_number(v: Option<&Value>) -> Option<u8> {
    v.and_then(Value::as_u64).filter(|n| (1..=u64::from(DOORS)).contains(n)).map(|n| n as u8)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GiftHunt {
    pub total: u32,
    pub found: Vec<String>,
    pub next_hint: Option<LocalText>,
}

/// Stand von `GET /v1/me/christmas`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChristmasState {
    pub active: bool,
    pub ends_at: Option<String>,
    pub catch_up_until: Option<String>,
    /// Heutiges Türchen nach Berliner Tag; `None` außerhalb von 1 bis 24.
    pub today: Option<u8>,
    pub opened: Vec<u8>,
    pub gifts: GiftHunt,
    pub badges: Vec<String>,
    /// Ab wann Wichtel-Pakete aufgehen.
    pub unwrap_from: Option<String>,
    /// Pakete, die noch auf das Auspacken warten.
    pub waiting: u32,
}

impl ChristmasState {
    pub fn from_value(v: &Value) -> Option<Self> {
        if !v.is_object() {
            return None;
        }
        let gifts = v.get("gifts");
        let found: Vec<String> = ids(gifts.and_then(|g| g.get("found")), GIFTS.len());
        Some(Self {
            active: v.get("active").and_then(Value::as_bool).unwrap_or(false),
            ends_at: iso(v.get("endsAt").and_then(Value::as_str)),
            catch_up_until: iso(v.get("catchUpUntil").and_then(Value::as_str)),
            today: door_number(v.get("today")),
            opened: doors(v.get("doors").or_else(|| v.get("opened"))),
            gifts: GiftHunt {
                total: gifts.and_then(|g| g.get("total")).and_then(Value::as_u64).filter(|t| (1..=64).contains(t)).unwrap_or(GIFTS.len() as u64) as u32,
                found,
                next_hint: gifts.and_then(|g| g.get("nextHint")).map(|h| text(Some(h), 200)).filter(|t| !(t.de.is_empty() && t.en.is_empty() && t.es.is_empty())),
            },
            badges: ids(v.get("badges"), 16),
            unwrap_from: iso(v.get("unwrapFrom").and_then(Value::as_str)),
            waiting: v.get("waiting").and_then(Value::as_u64).map_or(0, |n| n.min(999) as u32),
        })
    }

    pub fn inactive() -> Self {
        Self {
            active: false,
            ends_at: None,
            catch_up_until: None,
            today: None,
            opened: Vec::new(),
            gifts: GiftHunt { total: GIFTS.len() as u32, found: Vec::new(), next_hint: None },
            badges: Vec::new(),
            unwrap_from: None,
            waiting: 0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChristmasReward {
    pub kind: String,
    pub id: String,
    pub name: LocalText,
}

impl ChristmasReward {
    fn from_value(v: Option<&Value>) -> Option<Self> {
        let v = v.filter(|v| v.is_object())?;
        let id = v.get("id").and_then(Value::as_str).filter(|s| item_id(s))?.to_owned();
        let kind = v.get("kind").and_then(Value::as_str).map(str::to_ascii_lowercase).filter(|k| REWARD_KINDS.contains(&k.as_str())).unwrap_or_else(|| "other".into());
        Some(Self { kind, id, name: text(v.get("name"), 48) })
    }
}

/// Antwort auf `POST /v1/me/christmas/doors/{n}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DoorOpened {
    pub door: u8,
    pub opened: Vec<u8>,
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
pub struct Present {
    pub id: String,
    pub from: Option<PresentPlayer>,
    pub to: Option<PresentPlayer>,
    pub kind: String,
    pub item_id: String,
    pub name: LocalText,
    pub paper: String,
    pub created_at: Option<String>,
    pub opened_at: Option<String>,
}

fn player(v: Option<&Value>) -> Option<PresentPlayer> {
    let v = v?;
    let uuid = validate::uuid(v.get("uuid")?.as_str()?)?;
    let name = v.get("name").and_then(Value::as_str).map(validate::display_name).unwrap_or_default();
    Some(PresentPlayer { uuid, name })
}

impl Present {
    fn from_value(v: &Value) -> Option<Self> {
        let id = match v.get("id")? {
            Value::String(s) => s.clone(),
            Value::Number(n) => n.to_string(),
            _ => return None,
        };
        if !item_id(&id) {
            return None;
        }
        let kind = v.get("kind").and_then(Value::as_str).filter(|k| PRESENT_KINDS.contains(k))?.to_owned();
        let item = v.get("itemId").and_then(Value::as_str).filter(|s| item_id(s))?.to_owned();
        let paper = v.get("paper").and_then(Value::as_str).filter(|p| PAPERS.contains(p)).unwrap_or(PAPERS[0]).to_owned();
        Some(Self {
            id,
            from: player(v.get("from")),
            to: player(v.get("to")),
            kind,
            item_id: item,
            name: text(v.get("name"), 48),
            paper,
            created_at: iso(v.get("createdAt").and_then(Value::as_str)),
            opened_at: iso(v.get("openedAt").and_then(Value::as_str)),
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

fn giftable_from(v: &Value) -> Vec<Giftable> {
    let mut out: Vec<Giftable> = Vec::new();
    for g in v.as_array().into_iter().flatten().take(MAX_GIVABLE) {
        let Some(id) = g.get("id").and_then(Value::as_str).filter(|s| item_id(s)) else { continue };
        let Some(kind) = g.get("kind").and_then(Value::as_str).map(str::to_ascii_lowercase).filter(|k| PRESENT_KINDS.contains(&k.as_str())) else { continue };
        if !out.iter().any(|x| x.kind == kind && x.id == id) {
            out.push(Giftable { kind, id: id.to_owned(), name: text(g.get("name"), 48) });
        }
    }
    out
}

/// Eigene Sammlung (`GET /v1/me/cosmetics`): Sticker und Emotes als Ersatz, wenn die Pakete-Antwort keine Liste hat.
fn giftable_from_cosmetics(me: &Value) -> Vec<Giftable> {
    let mut out = Vec::new();
    for id in ids(me.get("stickers"), MAX_GIVABLE) {
        out.push(Giftable { kind: "sticker".into(), id, name: LocalText::default() });
    }
    for e in me.get("emotes").and_then(Value::as_array).into_iter().flatten().take(MAX_GIVABLE) {
        let id = e.as_str().or_else(|| e.get("id").and_then(Value::as_str));
        if let Some(id) = id.filter(|s| item_id(s)) {
            out.push(Giftable { kind: "emote".into(), id: id.to_owned(), name: LocalText::default() });
        }
    }
    out
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Presents {
    pub incoming: Vec<Present>,
    pub outgoing: Vec<Present>,
    pub giftable: Vec<Giftable>,
}

impl Presents {
    fn list(v: Option<&Value>) -> Vec<Present> {
        v.and_then(Value::as_array).into_iter().flatten().take(MAX_PRESENTS).filter_map(Present::from_value).collect()
    }

    fn empty() -> Self {
        Self { incoming: Vec::new(), outgoing: Vec::new(), giftable: Vec::new() }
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
        Ok(DoorOpened { door, opened: doors(v.get("doors").or_else(|| v.get("opened"))), reward: ChristmasReward::from_value(v.get("reward")) })
    }

    /// Geschenk gefunden melden (idempotent).
    pub async fn christmas_find_gift(&self, id: &str) -> Result<GiftFound> {
        let id = gift_arg(id)?;
        let v: Value = self.trs_get(Req::post_empty(format!("/v1/me/christmas/gifts/{id}"))).await?;
        Ok(GiftFound::from_value(&v))
    }

    /// Eingehende und gesendete Pakete plus die eigenen übertragbaren Teile.
    pub async fn christmas_presents(&self) -> Result<Presents> {
        let v = match self.trs_get::<Value>(Req::get("/v1/me/christmas/presents")).await {
            Ok(v) => v,
            Err(e) if not_found(&e) => return Ok(Presents::empty()),
            Err(e) => return Err(e),
        };
        let mut giftable = v.get("giftable").map(giftable_from).unwrap_or_default();
        if giftable.is_empty() && v.get("giftable").is_none() {
            match self.trs_get::<Value>(Req::get("/v1/me/cosmetics")).await {
                Ok(me) => giftable = giftable_from_cosmetics(&me),
                Err(e) => tracing::debug!("Eigene Sammlung nicht lesbar: {e}"),
            }
        }
        Ok(Presents { incoming: Presents::list(v.get("incoming")), outgoing: Presents::list(v.get("outgoing")), giftable })
    }

    /// Teil an einen Freund verschenken: Es wandert zum Empfänger.
    pub async fn christmas_send_present(&self, to: &str, kind: &str, item: &str, paper: &str) -> Result<()> {
        let Some(to) = validate::uuid(to) else {
            return Err(Error::validation(crate::msg!("trsOps.invalidPlayerId", "Ungültige Spieler-ID.")));
        };
        if !PRESENT_KINDS.contains(&kind) || !item_id(item) || !PAPERS.contains(&paper) {
            return Err(Error::validation(crate::msg!("trsApi.present_invalid", "Dieses Teil lässt sich nicht verschenken.")));
        }
        self.trs_do(Req::post("/v1/me/christmas/presents", json!({ "to": to, "kind": kind, "itemId": item, "paper": paper }))).await
    }

    pub async fn christmas_unwrap_present(&self, id: &str) -> Result<Option<ChristmasReward>> {
        if !item_id(id) {
            return Err(Error::validation(crate::msg!("trsApi.present_invalid", "Dieses Teil lässt sich nicht verschenken.")));
        }
        let v: Value = self.trs_get(Req::post_empty(format!("/v1/me/christmas/presents/{id}/unwrap"))).await?;
        Ok(ChristmasReward::from_value(v.get("reward").or(Some(&v))))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn state_reads_doors_and_gifts() {
        let v = json!({
            "active": true, "endsAt": "2027-01-06T23:00:00Z", "today": 2,
            "doors": [{ "door": 1, "openedAt": "2026-12-01T10:00:00Z" }, 2, 2, 25, "x"],
            "gifts": { "total": 12, "found": ["gift-web-1", "../x", "gift-launcher-2"], "nextHint": { "de": "Ein Fenster …", "en": "A window …" } },
            "badges": ["christmas2026", "Bad Id"], "waiting": 3
        });
        let s = ChristmasState::from_value(&v).unwrap();
        assert!(s.active);
        assert_eq!((s.today, s.opened.as_slice(), s.waiting), (Some(2), [1u8, 2].as_slice(), 3));
        assert_eq!(s.gifts.found, ["gift-web-1", "gift-launcher-2"]);
        assert_eq!(s.gifts.next_hint.as_ref().unwrap().en, "A window …");
        assert_eq!(s.badges, ["christmas2026"]);
        assert_eq!(serde_json::to_value(&s).unwrap()["gifts"]["nextHint"]["de"], "Ein Fenster …");
    }

    #[test]
    fn empty_and_broken_answers_degrade() {
        let s = ChristmasState::from_value(&json!({})).unwrap();
        assert!(!s.active && s.opened.is_empty() && s.today.is_none());
        assert_eq!(s.gifts.total, 12);
        assert!(ChristmasState::from_value(&json!("nope")).is_none());
        let s = ChristmasState::from_value(&json!({ "today": 40, "endsAt": "<b>", "gifts": { "nextHint": {} } })).unwrap();
        assert!(s.today.is_none() && s.ends_at.is_none() && s.gifts.next_hint.is_none());
    }

    #[test]
    fn rewards_and_found_answers() {
        let r = ChristmasReward::from_value(Some(&json!({ "kind": "capeColor", "id": "xmas_fir", "name": { "en": "Fir green" } }))).unwrap();
        assert_eq!((r.kind.as_str(), r.name.en.as_str()), ("capecolor", "Fir green"));
        let odd = ChristmasReward::from_value(Some(&json!({ "kind": "hat", "id": "x" }))).unwrap();
        assert_eq!(odd.kind, "other");
        assert!(ChristmasReward::from_value(Some(&json!({ "kind": "sticker", "id": "../x" }))).is_none());
        let f = GiftFound::from_value(&json!({ "found": ["gift-web-1"], "count": 12, "complete": true, "reward": { "badge": "giftHunter", "cape": "star_bearer" } }));
        assert_eq!((f.count, f.complete, f.cape.as_deref()), (12, true, Some("star_bearer")));
        let f = GiftFound::from_value(&json!({ "found": ["gift-web-1", "gift-web-2"] }));
        assert_eq!((f.count, f.complete, f.badge), (2, false, None));
    }

    #[test]
    fn presents_and_giftable_are_cleaned() {
        let p = Present::from_value(&json!({
            "id": 7, "kind": "sticker", "itemId": "xmas_cookie", "paper": "gold",
            "from": { "uuid": "7f5eb4a770b24574ad99382d42163623", "name": "Mira" }, "createdAt": "2026-12-03T10:00:00Z"
        }))
        .unwrap();
        assert_eq!((p.id.as_str(), p.paper.as_str(), p.from.unwrap().name.as_str()), ("7", "gold", "Mira"));
        assert!(Present::from_value(&json!({ "id": "x", "kind": "cape", "itemId": "a" })).is_none(), "nur übertragbare Arten");
        let odd = Present::from_value(&json!({ "id": "x", "kind": "emote", "itemId": "bell", "paper": "neon" })).unwrap();
        assert_eq!(odd.paper, "berry");
        let g = giftable_from(&json!([{ "kind": "emote", "id": "bell" }, { "kind": "emote", "id": "bell" }, { "kind": "cape", "id": "x" }, { "kind": "sticker", "id": "../x" }]));
        assert_eq!(g.len(), 1);
        let c = giftable_from_cosmetics(&json!({ "stickers": ["a", "../b"], "emotes": ["bell", { "id": "wave" }, 3] }));
        assert_eq!(c.iter().map(|g| g.id.as_str()).collect::<Vec<_>>(), ["a", "bell", "wave"]);
    }

    #[test]
    fn local_arguments_are_checked() {
        assert!(gift_arg("gift-launcher-3").is_ok());
        assert!(gift_arg("gift-launcher-9").is_err());
        assert!(LAUNCHER_GIFTS.iter().all(|g| GIFTS.contains(g)));
        assert_eq!(GIFTS.len(), 12);
    }
}
