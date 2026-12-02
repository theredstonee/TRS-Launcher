//! Weihnachten (§45) gegen eine nachgebaute API: Stand, Türchen, Geschenke, Wichteln.

use std::sync::atomic::AtomicUsize;

use serde_json::json;

use super::testkit::{MockServer, Response};
use super::tests::{ACC, auth_routes, launcher};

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
