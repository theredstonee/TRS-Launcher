//! Weihnachten (§45) gegen eine nachgebaute API: Stand, Türchen, Geschenke, Wichteln.

use std::sync::atomic::AtomicUsize;

use serde_json::json;

use super::testkit::{MockServer, Response};
use super::tests::{ACC, auth_routes, launcher};
use super::christmas::{ChristmasState, Present, Presents, decode_live};
use super::live::LiveEvent;

const FRIEND: &str = "7f5eb4a770b24574ad99382d42163623";

async fn server(with_christmas: bool) -> MockServer {
    let issued = AtomicUsize::new(0);
    MockServer::start(move |req| {
        if let Some(r) = auth_routes(req, &issued, "mc-token") {
            return r;
        }
        let path = req.path.split('?').next().unwrap_or_default();
        if !with_christmas {
            return Response::error(404, "not_found");
        }
        match (req.method.as_str(), path) {
            ("GET", "/v1/me/christmas") => Response::json(200, json!({
                "active": true, "doorsActive": true, "endsAt": "2027-01-06T23:00:00.000Z", "today": 3,
                "doors": [{ "door": 1, "big": false, "state": "open", "openedAt": "2026-12-01T10:00:00.000Z" }, { "door": 3, "big": false, "state": "today" }],
                "gifts": { "total": 12, "found": ["gift-web-1"], "hints": [{ "id": "gift-launcher-1", "place": "launcher", "hint": { "de": "Ein Fenster …", "en": "A window …", "es": "Una ventana …" } }] },
                "badges": [], "presents": { "unopened": 1, "unwrapFrom": "2026-12-23T23:00:00.000Z", "canUnwrap": false } })),
            ("POST", "/v1/me/christmas/doors/3") => Response::json(200, json!({ "door": 3, "openedAt": "2026-12-03T10:00:00.000Z",
                "reward": { "kind": "emote", "id": "bell_jingle", "name": { "en": "Bell" }, "transferable": true, "available": true } })),
            ("POST", "/v1/me/christmas/doors/9") => Response::error(409, "door_early"),
            ("POST", "/v1/me/christmas/gifts/gift-launcher-1") => Response::json(200, json!({ "found": ["gift-web-1", "gift-launcher-1"], "count": 2, "complete": false })),
            ("GET", "/v1/me/christmas/presents") => Response::json(200, json!({
                "received": [{ "id": "64f0a1b2c3d4e5f607182930", "kind": "sticker", "item": null, "paper": 1, "from": { "uuid": FRIEND, "name": "Mira" }, "canUnwrap": false },
                             { "id": "x", "kind": "cosmetic" }],
                "sent": [], "unwrapFrom": "2026-12-23T23:00:00.000Z", "canUnwrap": false,
                "giftable": [{ "kind": "emote", "id": "bell_jingle", "name": { "en": "Bell" } }], "friends": [{ "uuid": FRIEND, "name": "Mira" }] })),
            ("POST", "/v1/me/christmas/presents") => Response::json(201, json!({ "id": "64f0a1b2c3d4e5f607182931", "kind": "emote" })),
            ("POST", "/v1/me/christmas/presents/64f0a1b2c3d4e5f607182930/unwrap") => Response::json(200, json!({
                "present": { "id": "64f0a1b2c3d4e5f607182930", "kind": "sticker", "item": { "id": "xmas_snowball", "name": { "en": "Snowball" } } },
                "reward": { "kind": "sticker", "id": "xmas_snowball", "name": { "en": "Snowball" }, "transferable": true, "available": true } })),
            ("POST", "/v1/me/christmas/presents/5/unwrap") => Response::error(409, "too_early"),
            _ => Response::error(404, "not_found"),
        }
    })
    .await
}

#[tokio::test]
async fn doors_gifts_and_presents() {
    let server = server(true).await;
    let (_dir, launcher) = launcher(&server, &[ACC]).await;

    let state = launcher.christmas_state().await.unwrap();
    assert_eq!((state.active, state.today, state.doors.len()), (true, 3, 2));
    assert_eq!(state.gifts.hints[0].id, "gift-launcher-1");

    let opened = launcher.christmas_open_door(3).await.unwrap();
    assert_eq!(opened.reward.unwrap().kind, "emote");
    assert_eq!(launcher.christmas_open_door(9).await.unwrap_err().message_code(), "trsApi.door_early");
    assert!(launcher.christmas_open_door(25).await.is_err());
    assert!(server.hits("POST", "/v1/me/christmas/doors/25").is_empty());

    let found = launcher.christmas_find_gift("gift-launcher-1").await.unwrap();
    assert_eq!((found.count, found.complete), (2, false));
    assert!(launcher.christmas_find_gift("gift-nowhere").await.is_err());
    assert!(server.hits("POST", "/v1/me/christmas/gifts/gift-nowhere").is_empty());

    let presents = launcher.christmas_presents().await.unwrap();
    assert_eq!((presents.received.len(), presents.giftable.len(), presents.friends.len()), (1, 1, 1));

    launcher.christmas_send_present(FRIEND, "emote", "bell_jingle", 2).await.unwrap();
    assert_eq!(
        server.hits("POST", "/v1/me/christmas/presents")[0].json(),
        json!({ "to": FRIEND, "kind": "emote", "item": "bell_jingle", "paper": 2 })
    );
    assert!(launcher.christmas_send_present("nope", "emote", "a", 0).await.is_err());
    assert!(launcher.christmas_send_present(FRIEND, "cosmetic", "a", 0).await.is_err());
    assert!(launcher.christmas_send_present(FRIEND, "emote", "a", 3).await.is_err());

    let un = launcher.christmas_unwrap_present("64f0a1b2c3d4e5f607182930").await.unwrap();
    assert_eq!(un.reward.unwrap().id, "xmas_snowball");
    assert_eq!(un.present.unwrap().item.unwrap().id, "xmas_snowball");
    assert_eq!(launcher.christmas_unwrap_present("5").await.unwrap_err().message_code(), "trsApi.too_early");
}

#[tokio::test]
async fn older_api_means_nothing_going_on() {
    let server = server(false).await;
    let (_dir, launcher) = launcher(&server, &[ACC]).await;
    assert!(!launcher.christmas_state().await.unwrap().active);
    let presents = launcher.christmas_presents().await.unwrap();
    assert!(presents.received.is_empty() && presents.giftable.is_empty());
}

fn fx(name: &str) -> serde_json::Value {
    let raw = match name {
        "christmas-active" => include_str!("fixtures/christmas/christmas-active.json"),
        "christmas-found-all" => include_str!("fixtures/christmas/christmas-found-all.json"),
        "christmas-inactive" => include_str!("fixtures/christmas/christmas-inactive.json"),
        "door-opened" => include_str!("fixtures/christmas/door-opened.json"),
        "door-early" => include_str!("fixtures/christmas/door-early.json"),
        "door-again" => include_str!("fixtures/christmas/door-again.json"),
        "door-unknown" => include_str!("fixtures/christmas/door-unknown.json"),
        "gift-partial" => include_str!("fixtures/christmas/gift-partial.json"),
        "gift-complete" => include_str!("fixtures/christmas/gift-complete.json"),
        "presents-alice" => include_str!("fixtures/christmas/presents-alice.json"),
        "presents-bob" => include_str!("fixtures/christmas/presents-bob.json"),
        "present-created" => include_str!("fixtures/christmas/present-created.json"),
        "unwrap-early" => include_str!("fixtures/christmas/unwrap-early.json"),
        "not-owned" => include_str!("fixtures/christmas/not-owned.json"),
        "not-transferable" => include_str!("fixtures/christmas/not-transferable.json"),
        "invalid-recipient" => include_str!("fixtures/christmas/invalid-recipient.json"),
        "event-inactive" => include_str!("fixtures/christmas/event-inactive.json"),
        "sse-update" => include_str!("fixtures/christmas/sse-update.json"),
        other => panic!("fixture {other}"),
    };
    serde_json::from_str(raw).unwrap()
}

fn reply(name: &str) -> Response {
    let f = fx(name);
    Response::json(f["status"].as_u64().unwrap() as u16, f["body"].clone())
}

#[tokio::test]
async fn real_api_answers() {
    let issued = AtomicUsize::new(0);
    let server = MockServer::start(move |req| {
        if let Some(r) = auth_routes(req, &issued, "mc-token") {
            return r;
        }
        let path = req.path.split('?').next().unwrap_or_default();
        match (req.method.as_str(), path) {
            ("GET", "/v1/me/christmas") => reply("christmas-found-all"),
            ("POST", "/v1/me/christmas/doors/2") => reply("door-opened"),
            ("POST", "/v1/me/christmas/doors/3") => reply("door-early"),
            ("POST", "/v1/me/christmas/doors/4") => reply("door-again"),
            ("POST", "/v1/me/christmas/doors/5") => reply("event-inactive"),
            ("POST", "/v1/me/christmas/gifts/gift-web-1") => reply("gift-partial"),
            ("POST", "/v1/me/christmas/gifts/gift-client-1") => reply("gift-complete"),
            ("GET", "/v1/me/christmas/presents") => reply("presents-bob"),
            ("POST", "/v1/me/christmas/presents") => reply("present-created"),
            ("POST", "/v1/me/christmas/presents/c47f63224632a20e15f9cb22/unwrap") => reply("unwrap-early"),
            _ => Response::error(404, "not_found"),
        }
    })
    .await;
    let (_dir, launcher) = launcher(&server, &[ACC]).await;

    let s = launcher.christmas_state().await.unwrap();
    assert_eq!((s.active, s.doors.len(), s.today, s.gifts.found.len(), s.gifts.hints.len()), (true, 24, 2, 12, 12));
    assert_eq!(s.doors.iter().filter(|d| d.reward.is_some()).count(), 2);
    assert_eq!(s.doors[0].opens_at.as_deref(), Some("2026-11-30T23:00:00.000Z"));
    assert_eq!(s.presents.unwrap_from.as_deref(), Some("2026-12-23T23:00:00.000Z"));
    assert!(s.badges.contains(&"gifthunter".to_owned()));

    let o = launcher.christmas_open_door(2).await.unwrap();
    assert_eq!(o.reward.as_ref().map(|r| (r.kind.as_str(), r.id.as_str(), r.transferable)), Some(("cape", "xmas_fir_green", true)));
    assert_eq!(o.reward.unwrap().name.de, "Tannengrün");
    assert_eq!(launcher.christmas_open_door(3).await.unwrap_err().message_code(), "trsApi.door_early");
    assert_eq!(launcher.christmas_open_door(4).await.unwrap_err().message_code(), "trsApi.door_opened");
    assert_eq!(launcher.christmas_open_door(5).await.unwrap_err().message_code(), "trsApi.event_inactive");

    let g = launcher.christmas_find_gift("gift-web-1").await.unwrap();
    assert_eq!((g.count, g.complete, g.badge, g.cape), (7, false, None, None));
    let g = launcher.christmas_find_gift("gift-client-1").await.unwrap();
    assert_eq!((g.count, g.complete, g.badge.as_deref(), g.cape.as_deref()), (12, true, Some("gifthunter"), Some("xmas_star_bearer")));

    let p = launcher.christmas_presents().await.unwrap();
    assert_eq!((p.received.len(), p.sent.len(), p.giftable.len(), p.friends.len()), (2, 0, 0, 1));
    assert!(p.received.iter().all(|r| r.item.is_none() && !r.can_unwrap));
    assert_eq!(p.received[0].from.as_ref().unwrap().name, "TestAlice");
    assert_eq!(p.received.iter().map(|r| r.paper).collect::<Vec<_>>(), vec![2, 1]);

    launcher.christmas_send_present("b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "sticker", "xmas_snowball", 1).await.unwrap();
    assert_eq!(launcher.christmas_unwrap_present("c47f63224632a20e15f9cb22").await.unwrap_err().message_code(), "trsApi.too_early");
}

#[test]
fn real_views_and_events() {
    let sent = fx("presents-alice");
    let p = Presents::from_value(&sent["body"]);
    assert_eq!((p.received.len(), p.sent.len()), (0, 2));
    assert!(p.sent.iter().all(|x| x.item.is_some() && x.to.is_some()));

    let created = Present::from_value(&fx("present-created")["body"]).unwrap();
    assert_eq!((created.kind.as_str(), created.paper, created.item.unwrap().id.as_str()), ("sticker", 1, "xmas_snowball"));

    let off = ChristmasState::from_value(&fx("christmas-inactive")["body"]).unwrap();
    assert!(!off.active && !off.doors_active && off.doors.len() == 24);

    let data = fx("sse-update").to_string();
    match decode_live("christmas_updated", &data).unwrap() {
        LiveEvent::ChristmasUpdated(s) => assert_eq!((s.active, s.doors.len(), s.gifts.total), (true, 24, 12)),
        other => panic!("{other:?}"),
    }
}
