//! Messages from hosts. Anyone may send one; only the coordinator reads them.

use super::{
    AppState,
    error::ApiError,
    parse,
    session::{check_origin, require_reader, require_writer},
};
use crate::domain::request::FieldError;
use crate::domain::types::{Minute, Window};
use crate::store::MessageKind;
use axum::{
    Json,
    body::Bytes,
    extract::{State, rejection::BytesRejection},
    http::{HeaderMap, StatusCode},
};
use chrono::{DateTime, Duration, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use std::sync::Mutex;

const MAX_SHOP: usize = 40;
const MAX_PER_MINUTE: usize = 10;

/// A small limit for the whole server, enough for one local demo.
#[derive(Default)]
pub struct Limiter(Mutex<Vec<DateTime<Utc>>>);

impl Limiter {
    fn admit(&self, now: DateTime<Utc>) -> bool {
        let mut recent = self.0.lock().unwrap_or_else(|poison| poison.into_inner());
        recent.retain(|at| now - *at < Duration::minutes(1));
        let admitted = recent.len() < MAX_PER_MINUTE;
        if admitted {
            recent.push(now);
        }
        admitted
    }
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
enum HostMessage {
    Offer {
        shop: String,
        start: String,
        end: String,
        free: bool,
        may_list: bool,
    },
    Remove {
        shop: String,
    },
}

/// The answer is the same whether or not the shop is known, so this route
/// can't be used to find out which shops are being reviewed.
pub async fn send(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    check_origin(&state, &headers)?;
    // Without a coordinator nobody could ever read it.
    if state.secret.is_none() {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "no_coordinator",
            "This site can’t take messages yet, because no coordinator is set up.",
        ));
    }
    let message: HostMessage = parse(&headers, body)?;
    let mut errors = Vec::new();
    let mut reject = |path: &str, code, message: &str| {
        errors.push(FieldError {
            path: path.into(),
            code,
            message: message.into(),
        });
    };
    let (shop, kind) = match message {
        HostMessage::Remove { shop } => (shop, Some(MessageKind::Remove)),
        HostMessage::Offer {
            shop,
            start,
            end,
            free,
            may_list,
        } => {
            let hours = Minute::parse(&start)
                .zip(Minute::parse(&end))
                .and_then(|(start, end)| Window::new(start, end));
            if hours.is_none() {
                reject(
                    "end",
                    "invalid_hours",
                    "Choose an end time that is after the start time.",
                );
            }
            if !free {
                reject(
                    "free",
                    "free_access_required",
                    "We can only list seats that are free to use.",
                );
            }
            if !may_list {
                reject(
                    "may_list",
                    "permission_required",
                    "We can only show your seat if you agree to it.",
                );
            }
            (shop, hours.map(MessageKind::Offer))
        }
    };
    let shop = shop.split_whitespace().collect::<Vec<_>>().join(" ");
    let length = shop.chars().count();
    if !(2..=MAX_SHOP).contains(&length) || shop.chars().any(char::is_control) {
        reject(
            "shop",
            "invalid_shop",
            "Enter the name of your shop, up to 40 letters.",
        );
    }
    let (Some(kind), true) = (kind, errors.is_empty()) else {
        return Err(ApiError::fields(errors));
    };
    let now = state.clock.now();
    if !state.limiter.admit(now) {
        return Err(ApiError::too_many(60));
    }
    state.store.add_message(shop, kind, now).await?;
    Ok((StatusCode::CREATED, Json(json!({"received": true}))))
}

pub async fn list(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    require_reader(&state, &headers).await?;
    let messages: Vec<Value> = state
        .store
        .messages()
        .await?
        .into_iter()
        .map(|message| {
            let (kind, hours) = match message.kind {
                MessageKind::Offer(hours) => ("offer", Some(hours.pair())),
                MessageKind::Remove => ("remove", None),
            };
            let (graph, stop) = message.place.unzip();
            json!({
                "id": message.id,
                "shop": message.shop,
                "kind": kind,
                "hours": hours,
                "graph_id": graph,
                "stop_id": stop,
                "records": message.records,
                "recorded_utc": message.recorded_utc,
            })
        })
        .collect();
    Ok(Json(json!({ "messages": messages })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Done {
    id: i64,
}

pub async fn done(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<StatusCode, ApiError> {
    require_writer(&state, &headers).await?;
    let request: Done = parse(&headers, body)?;
    state.store.close_message(request.id).await?;
    Ok(StatusCode::NO_CONTENT)
}
