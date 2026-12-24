//! Coordinator routes. Drafting is advisory; only `review` changes a record.

use super::{
    AppState,
    error::ApiError,
    parse,
    session::{require_reader, require_writer},
};
use crate::domain::fixture::PHARMACY_ID;
use crate::domain::request::FieldError;
use crate::domain::review::{ALL_ACTIONS, ReviewRequest};
use crate::domain::types::parse_date;
use crate::draft::{Draft, NoteContext};
use crate::store::Accepted;
use axum::{
    Json,
    body::Bytes,
    extract::{Query, State, rejection::BytesRejection},
    http::HeaderMap,
};
use serde::Deserialize;
use serde_json::{Value, json};

const MAX_NOTE: usize = 2_000;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Area {
    graph_id: Option<String>,
}

pub async fn offers(
    State(state): State<AppState>,
    Query(area): Query<Area>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    require_reader(&state, &headers).await?;
    let view = state
        .store
        .review_view(area.graph_id.as_deref().unwrap_or(PHARMACY_ID))
        .await?;
    let topology = &view.snapshot.topology;
    let offers: Vec<Value> = view
        .snapshot
        .offers
        .iter()
        .map(|offer| {
            let actions: Vec<Value> = ALL_ACTIONS
                .iter()
                .filter(|action| action.next(offer.state).is_some())
                .map(|action| json!({"action": action, "reasons": action.reasons()}))
                .collect();
            let records = view.records.iter().find(|(stop, _)| *stop == offer.stop);
            json!({
                "stop_id": offer.stop,
                "label": topology.label(&offer.stop),
                "date": offer.date.to_string(),
                "state": offer.state,
                "start": offer.start.map(|m| m.hhmm()),
                "end": offer.end.map(|m| m.hhmm()),
                "expires": offer.expires.map(|m| m.hhmm()),
                "permission": offer.permission,
                "purchase": offer.purchase,
                "disputed": offer.disputed,
                "actions": actions,
                "records": records.and_then(|(_, records)| records.as_ref()),
            })
        })
        .collect();
    Ok(Json(json!({
        "graph_id": topology.graph_id,
        "mode": "simulation",
        "epoch": view.snapshot.epoch,
        "revision": view.snapshot.revision,
        "date": topology.date.to_string(),
        "zone": topology.zone.name(),
        "offers": offers,
        "events": view.events,
    })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct DraftRequest {
    graph_id: String,
    stop_id: String,
    date: String,
    zone: String,
    note: String,
}

pub async fn draft(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<Json<Draft>, ApiError> {
    require_writer(&state, &headers).await?;
    let request: DraftRequest = parse(&headers, body)?;
    let snapshot = state.store.graph(&request.graph_id).await?.snapshot;
    let topology = &snapshot.topology;
    if snapshot.offer(&request.stop_id).is_none() {
        return Err(ApiError::not_found("This stop isn’t available."));
    }
    let mut errors = Vec::new();
    let mut reject = |path: &str, code, message: &str| {
        errors.push(FieldError {
            path: path.into(),
            code,
            message: message.into(),
        });
    };
    if parse_date(&request.date) != Some(topology.date) {
        reject(
            "date",
            "wrong_date",
            "The date must match the simulated day.",
        );
    }
    if request.zone != topology.zone.name() {
        reject(
            "zone",
            "wrong_zone",
            "The time zone must match the simulated area.",
        );
    }
    if request.note.trim().is_empty() || request.note.chars().count() > MAX_NOTE {
        reject(
            "note",
            "invalid_note",
            "Enter a message of up to 2,000 characters.",
        );
    }
    if !errors.is_empty() {
        return Err(ApiError::fields(errors));
    }
    let context = NoteContext {
        date: topology.date,
        zone: topology.zone.name().into(),
    };
    Ok(Json(state.drafter.draft(&request.note, &context).await))
}

pub async fn review(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<Json<Accepted>, ApiError> {
    require_writer(&state, &headers).await?;
    let request: ReviewRequest = parse(&headers, body)?;
    Ok(Json(state.store.review(request, state.clock.now()).await?))
}
