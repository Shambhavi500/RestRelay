//! Import of the compact JSON corridor. Anything unexpected is refused.

use super::types::*;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use thiserror::Error;

pub const PHARMACY_JSON: &str = include_str!("../../fixtures/pharmacy.json");
pub const PHARMACY_ID: &str = "pharmacy";
/// Every simulated destination, in the order a walker sees them.
pub const AREAS: [(&str, &str); 3] = [
    (PHARMACY_ID, PHARMACY_JSON),
    ("market", include_str!("../../fixtures/market.json")),
    ("clinic", include_str!("../../fixtures/clinic.json")),
];

const MAX_NODES: usize = 128;
const MAX_EDGES: usize = 512;
const MAX_PATHS: usize = 32;
const COLUMNS: [&str; 5] = ["from", "to", "metres", "status", "stairs"];

#[derive(Debug, Error, PartialEq, Eq)]
#[error("fixture rejected: {0}")]
pub struct FixtureError(pub String);

fn bad<T>(message: impl Into<String>) -> Result<T, FixtureError> {
    Err(FixtureError(message.into()))
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RawTrip {
    pub from: String,
    pub to: String,
    pub out: [String; 2],
    pub back: [String; 2],
    pub max_gap_m: u64,
    pub budget_m: Option<u64>,
    pub avoid_stairs: bool,
    pub skip_stops: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct RawPaths {
    out: Vec<Vec<String>>,
    back: Vec<Vec<String>>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct RawOffer {
    stop: String,
    state: OfferState,
    start: Option<String>,
    end: Option<String>,
    expires: Option<String>,
    permission: Option<bool>,
    purchase: Option<bool>,
    disputed: bool,
}

/// Everything except offers. This is what the store keeps as topology JSON.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RawGraph {
    mode: String,
    zone: String,
    date: String,
    clock: String,
    nodes: BTreeMap<String, String>,
    rest_at_endpoints: BTreeMap<String, bool>,
    edge_columns: Vec<String>,
    edges: Vec<(String, String, u64, EdgeStatus, bool)>,
    paths: RawPaths,
    pub trip: RawTrip,
}

#[derive(Clone, Debug)]
pub struct Fixture {
    pub raw: RawGraph,
    pub topology: Topology,
    pub revision: u64,
    pub clock: Minute,
    pub offers: Vec<Offer>,
    pub default_trip: RawTrip,
}

impl Fixture {
    pub fn parse(json: &str) -> Result<Fixture, FixtureError> {
        Fixture::parse_as(PHARMACY_ID, json)
    }

    /// The bundled fixture for one destination.
    pub fn area(id: &str) -> Result<Fixture, FixtureError> {
        match AREAS.iter().find(|(known, _)| *known == id) {
            Some((id, json)) => Fixture::parse_as(id, json),
            None => bad(format!("unknown area {id}")),
        }
    }

    pub fn parse_as(id: &str, json: &str) -> Result<Fixture, FixtureError> {
        let mut value: serde_json::Value =
            serde_json::from_str(json).map_err(|e| FixtureError(e.to_string()))?;
        let Some(object) = value.as_object_mut() else {
            return bad("expected an object");
        };
        let offers = object.remove("offers").unwrap_or_default();
        let revision = object
            .remove("revision")
            .and_then(|r| r.as_u64())
            .filter(|r| *r >= 1)
            .ok_or_else(|| FixtureError("revision must be a positive integer".into()))?;
        let raw: RawGraph =
            serde_json::from_value(value).map_err(|e| FixtureError(e.to_string()))?;
        let offers: Vec<RawOffer> =
            serde_json::from_value(offers).map_err(|e| FixtureError(e.to_string()))?;

        let (topology, clock) = raw.build(id)?;
        let offers = import_offers(offers, &topology)?;
        let default_trip = raw.trip.clone();
        Ok(Fixture {
            raw,
            topology,
            revision,
            clock,
            offers,
            default_trip,
        })
    }

    pub fn pharmacy() -> Result<Fixture, FixtureError> {
        Fixture::parse(PHARMACY_JSON)
    }

    pub fn snapshot(&self) -> Snapshot {
        Snapshot {
            topology: self.topology.clone(),
            epoch: "test-epoch".into(),
            revision: self.revision,
            now: self.clock,
            offers: self.offers.clone(),
        }
    }
}

impl RawGraph {
    pub fn mode(&self) -> &str {
        &self.mode
    }

    pub fn build(&self, graph_id: &str) -> Result<(Topology, Minute), FixtureError> {
        if self.mode != "simulation" {
            return bad("only the simulation mode is supported");
        }
        if self.edge_columns != COLUMNS {
            return bad("edge_columns are not in the expected order");
        }
        if self.nodes.len() > MAX_NODES || self.edges.len() > MAX_EDGES {
            return bad("graph is too large");
        }
        if let Some(id) = self.nodes.keys().find(|id| !valid_id(id)) {
            return bad(format!("invalid node id {id:?}"));
        }
        let (from, to) = (&self.trip.from, &self.trip.to);
        if from == to || !self.nodes.contains_key(from) || !self.nodes.contains_key(to) {
            return bad("trip endpoints must be two known nodes");
        }

        let mut edges = BTreeMap::new();
        for (a, b, metres, status, stairs) in &self.edges {
            if a == b {
                return bad(format!("self-link at {a}"));
            }
            if !self.nodes.contains_key(a) || !self.nodes.contains_key(b) {
                return bad(format!("edge {a}>{b} names an unknown node"));
            }
            let length = Mm::from_metres(*metres)
                .filter(|mm| mm.0 > 0)
                .ok_or_else(|| FixtureError(format!("edge {a}>{b} has an invalid length")))?;
            let edge = Edge {
                from: a.clone(),
                to: b.clone(),
                length,
                status: *status,
                stairs: *stairs,
            };
            if edges.insert((a.clone(), b.clone()), edge).is_some() {
                return bad(format!("duplicate directed edge {a}>{b}"));
            }
        }

        let rest = self
            .rest_at_endpoints
            .iter()
            .map(|(id, known)| {
                if !self.nodes.contains_key(id) {
                    return bad(format!("rest at unknown node {id}"));
                }
                let rest = if *known {
                    EndpointRest::AllDay
                } else {
                    EndpointRest::None
                };
                Ok((id.clone(), rest))
            })
            .collect::<Result<BTreeMap<_, _>, _>>()?;

        let topology = Topology {
            graph_id: graph_id.to_string(),
            zone: self
                .zone
                .parse()
                .map_err(|_| FixtureError("unknown time zone".into()))?,
            date: parse_date(&self.date).ok_or_else(|| FixtureError("invalid date".into()))?,
            nodes: self.nodes.clone(),
            rest,
            out: import_paths(&self.paths.out, from, to, &edges)?,
            back: import_paths(&self.paths.back, to, from, &edges)?,
            edges,
            from: from.clone(),
            to: to.clone(),
        };
        let clock =
            Minute::parse(&self.clock).ok_or_else(|| FixtureError("invalid clock".into()))?;
        Ok((topology, clock))
    }
}

/// "Post office" becomes "post-office" in record references.
pub fn slug(label: &str) -> String {
    label.to_lowercase().replace(' ', "-")
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
}

fn import_paths(
    raw: &[Vec<String>],
    from: &str,
    to: &str,
    edges: &BTreeMap<(NodeId, NodeId), Edge>,
) -> Result<Vec<Path>, FixtureError> {
    if raw.is_empty() || raw.len() > MAX_PATHS {
        return bad("each direction needs between 1 and 32 paths");
    }
    let mut paths = Vec::new();
    for nodes in raw {
        let path = Path::new(nodes.clone());
        if nodes.first().map(String::as_str) != Some(from)
            || nodes.last().map(String::as_str) != Some(to)
        {
            return bad(format!("path {} has the wrong endpoints", path.id));
        }
        if nodes.iter().collect::<BTreeSet<_>>().len() != nodes.len() {
            return bad(format!("path {} repeats a node", path.id));
        }
        for pair in nodes.windows(2) {
            if !edges.contains_key(&(pair[0].clone(), pair[1].clone())) {
                return bad(format!("path {} uses a missing segment", path.id));
            }
        }
        paths.push(path);
    }
    paths.sort_by(|a, b| a.id.cmp(&b.id));
    if paths.windows(2).any(|pair| pair[0].id == pair[1].id) {
        return bad("duplicate path in one direction");
    }
    Ok(paths)
}

fn import_offers(raw: Vec<RawOffer>, topology: &Topology) -> Result<Vec<Offer>, FixtureError> {
    let mut seen = BTreeSet::new();
    raw.into_iter()
        .map(|offer| {
            if !topology.is_intermediate(&offer.stop) {
                return bad(format!("offer at unsupported stop {}", offer.stop));
            }
            if !seen.insert(offer.stop.clone()) {
                return bad(format!("duplicate offer at {}", offer.stop));
            }
            let time = |text: Option<String>| match text {
                None => Ok(None),
                Some(text) => Minute::parse(&text)
                    .map(Some)
                    .ok_or_else(|| FixtureError(format!("invalid time {text:?}"))),
            };
            // The Bakery seed stands in for a fictional prior verification.
            let approved = offer.state == OfferState::Approved;
            let slug = slug(&topology.label(&offer.stop));
            Ok(Offer {
                date: topology.date,
                state: offer.state,
                start: time(offer.start)?,
                end: time(offer.end)?,
                expires: time(offer.expires)?,
                permission: offer.permission,
                purchase: offer.purchase,
                disputed: offer.disputed,
                evidence_ref: approved.then(|| format!("sim-{slug}-seed")),
                consent_ref: approved.then(|| format!("sim-{slug}-consent")),
                stop: offer.stop,
            })
        })
        .collect()
}
