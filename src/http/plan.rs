//! Public routes. Submitted trips are answered and forgotten.

use super::{AppState, error::ApiError, parse};
use crate::domain::fixture::PHARMACY_ID;
use crate::domain::request::{PlanRequest, validate};
use crate::domain::solver::{DomainError, direct_length, solve};
use crate::domain::suggest::alternatives;
use crate::domain::types::*;
use axum::{
    Json,
    body::Bytes,
    extract::{State, rejection::BytesRejection},
    http::{HeaderMap, StatusCode},
};
use chrono::{NaiveTime, SecondsFormat, TimeZone};
use serde_json::{Map, Value, json};

const RECHECK_AFTER_S: u64 = 30;
const BASIS: &str = "Simulated host confirmation";

pub async fn health(State(state): State<AppState>) -> Result<Json<Value>, ApiError> {
    state.store.graph(PHARMACY_ID).await?;
    Ok(Json(json!({"status": "ready"})))
}

pub async fn scenario(State(state): State<AppState>) -> Result<Json<Value>, ApiError> {
    let view = state.store.graph(PHARMACY_ID).await?;
    let snapshot = &view.snapshot;
    let topology = &snapshot.topology;
    let place = |id: &str| json!({"id": id, "label": topology.label(id)});
    let places: Vec<Value> = topology
        .nodes
        .keys()
        .filter(|id| topology.is_intermediate(id) && snapshot.is_public(id))
        .map(|id| place(id))
        .collect();
    Ok(Json(json!({
        "graph_id": topology.graph_id,
        "mode": "simulation",
        "epoch": snapshot.epoch,
        "revision": snapshot.revision,
        "zone": topology.zone.name(),
        "date": topology.date.to_string(),
        "from": [place(&topology.from)],
        "to": [place(&topology.to)],
        "places": places,
        "default_trip": view.default_trip,
    })))
}

/// Every destination, with the seats that are confirmed right now.
pub async fn destinations(State(state): State<AppState>) -> Result<Json<Value>, ApiError> {
    let views = state.store.graphs().await?;
    let areas: Vec<Value> = views
        .iter()
        .map(|view| {
            let snapshot = &view.snapshot;
            let topology = &snapshot.topology;
            let place = |id: &str| json!({"id": id, "label": topology.label(id)});
            let seats: Vec<Value> = snapshot
                .offers
                .iter()
                .filter(|offer| snapshot.is_public(&offer.stop))
                .map(|offer| {
                    json!({
                        "stop": offer.stop,
                        "label": topology.label(&offer.stop),
                        "start": offer.start.map(Minute::hhmm),
                        "end": offer.end.map(Minute::hhmm),
                        "expires": offer.expires.map(Minute::hhmm),
                        "basis": BASIS,
                    })
                })
                .collect();
            json!({
                "graph_id": topology.graph_id,
                "epoch": snapshot.epoch,
                "revision": snapshot.revision,
                "zone": topology.zone.name(),
                "date": topology.date.to_string(),
                "clock": snapshot.now.hhmm(),
                "from": place(&topology.from),
                "to": place(&topology.to),
                "seats": seats,
                "default_trip": view.default_trip,
            })
        })
        .collect();
    Ok(Json(json!({
        "mode": "simulation",
        "takes_messages": state.secret.is_some(),
        "destinations": areas,
    })))
}

fn solver_failed(error: DomainError) -> ApiError {
    tracing::error!(%error, "solver failure");
    ApiError::new(
        StatusCode::INTERNAL_SERVER_ERROR,
        "unexpected",
        "Something went wrong on our side. Try again.",
    )
}

/// Times at which the same trip would fit. The request is answered, not kept.
pub async fn suggest(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<Json<Value>, ApiError> {
    let request: PlanRequest = parse(&headers, body)?;
    let snapshot = state.store.graph(&request.graph_id).await?.snapshot;
    let trip = validate(&request, &snapshot.topology).map_err(ApiError::fields)?;
    let options: Vec<Value> = alternatives(&snapshot, &trip)
        .map_err(solver_failed)?
        .into_iter()
        .map(|option| {
            json!({
                "change": option.change,
                "out": option.out.pair(),
                "back": option.back.pair(),
                "total_m": option.total.metres(),
            })
        })
        .collect();
    Ok(Json(json!({
        "epoch": snapshot.epoch,
        "revision": snapshot.revision,
        "options": options,
    })))
}

pub async fn plan(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<Json<Value>, ApiError> {
    let request: PlanRequest = parse(&headers, body)?;
    let snapshot = state.store.graph(&request.graph_id).await?.snapshot;
    let trip = validate(&request, &snapshot.topology).map_err(ApiError::fields)?;
    let plan = solve(&snapshot, &trip).map_err(solver_failed)?;

    let public = PublicNames::new(&snapshot);
    let metres = |value: Option<Mm>| value.map(Mm::metres);
    let leg = |which: Leg, score: &Option<LegScore>| {
        score
            .as_ref()
            .map(|s| public.leg(s, direct_length(which, &snapshot, &trip)))
    };
    let topology = &snapshot.topology;
    Ok(Json(json!({
        "graph_id": topology.graph_id,
        "mode": "simulation",
        "epoch": snapshot.epoch,
        "revision": snapshot.revision,
        "zone": topology.zone.name(),
        "checked_at": instant(topology, snapshot.now),
        "coverage": {
            "date": topology.date.to_string(),
            "out": trip.out.pair(),
            "back": trip.back.pair(),
        },
        "recheck_after_s": RECHECK_AFTER_S,
        "status": plan.status,
        "max_gap_m": trip.max_gap.metres(),
        "budget_m": metres(trip.budget),
        "total_m": metres(plan.total),
        "excess_m": metres(plan.excess),
        "budget_excess_m": metres(plan.budget_excess),
        "minimum_budget_shortfall_m": metres(plan.minimum_budget_shortfall),
        "depends_on": plan.depends_on,
        "reason_code": plan.reason_code,
        "reason": plan.reason,
        "notes": plan.notes,
        "labels": public.labels(&plan.out, &plan.back),
        "out": leg(Leg::Out, &plan.out),
        "back": leg(Leg::Back, &plan.back),
    })))
}

fn instant(topology: &Topology, minute: Minute) -> Option<String> {
    let time = NaiveTime::from_num_seconds_from_midnight_opt(u32::from(minute.0) * 60, 0)?;
    topology
        .zone
        .from_local_datetime(&topology.date.and_time(time))
        .single()
        .map(|instant| instant.to_rfc3339_opts(SecondsFormat::Secs, false))
}

/// Replaces unpublished stops with neutral waypoints.
struct PublicNames<'a> {
    snapshot: &'a Snapshot,
}

impl<'a> PublicNames<'a> {
    fn new(snapshot: &'a Snapshot) -> Self {
        PublicNames { snapshot }
    }
    fn hidden(&self, id: &str) -> bool {
        self.snapshot.topology.is_intermediate(id) && !self.snapshot.is_public(id)
    }
    fn id(&self, id: &str) -> String {
        if !self.hidden(id) {
            return id.to_string();
        }
        let topology = &self.snapshot.topology;
        let position = topology
            .nodes
            .keys()
            .filter(|n| self.hidden(n))
            .position(|n| n == id);
        format!("waypoint-{}", position.unwrap_or(0) + 1)
    }
    fn labels(&self, out: &Option<LegScore>, back: &Option<LegScore>) -> Map<String, Value> {
        [out, back]
            .into_iter()
            .flatten()
            .flat_map(|leg| leg.path.nodes.iter())
            .map(|id| {
                let label = if self.hidden(id) {
                    "a point on the path".to_string()
                } else {
                    self.snapshot.topology.label(id)
                };
                (self.id(id), Value::from(label))
            })
            .collect()
    }
    fn leg(&self, score: &LegScore, direct: Option<Mm>) -> Value {
        let used: Vec<Value> = score
            .used
            .iter()
            .map(|seat| {
                json!({
                    "stop": seat.stop,
                    "label": self.snapshot.topology.label(&seat.stop),
                    "start": seat.window.start.hhmm(),
                    "end": seat.window.end.hhmm(),
                    "expires": seat.expires.hhmm(),
                    "basis": BASIS,
                })
            })
            .collect();
        json!({
            "path": score.path.nodes.iter().map(|id| self.id(id)).collect::<Vec<_>>(),
            "total_m": score.total.metres(),
            "max_gap_m": score.largest.length.metres(),
            "excess_m": score.excess.metres(),
            "direct_m": direct.map(Mm::metres),
            "stretches": score
                .stretches
                .iter()
                .map(|s| json!([self.id(&s.from), self.id(&s.to), s.length.metres()]))
                .collect::<Vec<_>>(),
            "used": used,
        })
    }
}
