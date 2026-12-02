//! Weihnachten gegen eine nachgebaute API: Stand, Türchen, Geschenke, Wichteln.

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
                "active": true, "endsAt": "2027-01-06T23:00:00Z", "today": 3, "doors": [1, 2],
                "gifts": { "total": 12, "found": ["gift-web-1"], "nextHint": { "de": "Ein Fenster …", "en": "A window …", "es": "Una ventana …" } },
                "badges": [] })),
            ("POST", "/v1/me/christmas/doors/3") => Response::json(200, json!({ "doors": [1, 2, 3], "reward": { "kind": "emote", "id": "xmas_bell", "name": { "en": "Bell" } } })),
            ("POST", "/v1/me/christmas/doors/9") => Response::error(409, "door_too_early"),
            ("POST", "/v1/me/christmas/gifts/gift-launcher-1") => Response::json(200, json!({ "found": ["gift-web-1", "gift-launcher-1"], "count": 2, "complete": false })),
            ("GET", "/v1/me/christmas/presents") => Response::json(200, json!({
                "incoming": [{ "id": 4, "kind": "sticker", "itemId": "xmas_cookie", "paper": "fir", "from": { "uuid": FRIEND, "name": "Mira" } }, { "id": "x", "kind": "cape", "itemId": "a" }],
                "outgoing": [] })),
            ("GET", "/v1/me/cosmetics") => Response::json(200, json!({ "equipped": {}, "emotes": ["xmas_bell"], "stickers": ["xmas_cookie"] })),
            ("POST", "/v1/me/christmas/presents") => Response::empty(204),
            ("POST", "/v1/me/christmas/presents/4/unwrap") => Response::json(200, json!({ "reward": { "kind": "sticker", "id": "xmas_cookie" } })),
            ("POST", "/v1/me/christmas/presents/5/unwrap") => Response::error(409, "present_too_early"),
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
    assert_eq!((state.active, state.today, state.opened.as_slice()), (true, Some(3), [1u8, 2].as_slice()));

    let opened = launcher.christmas_open_door(3).await.unwrap();
    assert_eq!((opened.opened.len(), opened.reward.unwrap().kind.as_str()), (3, "emote"));
    assert_eq!(launcher.christmas_open_door(9).await.unwrap_err().message_code(), "trsApi.door_too_early");
    assert!(launcher.christmas_open_door(25).await.is_err());
    assert!(server.hits("POST", "/v1/me/christmas/doors/25").is_empty());

    let found = launcher.christmas_find_gift("gift-launcher-1").await.unwrap();
    assert_eq!((found.count, found.complete), (2, false));
    assert!(launcher.christmas_find_gift("gift-nowhere").await.is_err());
    assert!(server.hits("POST", "/v1/me/christmas/gifts/gift-nowhere").is_empty());

    let presents = launcher.christmas_presents().await.unwrap();
    assert_eq!(presents.incoming.len(), 1, "nicht übertragbare Arten fallen weg");
    assert_eq!(presents.giftable.len(), 2, "Sammlung als Ersatz");

    launcher.christmas_send_present(FRIEND, "sticker", "xmas_cookie", "gold").await.unwrap();
    assert_eq!(
        server.hits("POST", "/v1/me/christmas/presents")[0].json(),
        json!({ "to": FRIEND, "kind": "sticker", "itemId": "xmas_cookie", "paper": "gold" })
    );
    assert!(launcher.christmas_send_present("nope", "sticker", "a", "gold").await.is_err());
    assert!(launcher.christmas_send_present(FRIEND, "cape", "a", "gold").await.is_err());
    assert!(launcher.christmas_send_present(FRIEND, "sticker", "a", "neon").await.is_err());

    assert_eq!(launcher.christmas_unwrap_present("4").await.unwrap().unwrap().id, "xmas_cookie");
    assert_eq!(launcher.christmas_unwrap_present("5").await.unwrap_err().message_code(), "trsApi.present_too_early");
}

#[tokio::test]
async fn older_api_means_nothing_going_on() {
    let server = server(false).await;
    let (_dir, launcher) = launcher(&server, &[ACC]).await;
    assert!(!launcher.christmas_state().await.unwrap().active);
    let presents = launcher.christmas_presents().await.unwrap();
    assert!(presents.incoming.is_empty() && presents.giftable.is_empty());
}
