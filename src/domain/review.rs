//! The coordinator's state matrix and the evidence an approval must cite.

use super::fixture::{Fixture, slug};
use super::request::FieldError;
use super::types::*;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Approve,
    Reject,
    Hold,
    Dispute,
    Withdraw,
    Reopen,
}

pub const ALL_ACTIONS: [Action; 6] = [
    Action::Approve,
    Action::Reject,
    Action::Hold,
    Action::Dispute,
    Action::Withdraw,
    Action::Reopen,
];

impl Action {
    pub fn as_str(self) -> &'static str {
        match self {
            Action::Approve => "approve",
            Action::Reject => "reject",
            Action::Hold => "hold",
            Action::Dispute => "dispute",
            Action::Withdraw => "withdraw",
            Action::Reopen => "reopen",
        }
    }

    pub fn next(self, from: OfferState) -> Option<OfferState> {
        use OfferState::*;
        match (self, from) {
            (Action::Approve, Pending | Held) => Some(Approved),
            (Action::Reject, Pending | Held) => Some(Rejected),
            (Action::Hold, Pending | Approved) => Some(Held),
            (Action::Dispute, Approved | Held) => Some(Disputed),
            (Action::Withdraw, Pending | Approved | Held | Disputed) => Some(Withdrawn),
            (Action::Reopen, Disputed | Withdrawn | Rejected) => Some(Pending),
            _ => None,
        }
    }

    pub fn reasons(self) -> &'static [&'static str] {
        match self {
            Action::Approve => &["terms_verified"],
            Action::Reject => &["purchase_required", "terms_unclear", "permission_declined"],
            Action::Hold => &["needs_check", "terms_changed", "host_unreachable"],
            Action::Dispute => &["access_concern", "terms_disputed"],
            Action::Withdraw => &["host_requested", "seat_unavailable"],
            Action::Reopen => &["new_review"],
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReviewRequest {
    pub graph_id: String,
    pub stop_id: String,
    pub expected_epoch: String,
    pub expected_revision: u64,
    pub action: Action,
    pub reason_code: String,
    #[serde(default)]
    pub terms: Option<TermsRequest>,
    #[serde(default)]
    pub evidence_ref: Option<String>,
    #[serde(default)]
    pub consent_ref: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TermsRequest {
    pub date: String,
    pub start: Option<String>,
    pub end: Option<String>,
    pub expires: Option<String>,
    pub permission: Option<bool>,
    pub purchase: Option<bool>,
}

/// Two distinct fictional records. A real deployment needs a private registry.
#[derive(Clone, Debug, Serialize)]
pub struct Records {
    pub terms: TermsRecord,
    pub permission: PermissionRecord,
}

#[derive(Clone, Debug, Serialize)]
pub struct TermsRecord {
    #[serde(rename = "ref")]
    pub reference: String,
    pub text: String,
    pub start: String,
    pub end: String,
    pub valid_until: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct PermissionRecord {
    #[serde(rename = "ref")]
    pub reference: String,
    pub text: String,
}

/// Records available for the current review. `generation` rises each time an
/// offer is reopened, so permission given before a withdrawal cannot be reused.
pub fn records(topology: &Topology, stop: &str, generation: u32) -> Option<Records> {
    let fixture = Fixture::area(&topology.graph_id).ok()?;
    let seed = fixture.offers.iter().find(|offer| offer.stop == stop)?;
    let (start, end) = (seed.start?, seed.end?);
    let seeded = seed.state == OfferState::Approved;
    let label = topology.label(stop);
    let name = label.to_lowercase();
    let slug = slug(&label);
    let (terms_ref, consent_ref) = if seeded && generation == 1 {
        (format!("sim-{slug}-seed"), format!("sim-{slug}-consent"))
    } else {
        (
            format!("sim-{slug}-terms-{generation:02}"),
            format!("sim-{slug}-permission-{generation:02}"),
        )
    };
    let date = topology.date.format("%-d %B %Y");
    Some(Records {
        terms: TermsRecord {
            reference: terms_ref,
            text: format!(
                "Simulated terms check. {label}, {date}. One chair, free to use, no purchase, from {} to {}. Confirmation lapses at {}.",
                start.spoken(),
                end.spoken(),
                end.spoken()
            ),
            start: start.hhmm(),
            end: end.hhmm(),
            valid_until: end.hhmm(),
        },
        permission: PermissionRecord {
            reference: consent_ref,
            text: format!(
                "Simulated host statement. “You may list the {name} chair in RestRelay for {date}. I can ask you to remove it at any time.”"
            ),
        },
    })
}

/// What a host sent through the offer page, once matched to a stop.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HostOffer {
    pub id: i64,
    pub hours: Window,
}

const HOST_TERMS: &str = "host-hours-";

/// The message an approval cites, if it cites one instead of a simulated record.
pub fn cited_message(evidence_ref: Option<&str>) -> Option<i64> {
    evidence_ref?.strip_prefix(HOST_TERMS)?.parse().ok()
}

/// A host's own message stands as both records. The two statements were ticked
/// separately, and the coordinator still confirms each one.
pub fn host_records(topology: &Topology, stop: &str, offer: HostOffer) -> Records {
    let label = topology.label(stop);
    let date = topology.date.format("%-d %B %Y");
    let (start, end) = (offer.hours.start, offer.hours.end);
    Records {
        terms: TermsRecord {
            reference: format!("{HOST_TERMS}{}", offer.id),
            text: format!(
                "Message from the host. {label}, {date}. A seat from {} to {}, free to use, no purchase.",
                start.spoken(),
                end.spoken()
            ),
            start: start.hhmm(),
            end: end.hhmm(),
            valid_until: end.hhmm(),
        },
        permission: PermissionRecord {
            reference: format!("host-listing-{}", offer.id),
            text: format!("The host also ticked: “RestRelay may show {label} to walkers.”"),
        },
    }
}

fn field(path: &str, code: &'static str, message: &str) -> FieldError {
    FieldError {
        path: path.into(),
        code,
        message: message.into(),
    }
}

/// Applies a decision to a copy of the offer. Nothing is stored here.
pub fn decide(
    request: &ReviewRequest,
    offer: &Offer,
    topology: &Topology,
    now: Minute,
    records: Option<Records>,
) -> Result<Offer, Decline> {
    let next = request
        .action
        .next(offer.state)
        .ok_or(Decline::Transition(offer.state))?;
    let mut errors = Vec::new();
    if !request
        .action
        .reasons()
        .contains(&request.reason_code.as_str())
    {
        errors.push(field(
            "reason_code",
            "invalid_reason",
            "Choose a reason for this decision.",
        ));
    }

    let mut updated = offer.clone();
    updated.state = next;
    match request.action {
        Action::Approve => approve(request, &mut updated, topology, now, records, &mut errors),
        _ if request.terms.is_some()
            || request.evidence_ref.is_some()
            || request.consent_ref.is_some() =>
        {
            errors.push(field(
                "terms",
                "unexpected_terms",
                "Only an approval can carry terms.",
            ));
        }
        Action::Reopen => {
            updated = Offer {
                state: next,
                start: None,
                end: None,
                expires: None,
                permission: None,
                purchase: None,
                disputed: false,
                evidence_ref: None,
                consent_ref: None,
                ..updated
            };
        }
        Action::Dispute => updated.disputed = true,
        Action::Withdraw | Action::Reject => {
            updated.permission = None;
            updated.consent_ref = None;
        }
        Action::Hold => {}
    }
    if errors.is_empty() {
        Ok(updated)
    } else {
        Err(Decline::Fields(errors))
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Decline {
    Transition(OfferState),
    Fields(Vec<FieldError>),
}

fn approve(
    request: &ReviewRequest,
    offer: &mut Offer,
    topology: &Topology,
    now: Minute,
    records: Option<Records>,
    errors: &mut Vec<FieldError>,
) {
    let Some(records) = records else {
        errors.push(field(
            "stop_id",
            "no_records",
            "There are no records to check for this stop.",
        ));
        return;
    };
    let Some(terms) = &request.terms else {
        errors.push(field("terms", "required", "Enter the terms you checked."));
        return;
    };
    if parse_date(&terms.date) != Some(topology.date) {
        errors.push(field(
            "terms.date",
            "wrong_date",
            "The date must match the simulated day.",
        ));
    }
    let mut time = |path: &str, text: &Option<String>| {
        let parsed = text.as_deref().and_then(Minute::parse);
        if parsed.is_none() {
            errors.push(field(path, "invalid_time", "Enter a time such as 11:00."));
        }
        parsed
    };
    let start = time("terms.start", &terms.start);
    let end = time("terms.end", &terms.end);
    let expires = time("terms.expires", &terms.expires);
    if let (Some(start), Some(end)) = (start, end) {
        if start >= end {
            errors.push(field(
                "terms.end",
                "end_before_start",
                "The end must be after the start.",
            ));
        } else if start.hhmm() != records.terms.start || end.hhmm() != records.terms.end {
            errors.push(field(
                "terms.start",
                "terms_mismatch",
                "These hours don’t match the record you’re confirming.",
            ));
        }
    }
    if let Some(expires) = expires {
        if expires <= now || start.is_some_and(|start| expires <= start) {
            errors.push(field(
                "terms.expires",
                "expired",
                "The confirmation must still be valid after the offer starts.",
            ));
        } else if expires.hhmm() > records.terms.valid_until {
            errors.push(field(
                "terms.expires",
                "beyond_record",
                "The record lapses before this time.",
            ));
        }
    }
    if terms.permission != Some(true) {
        errors.push(field(
            "terms.permission",
            "permission_required",
            "Confirm the host’s separate permission to list this seat.",
        ));
    }
    if terms.purchase != Some(false) {
        errors.push(field(
            "terms.purchase",
            "free_access_required",
            "Only seats that are free to use can be approved.",
        ));
    }
    if offer.disputed {
        errors.push(field(
            "stop_id",
            "disputed",
            "Resolve the dispute before approving.",
        ));
    }
    if request.evidence_ref.as_deref() != Some(records.terms.reference.as_str()) {
        errors.push(field(
            "evidence_ref",
            "evidence_mismatch",
            "Check the simulated terms record for this stop and date.",
        ));
    }
    if request.consent_ref.as_deref() != Some(records.permission.reference.as_str()) {
        errors.push(field(
            "consent_ref",
            "consent_mismatch",
            "Check the separate permission statement for this stop and date.",
        ));
    }
    offer.start = start;
    offer.end = end;
    offer.expires = expires;
    offer.permission = terms.permission;
    offer.purchase = terms.purchase;
    offer.evidence_ref = Some(records.terms.reference);
    offer.consent_ref = Some(records.permission.reference);
}
