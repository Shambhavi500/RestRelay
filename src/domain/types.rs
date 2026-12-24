//! Validated domain values. Nothing here knows about HTTP or SQLite.

use chrono::{NaiveDate, NaiveTime, Timelike};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// Checked millimetres. Whole metres convert by multiplication, never rounding.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord)]
pub struct Mm(pub u64);

impl Mm {
    pub fn from_metres(metres: u64) -> Option<Mm> {
        metres.checked_mul(1_000).map(Mm)
    }
    /// Rounds up so that a displayed distance never understates the walk.
    pub fn metres(self) -> u64 {
        self.0.div_ceil(1_000)
    }
    pub fn checked_add(self, other: Mm) -> Option<Mm> {
        self.0.checked_add(other.0).map(Mm)
    }
    pub fn saturating_sub(self, other: Mm) -> Mm {
        Mm(self.0.saturating_sub(other.0))
    }
}

/// Minutes since local midnight.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Minute(pub u16);

impl Minute {
    /// Strict 24-hour `HH:MM`. `24:00` and `9:00` are rejected.
    pub fn parse(text: &str) -> Option<Minute> {
        if text.len() != 5 || text.as_bytes()[2] != b':' {
            return None;
        }
        let time = NaiveTime::parse_from_str(text, "%H:%M").ok()?;
        Some(Minute((time.hour() * 60 + time.minute()) as u16))
    }
    pub fn hhmm(self) -> String {
        format!("{:02}:{:02}", self.0 / 60, self.0 % 60)
    }
    /// "11 am", "11:40 am", "noon": the wording used in explanations.
    pub fn spoken(self) -> String {
        let (hour, minute) = (self.0 / 60, self.0 % 60);
        if minute == 0 && hour == 12 {
            return "noon".into();
        }
        let suffix = if hour < 12 { "am" } else { "pm" };
        let twelve = if hour % 12 == 0 { 12 } else { hour % 12 };
        if minute == 0 {
            format!("{twelve} {suffix}")
        } else {
            format!("{twelve}:{minute:02} {suffix}")
        }
    }
}

/// Strict `YYYY-MM-DD`.
pub fn parse_date(text: &str) -> Option<NaiveDate> {
    if text.len() != 10 {
        return None;
    }
    NaiveDate::parse_from_str(text, "%Y-%m-%d").ok()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Window {
    pub start: Minute,
    pub end: Minute,
}

impl Window {
    pub fn new(start: Minute, end: Minute) -> Option<Window> {
        (start < end).then_some(Window { start, end })
    }
    pub fn pair(self) -> [String; 2] {
        [self.start.hhmm(), self.end.hhmm()]
    }
}

pub type NodeId = String;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EdgeStatus {
    Checked,
    Unverified,
    Blocked,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Edge {
    pub from: NodeId,
    pub to: NodeId,
    pub length: Mm,
    pub status: EdgeStatus,
    pub stairs: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Path {
    /// Node IDs joined with `>`. Stable, and the tie-breaker for ranking.
    pub id: String,
    pub nodes: Vec<NodeId>,
}

impl Path {
    pub fn new(nodes: Vec<NodeId>) -> Path {
        Path {
            id: nodes.join(">"),
            nodes,
        }
    }
}

/// What is independently known about sitting down at an endpoint.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EndpointRest {
    Unknown,
    None,
    AllDay,
    During(Window),
}

#[derive(Clone, Debug)]
pub struct Topology {
    pub graph_id: String,
    pub zone: chrono_tz::Tz,
    pub date: NaiveDate,
    pub nodes: BTreeMap<NodeId, String>,
    pub rest: BTreeMap<NodeId, EndpointRest>,
    pub edges: BTreeMap<(NodeId, NodeId), Edge>,
    pub out: Vec<Path>,
    pub back: Vec<Path>,
    pub from: NodeId,
    pub to: NodeId,
}

impl Topology {
    pub fn label(&self, id: &str) -> String {
        self.nodes
            .get(id)
            .cloned()
            .unwrap_or_else(|| id.to_string())
    }
    pub fn is_intermediate(&self, id: &str) -> bool {
        self.nodes.contains_key(id) && id != self.from && id != self.to
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OfferState {
    Pending,
    Approved,
    Held,
    Rejected,
    Withdrawn,
    Disputed,
}

impl OfferState {
    pub fn as_str(self) -> &'static str {
        match self {
            OfferState::Pending => "pending",
            OfferState::Approved => "approved",
            OfferState::Held => "held",
            OfferState::Rejected => "rejected",
            OfferState::Withdrawn => "withdrawn",
            OfferState::Disputed => "disputed",
        }
    }
    pub fn parse(text: &str) -> Option<OfferState> {
        Some(match text {
            "pending" => OfferState::Pending,
            "approved" => OfferState::Approved,
            "held" => OfferState::Held,
            "rejected" => OfferState::Rejected,
            "withdrawn" => OfferState::Withdrawn,
            "disputed" => OfferState::Disputed,
            _ => return None,
        })
    }
}

/// Unknown permission or purchase is `None`, which is different from `false`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Offer {
    pub stop: NodeId,
    pub date: NaiveDate,
    pub state: OfferState,
    pub start: Option<Minute>,
    pub end: Option<Minute>,
    pub expires: Option<Minute>,
    pub permission: Option<bool>,
    pub purchase: Option<bool>,
    pub disputed: bool,
    pub evidence_ref: Option<String>,
    pub consent_ref: Option<String>,
}

/// One coherent read of the graph: a single epoch, revision and instant.
#[derive(Clone, Debug)]
pub struct Snapshot {
    pub topology: Topology,
    pub epoch: String,
    pub revision: u64,
    pub now: Minute,
    pub offers: Vec<Offer>,
}

impl Snapshot {
    pub fn offer(&self, stop: &str) -> Option<&Offer> {
        self.offers
            .iter()
            .find(|offer| offer.stop == stop && offer.date == self.topology.date)
    }
    /// Only approved, permitted and undisputed offers may be named to a walker.
    pub fn is_public(&self, stop: &str) -> bool {
        self.offer(stop).is_some_and(|offer| {
            offer.state == OfferState::Approved && offer.permission == Some(true) && !offer.disputed
        })
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Trip {
    pub from: NodeId,
    pub to: NodeId,
    pub out: Window,
    pub back: Window,
    pub max_gap: Mm,
    pub budget: Option<Mm>,
    pub avoid_stairs: bool,
    pub skip: BTreeSet<NodeId>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Fits,
    OverGap,
    OverBudget,
    UnknownTurnaround,
    NoCheckedPath,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Exclusion {
    Skipped,
    NotReviewed,
    PermissionMissing,
    PurchaseRequired,
    Disputed,
    Incomplete,
    Expired,
    StartsLate,
    EndsEarly,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PathExclusion {
    MissingEdge,
    Blocked,
    Unverified,
    Stairs,
    TooLong,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Leg {
    Out,
    Back,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Coverage {
    pub stop: NodeId,
    pub window: Window,
    pub expires: Minute,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Stretch {
    pub from: NodeId,
    pub to: NodeId,
    pub length: Mm,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LegScore {
    pub path: Path,
    pub total: Mm,
    pub stretches: Vec<Stretch>,
    pub largest: Stretch,
    pub used: Vec<Coverage>,
    pub excess: Mm,
}
