//! Advisory interpretation of a host's message.
//!
//! Nothing in this module can reach the store or make a decision: a drafter
//! receives a note and its context, and returns a proposal or a warning.

pub mod gemini;
pub mod local;
pub mod validate;

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

pub const PROMPT_VERSION: &str = "terms-v1";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum Intent {
    Offer,
    Withdrawal,
    Review,
}

#[derive(Clone, Debug)]
pub struct NoteContext {
    pub date: NaiveDate,
    pub zone: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Gemini,
    Local,
    Manual,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Quote {
    pub field: String,
    pub quote: String,
    /// UTF-16 offsets, left-inclusive and right-exclusive. Omitted when the
    /// same words appear more than once.
    pub range: Option<[usize; 2]>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Proposal {
    pub intent: Intent,
    pub date: Option<String>,
    pub start: Option<String>,
    pub end: Option<String>,
    pub purchase: Option<bool>,
    pub evidence: Vec<Quote>,
    pub questions: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Draft {
    pub mode: Mode,
    pub model_id: Option<String>,
    pub proposal: Option<Proposal>,
    pub missing: Vec<&'static str>,
    pub warnings: Vec<&'static str>,
}

/// A typed failure. The code is safe to show; provider text never is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Failure(pub &'static str);

pub enum Drafter {
    Manual,
    Local(local::Classifier),
    Gemini(gemini::GeminiClient),
}

impl Drafter {
    pub fn mode(&self) -> Mode {
        match self {
            Drafter::Manual => Mode::Manual,
            Drafter::Local(_) => Mode::Local,
            Drafter::Gemini(_) => Mode::Gemini,
        }
    }

    pub fn model_id(&self) -> Option<String> {
        match self {
            Drafter::Manual => None,
            Drafter::Local(model) => Some(model.id()),
            Drafter::Gemini(client) => Some(client.model().to_string()),
        }
    }

    pub async fn draft(&self, note: &str, context: &NoteContext) -> Draft {
        let result = match self {
            Drafter::Manual => Err(Failure("manual_mode")),
            Drafter::Local(model) => model
                .classify(note)
                .map(|intent| validate::intent_only(intent, note))
                .ok_or(Failure("model_abstained")),
            Drafter::Gemini(client) => match client.extract(note, context).await {
                Ok(json) => validate::payload(&json, note, context),
                Err(failure) => Err(failure),
            },
        };
        match result {
            Ok((proposal, warnings)) => Draft {
                mode: self.mode(),
                model_id: self.model_id(),
                missing: missing(Some(&proposal)),
                proposal: Some(proposal),
                warnings,
            },
            // No usable inference took place, so the honest mode is manual,
            // except for an abstention, which is a real model outcome.
            Err(Failure(code)) => Draft {
                mode: if code == "model_abstained" {
                    self.mode()
                } else {
                    Mode::Manual
                },
                model_id: if code == "model_abstained" {
                    self.model_id()
                } else {
                    None
                },
                proposal: None,
                missing: missing(None),
                warnings: vec![code],
            },
        }
    }
}

fn missing(proposal: Option<&Proposal>) -> Vec<&'static str> {
    // Permission and expiry never come from a message.
    let mut missing = vec!["permission", "expires"];
    let absent = |known: Option<bool>| !known.unwrap_or(false);
    for (name, known) in [
        ("date", proposal.map(|p| p.date.is_some())),
        ("start", proposal.map(|p| p.start.is_some())),
        ("end", proposal.map(|p| p.end.is_some())),
        ("purchase", proposal.map(|p| p.purchase.is_some())),
    ] {
        if absent(known) {
            missing.push(name);
        }
    }
    missing
}
