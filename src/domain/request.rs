//! Conversion of a walker's request to a validated [`Trip`].

use super::types::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeSet;

pub const MAX_PREFERENCE_M: u64 = 100_000;
pub const MAX_SKIPS: usize = 32;

/// Fields stay loosely typed so that every problem is reported at once,
/// next to the input that caused it. Unknown fields are still refused.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PlanRequest {
    pub graph_id: String,
    pub date: String,
    pub trip: TripRequest,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TripRequest {
    pub from: String,
    pub to: String,
    pub out: [String; 2],
    pub back: [String; 2],
    pub max_gap_m: Value,
    #[serde(default)]
    pub budget_m: Value,
    pub avoid_stairs: bool,
    pub skip_stops: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct FieldError {
    pub path: String,
    pub code: &'static str,
    pub message: String,
}

fn field(path: &str, code: &'static str, message: impl Into<String>) -> FieldError {
    FieldError {
        path: path.into(),
        code,
        message: message.into(),
    }
}

pub fn validate(request: &PlanRequest, topology: &Topology) -> Result<Trip, Vec<FieldError>> {
    let mut errors = Vec::new();
    let trip = &request.trip;

    if parse_date(&request.date) != Some(topology.date) {
        errors.push(field(
            "date",
            "unsupported_date",
            format!(
                "This example only covers {}.",
                topology.date.format("%-d %B %Y")
            ),
        ));
    }
    if trip.from != topology.from {
        let label = topology.label(&topology.from);
        errors.push(field(
            "trip.from",
            "unsupported_endpoint",
            format!("Start from {label}."),
        ));
    }
    if trip.to != topology.to {
        let label = topology.label(&topology.to);
        errors.push(field(
            "trip.to",
            "unsupported_endpoint",
            format!("Choose {label}."),
        ));
    }

    let out = window("trip.out", &trip.out, &mut errors);
    let back = window("trip.back", &trip.back, &mut errors);
    if let (Some(out), Some(back)) = (out, back)
        && back.start < out.end
    {
        errors.push(field(
            "trip.back[0]",
            "before_out_end",
            format!("Start your return at or after {}.", clock(out.end)),
        ));
    }

    let max_gap = metres("trip.max_gap_m", &trip.max_gap_m, &mut errors);
    let budget = if trip.budget_m.is_null() {
        None
    } else {
        metres("trip.budget_m", &trip.budget_m, &mut errors)
    };

    if trip.skip_stops.len() > MAX_SKIPS {
        errors.push(field(
            "trip.skip_stops",
            "too_many",
            "Skip at most 32 places.",
        ));
    }
    let mut skip = BTreeSet::new();
    for (index, stop) in trip.skip_stops.iter().enumerate().take(MAX_SKIPS) {
        let path = format!("trip.skip_stops[{index}]");
        if !topology.is_intermediate(stop) {
            errors.push(field(
                &path,
                "unknown_stop",
                "This place isn’t on the route.",
            ));
        } else if !skip.insert(stop.clone()) {
            errors.push(field(
                &path,
                "duplicate_stop",
                "This place is listed twice.",
            ));
        }
    }

    match (out, back, max_gap) {
        (Some(out), Some(back), Some(max_gap)) if errors.is_empty() => Ok(Trip {
            from: trip.from.clone(),
            to: trip.to.clone(),
            out,
            back,
            max_gap,
            budget,
            avoid_stairs: trip.avoid_stairs,
            skip,
        }),
        _ => Err(errors),
    }
}

/// "10:15 am", keeping the minutes because it echoes a form field.
fn clock(minute: Minute) -> String {
    let hour = minute.0 / 60;
    let twelve = if hour.is_multiple_of(12) {
        12
    } else {
        hour % 12
    };
    format!(
        "{twelve}:{:02} {}",
        minute.0 % 60,
        if hour < 12 { "am" } else { "pm" }
    )
}

fn window(path: &str, pair: &[String; 2], errors: &mut Vec<FieldError>) -> Option<Window> {
    let mut time = |index: usize| {
        let parsed = Minute::parse(&pair[index]);
        if parsed.is_none() {
            errors.push(field(
                &format!("{path}[{index}]"),
                "invalid_time",
                "Enter a time such as 10:15.",
            ));
        }
        parsed
    };
    let (start, end) = (time(0), time(1));
    let window = Window::new(start?, end?);
    if window.is_none() {
        errors.push(field(
            &format!("{path}[1]"),
            "end_before_start",
            "The end must be later than the start.",
        ));
    }
    window
}

fn metres(path: &str, value: &Value, errors: &mut Vec<FieldError>) -> Option<Mm> {
    let parsed = value
        .as_u64()
        .filter(|m| (1..=MAX_PREFERENCE_M).contains(m))
        .and_then(Mm::from_metres);
    if parsed.is_none() {
        errors.push(field(
            path,
            "invalid_distance",
            "Enter a whole number of metres from 1 to 100,000.",
        ));
    }
    parsed
}
