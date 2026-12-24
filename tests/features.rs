//! Destinations, times that work, and messages from hosts, over the real router.

use axum::{
    Router,
    body::Body,
    http::{Request, header},
};
use chrono::{Duration, TimeZone, Utc};
use http_body_util::BodyExt;
use restrelay::{
    clock::Clock,
    domain::fixture::{AREAS, Fixture},
    draft::Drafter,
    http::{AppState, router},
    store::{Store, reset_demo},
};
use rusqlite::Connection;
use serde_json::{Value, json};
use std::path::PathBuf;
use tempfile::TempDir;
use tower::ServiceExt;

const ORIGIN: &str = "http://127.0.0.1:8080";
const SECRET: &str = "test-only-reviewer-secret";

struct Demo {
    dir: TempDir,
    app: Router,
    clock: Clock,
    cookie: String,
    csrf: String,
}

fn build(dir: &TempDir, clock: &Clock, secret: Option<&str>) -> Router {
    router(AppState::new(
        Store::open(&dir.path().join("demo.sqlite3")).unwrap(),
        clock.clone(),
        ORIGIN.into(),
        secret.map(String::from),
        Drafter::Manual,
        PathBuf::from("does-not-exist"),
    ))
}

impl Demo {
    fn new() -> Demo {
        let dir = tempfile::tempdir().unwrap();
        let clock = Clock::manual(Utc.with_ymd_and_hms(2031, 5, 6, 7, 8, 9).unwrap());
        let app = build(&dir, &clock, Some(SECRET));
        Demo {
            dir,
            app,
            clock,
            cookie: String::new(),
            csrf: String::new(),
        }
    }
    async fn signed_in() -> Demo {
        let mut demo = Demo::new();
        demo.sign_in().await;
        demo
    }
    async fn sign_in(&mut self) {
        let request = Request::post("/session")
            .header(header::CONTENT_TYPE, "application/json")
            .header(header::ORIGIN, ORIGIN)
            .body(Body::from(json!({"secret": SECRET}).to_string()))
            .unwrap();
        let reply = self.app.clone().oneshot(request).await.unwrap();
        let cookie = reply.headers()[header::SET_COOKIE].to_str().unwrap();
        self.cookie = cookie.split(';').next().unwrap().into();
        let bytes = reply.into_body().collect().await.unwrap().to_bytes();
        let body: Value = serde_json::from_slice(&bytes).unwrap();
        self.csrf = body["csrf_token"].as_str().unwrap().into();
    }
    async fn call(&self, request: Request<Body>) -> (u16, Value) {
        let reply = self.app.clone().oneshot(request).await.unwrap();
        let status = reply.status().as_u16();
        let bytes = reply.into_body().collect().await.unwrap().to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }
    async fn get(&self, path: &str) -> (u16, Value) {
        let request = Request::get(path).header(header::COOKIE, &self.cookie);
        self.call(request.body(Body::empty()).unwrap()).await
    }
    async fn post_from(&self, origin: &str, path: &str, body: Value) -> (u16, Value) {
        let request = Request::post(path)
            .header(header::CONTENT_TYPE, "application/json")
            .header(header::ORIGIN, origin)
            .header(header::COOKIE, &self.cookie)
            .header("x-csrf-token", &self.csrf);
        self.call(request.body(Body::from(body.to_string())).unwrap())
            .await
    }
    async fn post(&self, path: &str, body: Value) -> (u16, Value) {
        self.post_from(ORIGIN, path, body).await
    }
    async fn messages(&self) -> Vec<Value> {
        let (status, body) = self.get("/review/messages").await;
        assert_eq!(status, 200);
        body["messages"].as_array().unwrap().clone()
    }
    async fn decide(&self, graph: &str, stop: &str, change: Value) -> (u16, Value) {
        let (_, record) = self.get(&format!("/review/offers?graph_id={graph}")).await;
        let mut body = json!({
            "graph_id": graph, "stop_id": stop,
            "expected_epoch": record["epoch"], "expected_revision": record["revision"],
        });
        for (key, value) in change.as_object().unwrap() {
            body[key] = value.clone();
        }
        self.post("/review", body).await
    }
}

fn trip(graph: &str, change: impl FnOnce(&mut Value)) -> Value {
    let trip = Fixture::area(graph).unwrap().default_trip;
    let mut body = json!({"graph_id": graph, "date": "2026-12-24", "trip": trip});
    change(&mut body["trip"]);
    body
}

fn offer(shop: &str, start: &str, end: &str) -> Value {
    json!({"kind": "offer", "shop": shop, "start": start, "end": end,
           "free": true, "may_list": true})
}

fn times(body: &Value, leg: &str) -> Vec<String> {
    body["options"]
        .as_array()
        .unwrap()
        .iter()
        .map(|option| option[leg][0].as_str().unwrap().to_string())
        .collect()
}

#[tokio::test]
async fn every_destination_is_listed_and_plans() {
    let demo = Demo::new();
    let (status, body) = demo.get("/destinations").await;
    assert_eq!(status, 200);
    let areas = body["destinations"].as_array().unwrap();
    assert_eq!(areas.len(), AREAS.len());
    for (area, (id, expected)) in areas.iter().zip([
        ("pharmacy", "over_gap"),
        ("market", "fits"),
        ("clinic", "fits"),
    ]) {
        assert_eq!(area["graph_id"], id);
        assert_eq!(area["seats"].as_array().unwrap().len(), 1, "{id}");
        let (_, plan) = demo.post("/plan", trip(id, |_| {})).await;
        assert_eq!(plan["status"], expected, "{id}");
    }
}

#[tokio::test]
async fn stairs_change_the_market_route() {
    let demo = Demo::new();
    let limit = |t: &mut Value| t["max_gap_m"] = json!(180);
    let (_, avoiding) = demo.post("/plan", trip("market", limit)).await;
    assert_eq!(avoiding["total_m"], 440);
    let (_, using) = demo
        .post(
            "/plan",
            trip("market", |t| {
                limit(t);
                t["avoid_stairs"] = json!(false);
            }),
        )
        .await;
    assert_eq!(using["total_m"], 360);
}

#[tokio::test]
async fn suggests_an_earlier_walk_home_that_really_fits() {
    let demo = Demo::new();
    let (status, body) = demo.post("/suggest", trip("pharmacy", |_| {})).await;
    assert_eq!(status, 200);
    assert_eq!(times(&body, "back"), ["10:30", "10:45"]);
    for option in body["options"].as_array().unwrap() {
        assert_eq!(option["change"], "home");
        let (_, plan) = demo
            .post(
                "/plan",
                trip("pharmacy", |t| {
                    t["out"] = option["out"].clone();
                    t["back"] = option["back"].clone();
                }),
            )
            .await;
        assert_eq!(plan["status"], "fits");
        assert_eq!(plan["total_m"], option["total_m"]);
    }
}

#[tokio::test]
async fn moves_the_whole_trip_only_when_the_walk_home_cannot_help() {
    let demo = Demo::new();
    let afternoon = trip("clinic", |t| {
        t["out"] = json!(["14:00", "14:15"]);
        t["back"] = json!(["15:00", "15:15"]);
    });
    let (_, body) = demo.post("/suggest", afternoon).await;
    assert_eq!(times(&body, "out"), ["11:15", "11:30", "11:45"]);
    assert_eq!(times(&body, "back"), ["12:15", "12:30", "12:45"]);
    assert_eq!(body["options"][0]["change"], "both");

    let (_, none) = demo
        .post("/suggest", trip("pharmacy", |t| t["max_gap_m"] = json!(50)))
        .await;
    assert_eq!(none["options"], json!([]));
    let (status, _) = demo
        .post("/suggest", trip("pharmacy", |t| t["max_gap_m"] = json!(0)))
        .await;
    assert_eq!(status, 422);
}

#[tokio::test]
async fn a_host_message_reaches_walkers_only_through_the_coordinator() {
    let demo = Demo::signed_in().await;
    let (status, body) = demo
        .post("/messages", offer("the  tailor", "10:45", "12:15"))
        .await;
    assert_eq!((status, &body), (201, &json!({"received": true})));
    // An unknown shop gets the same answer, so nothing is revealed.
    let unknown = demo
        .post("/messages", offer("Shoe shop", "11:00", "12:00"))
        .await;
    assert_eq!(unknown, (201, body));
    let (_, plan) = demo.post("/plan", trip("pharmacy", |_| {})).await;
    assert_eq!(
        (&plan["status"], &plan["revision"]),
        (&json!("over_gap"), &json!(1))
    );

    let messages = demo.messages().await;
    assert_eq!(messages.len(), 2);
    assert_eq!(messages[1]["stop_id"], Value::Null);
    let sent = &messages[0];
    assert_eq!(
        (&sent["graph_id"], &sent["stop_id"]),
        (&json!("pharmacy"), &json!("T"))
    );
    let approval = json!({
        "action": "approve", "reason_code": "terms_verified",
        "terms": {"date": "2026-12-24", "start": "10:45", "end": "12:15", "expires": "12:15",
                  "permission": true, "purchase": false},
        "evidence_ref": sent["records"]["terms"]["ref"],
        "consent_ref": sent["records"]["permission"]["ref"],
    });

    // Another stop can't borrow this message, and its hours can't be stretched.
    let (status, _) = demo.decide("market", "C", approval.clone()).await;
    assert_eq!(status, 422);
    let mut longer = approval.clone();
    longer["terms"]["end"] = json!("17:00");
    assert_eq!(demo.decide("pharmacy", "T", longer).await.0, 422);
    let mut no_consent = approval.clone();
    no_consent["terms"]["permission"] = json!(null);
    assert_eq!(demo.decide("pharmacy", "T", no_consent).await.0, 422);

    let (status, accepted) = demo.decide("pharmacy", "T", approval.clone()).await;
    assert_eq!((status, &accepted["state"]), (200, &json!("approved")));
    let (_, plan) = demo.post("/plan", trip("pharmacy", |_| {})).await;
    assert_eq!(
        (&plan["status"], &plan["total_m"]),
        (&json!("fits"), &json!(500))
    );
    assert_eq!(
        demo.messages().await.len(),
        1,
        "an approved message is dealt with"
    );

    // Permission given before a withdrawal can't be used again.
    for (action, reason) in [("withdraw", "host_requested"), ("reopen", "new_review")] {
        let change = json!({"action": action, "reason_code": reason});
        assert_eq!(demo.decide("pharmacy", "T", change).await.0, 200);
    }
    assert_eq!(demo.decide("pharmacy", "T", approval).await.0, 422);
}

#[tokio::test]
async fn a_removal_request_changes_nothing_until_it_is_acted_on() {
    let demo = Demo::signed_in().await;
    let remove = json!({"kind": "remove", "shop": "Bakery"});
    assert_eq!(demo.post("/messages", remove).await.0, 201);
    let (_, before) = demo.post("/plan", trip("pharmacy", |_| {})).await;
    assert_eq!(before["total_m"], 460);
    assert_eq!(demo.messages().await[0]["kind"], "remove");
    let withdraw = json!({"action": "withdraw", "reason_code": "host_requested"});
    assert_eq!(demo.decide("pharmacy", "B", withdraw).await.0, 200);
    let (_, after) = demo.post("/plan", trip("pharmacy", |_| {})).await;
    assert_eq!(after["total_m"], 440);
    assert!(demo.messages().await.is_empty());
}

#[tokio::test]
async fn messages_are_checked_limited_and_private() {
    let mut demo = Demo::new();
    assert_eq!(demo.get("/review/messages").await.0, 401);
    let done = json!({"id": 1});
    assert_eq!(
        demo.post("/review/messages/done", done.clone()).await.0,
        401
    );
    let good = offer("Tailor", "11:00", "12:00");
    let elsewhere = demo.post_from("http://evil.example", "/messages", good.clone());
    assert_eq!(elsewhere.await.0, 403);

    for (field, value) in [
        ("shop", json!(" ")),
        ("shop", json!("x".repeat(41))),
        ("end", json!("11:00")),
        ("start", json!("soon")),
        ("free", json!(false)),
        ("may_list", json!(false)),
        ("phone", json!("555 0100")),
    ] {
        let mut bad = good.clone();
        bad[field] = value;
        assert_eq!(demo.post("/messages", bad).await.0, 422, "{field}");
    }
    for _ in 0..10 {
        assert_eq!(demo.post("/messages", good.clone()).await.0, 201);
    }
    assert_eq!(demo.post("/messages", good.clone()).await.0, 429);
    demo.clock.advance(Duration::seconds(61));
    assert_eq!(demo.post("/messages", good).await.0, 201);

    demo.sign_in().await;
    assert_eq!(demo.messages().await.len(), 11);
    assert_eq!(demo.post("/review/messages/done", done).await.0, 204);
    assert_eq!(demo.messages().await.len(), 10);
    let missing = demo.post("/review/messages/done", json!({"id": 999})).await;
    assert_eq!(missing.0, 404);

    // A reset clears messages along with everything else.
    reset_demo(&demo.dir.path().join("demo.sqlite3"), demo.dir.path()).unwrap();
    demo.sign_in().await;
    assert!(demo.messages().await.is_empty());
}

#[tokio::test]
async fn an_older_store_is_upgraded_without_losing_decisions() {
    let mut demo = Demo::signed_in().await;
    let withdraw = json!({"action": "withdraw", "reason_code": "host_requested"});
    assert_eq!(demo.decide("pharmacy", "B", withdraw).await.0, 200);
    Connection::open(demo.dir.path().join("demo.sqlite3"))
        .unwrap()
        .execute_batch(
            "DROP TABLE messages;
             DELETE FROM offers WHERE graph_id <> 'pharmacy';
             DELETE FROM graphs WHERE graph_id <> 'pharmacy';
             PRAGMA user_version = 1;",
        )
        .unwrap();
    demo.app = build(&demo.dir, &demo.clock, Some(SECRET));
    let (_, body) = demo.get("/destinations").await;
    assert_eq!(body["destinations"].as_array().unwrap().len(), 3);
    assert_eq!(body["destinations"][0]["revision"], 2);
    assert_eq!(body["destinations"][0]["seats"], json!([]));
}

#[tokio::test]
async fn without_a_coordinator_messages_are_refused_openly() {
    let mut demo = Demo::new();
    let removal = json!({"kind": "remove", "shop": "Bakery"});
    assert_eq!(demo.get("/destinations").await.1["takes_messages"], true);
    assert_eq!(demo.post("/messages", removal.clone()).await.0, 201);
    demo.app = build(&demo.dir, &demo.clock, None);
    assert_eq!(demo.get("/destinations").await.1["takes_messages"], false);
    let (status, body) = demo.post("/messages", removal).await;
    assert_eq!(status, 503);
    assert_eq!(body["error"]["code"], "no_coordinator");
}
