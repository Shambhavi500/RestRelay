//! Other times of day at which the same trip fits. Pure, like the solver.

use super::solver::{DomainError, solve};
use super::types::*;
use serde::Serialize;

const STEP: u16 = 15;
/// Time to do the errand before walking home.
const MIN_STAY: u16 = 15;
const EARLIEST: u16 = 6 * 60;
const LATEST: u16 = 20 * 60;
const MAX_OPTIONS: usize = 3;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Change {
    /// Only the walk home moves.
    Home,
    /// The whole trip moves and the stay keeps its length.
    Both,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Alternative {
    pub change: Change,
    pub out: Window,
    pub back: Window,
    pub total: Mm,
}

/// The closest times that fit, earliest first. Moving only the walk home comes
/// first; the whole trip moves only when that can't help.
pub fn alternatives(snapshot: &Snapshot, trip: &Trip) -> Result<Vec<Alternative>, DomainError> {
    let first = snapshot.now.0.max(EARLIEST).next_multiple_of(STEP);
    let home = (first..LATEST)
        .step_by(usize::from(STEP))
        .filter(|start| *start >= trip.out.end.0 + MIN_STAY)
        .filter_map(|start| Some((trip.out, moved(trip.back, start)?)));
    let found = fitting(snapshot, trip, Change::Home, home)?;
    if !found.is_empty() {
        return Ok(found);
    }
    let stay = trip.back.start.0 - trip.out.start.0;
    let both = (first..LATEST)
        .step_by(usize::from(STEP))
        .filter_map(|start| Some((moved(trip.out, start)?, moved(trip.back, start + stay)?)));
    fitting(snapshot, trip, Change::Both, both)
}

fn moved(window: Window, start: u16) -> Option<Window> {
    let end = start.checked_add(window.end.0 - window.start.0)?;
    (end <= LATEST).then_some(Window {
        start: Minute(start),
        end: Minute(end),
    })
}

fn fitting(
    snapshot: &Snapshot,
    trip: &Trip,
    change: Change,
    times: impl Iterator<Item = (Window, Window)>,
) -> Result<Vec<Alternative>, DomainError> {
    let mut found = Vec::new();
    for (out, back) in times {
        if (out, back) == (trip.out, trip.back) {
            continue;
        }
        let candidate = Trip {
            out,
            back,
            ..trip.clone()
        };
        let plan = solve(snapshot, &candidate)?;
        if let (Status::Fits, Some(total)) = (plan.status, plan.total) {
            found.push(Alternative {
                change,
                out,
                back,
                total,
            });
        }
    }
    let distance = |a: &Alternative| match change {
        Change::Home => a.back.start.0.abs_diff(trip.back.start.0),
        Change::Both => a.out.start.0.abs_diff(trip.out.start.0),
    };
    found.sort_by_key(distance);
    found.truncate(MAX_OPTIONS);
    found.sort_by_key(|a| (a.out.start, a.back.start));
    Ok(found)
}
