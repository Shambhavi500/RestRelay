//! Which seats, edges and endpoint breaks may be relied upon.

use super::types::*;

/// A seat counts only if it is reviewed, permitted, free, undisputed and open
/// for the *whole* walking window, not just its start.
pub fn eligible(
    stop: &str,
    leg: &Window,
    snapshot: &Snapshot,
    trip: &Trip,
) -> Result<Coverage, Exclusion> {
    if trip.skip.contains(stop) {
        return Err(Exclusion::Skipped);
    }
    let offer = snapshot.offer(stop).ok_or(Exclusion::NotReviewed)?;
    if offer.disputed || offer.state == OfferState::Disputed {
        return Err(Exclusion::Disputed);
    }
    if offer.state != OfferState::Approved {
        return Err(Exclusion::NotReviewed);
    }
    if offer.permission != Some(true) {
        return Err(Exclusion::PermissionMissing);
    }
    if offer.purchase != Some(false) {
        return Err(Exclusion::PurchaseRequired);
    }
    let (Some(start), Some(end), Some(expires)) = (offer.start, offer.end, offer.expires) else {
        return Err(Exclusion::Incomplete);
    };
    let window = Window::new(start, end).ok_or(Exclusion::Incomplete)?;
    if snapshot.now >= expires {
        return Err(Exclusion::Expired);
    }
    if leg.start < start {
        return Err(Exclusion::StartsLate);
    }
    if leg.end > end.min(expires) {
        return Err(Exclusion::EndsEarly);
    }
    Ok(Coverage {
        stop: stop.to_string(),
        window,
        expires,
    })
}

pub fn passable<'a>(
    from: &str,
    to: &str,
    topology: &'a Topology,
    trip: &Trip,
) -> Result<&'a Edge, PathExclusion> {
    let edge = topology
        .edges
        .get(&(from.to_string(), to.to_string()))
        .ok_or(PathExclusion::MissingEdge)?;
    match edge.status {
        EdgeStatus::Blocked => Err(PathExclusion::Blocked),
        EdgeStatus::Unverified => Err(PathExclusion::Unverified),
        EdgeStatus::Checked if edge.stairs && trip.avoid_stairs => Err(PathExclusion::Stairs),
        EdgeStatus::Checked => Ok(edge),
    }
}

/// A known rest must cover everything from arrival to departure, inclusive.
pub fn turnaround_known(topology: &Topology, trip: &Trip) -> bool {
    match topology.rest.get(&trip.to) {
        Some(EndpointRest::AllDay) => true,
        Some(EndpointRest::During(window)) => {
            window.start <= trip.out.end && trip.back.start <= window.end
        }
        Some(EndpointRest::None) | Some(EndpointRest::Unknown) | None => false,
    }
}
