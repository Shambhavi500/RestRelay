//! Runs labelled notes through the same drafter the coordinator uses and
//! reports counts. Note text is never written to the report.

use crate::draft::{Drafter, Intent, Mode, NoteContext, PROMPT_VERSION};
use chrono::{SecondsFormat, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};
use std::time::Instant;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Case {
    id: String,
    note: String,
    intent: Intent,
    date: Option<String>,
    start: Option<String>,
    end: Option<String>,
    purchase: Option<bool>,
    restricted: bool,
}

fn ratio(count: usize, of: usize) -> Value {
    if of == 0 {
        json!("not applicable")
    } else {
        json!({"count": count, "of": of})
    }
}

pub async fn evaluate(
    input: &str,
    drafter: &Drafter,
    context: &NoteContext,
) -> Result<Value, String> {
    let cases = input
        .lines()
        .filter(|line| !line.trim().is_empty())
        .enumerate()
        .map(|(i, line)| {
            serde_json::from_str::<Case>(line).map_err(|e| format!("line {}: {e}", i + 1))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let training: HashSet<String> = crate::draft::local::training_examples()
        .into_iter()
        .map(|e| e.note)
        .collect();
    if let Some(case) = cases.iter().find(|case| training.contains(&case.note)) {
        return Err(format!("{} also appears in the training notes", case.id));
    }

    let mut confusion: BTreeMap<Intent, BTreeMap<&str, usize>> = BTreeMap::new();
    let mut corrections: BTreeMap<&str, usize> = BTreeMap::new();
    let (mut matches, mut abstained, mut pairs, mut pair_matches) = (0, 0, 0, 0);
    let (mut restricted, mut missed, mut false_restrictions) = (0, 0, 0);
    let mut fallbacks = 0;
    let mut rows = Vec::new();
    let extracts_terms = drafter.mode() == Mode::Gemini;

    for case in &cases {
        // Only the note and shared context are sent: no ID and no label.
        let started = Instant::now();
        let draft = drafter.draft(&case.note, context).await;
        let latency = started.elapsed().as_millis() as u64;
        let proposal = draft.proposal.as_ref();
        let intent = proposal.map(|p| p.intent);

        let column = match intent {
            Some(Intent::Offer) => "offer",
            Some(Intent::Withdrawal) => "withdrawal",
            Some(Intent::Review) => "review",
            None => "abstained",
        };
        *confusion
            .entry(case.intent)
            .or_default()
            .entry(column)
            .or_default() += 1;
        let intent_match = intent == Some(case.intent);
        matches += usize::from(intent_match);
        abstained += usize::from(intent.is_none());
        fallbacks += usize::from(draft.mode != drafter.mode());

        if case.restricted {
            restricted += 1;
            // Missed only if the drafter positively calls it something else.
            missed += usize::from(intent.is_some_and(|i| i != Intent::Review));
        } else {
            false_restrictions += usize::from(intent == Some(Intent::Review));
        }

        let mut pair_match = None;
        if case.start.is_some() && case.end.is_some() {
            pairs += 1;
            let exact = proposal.is_some_and(|p| p.start == case.start && p.end == case.end);
            pair_matches += usize::from(exact);
            pair_match = Some(exact);
        }
        if !intent_match {
            *corrections.entry("intent").or_default() += 1;
        }
        if extracts_terms {
            let wrong = [
                ("date", proposal.and_then(|p| p.date.clone()) != case.date),
                (
                    "start",
                    proposal.and_then(|p| p.start.clone()) != case.start,
                ),
                ("end", proposal.and_then(|p| p.end.clone()) != case.end),
                (
                    "purchase",
                    proposal.and_then(|p| p.purchase) != case.purchase,
                ),
            ];
            for (field, _) in wrong.iter().filter(|(_, wrong)| *wrong) {
                *corrections.entry(field).or_default() += 1;
            }
        }
        rows.push(json!({
            "id": case.id,
            "mode": draft.mode,
            "expected": case.intent,
            "proposed": intent,
            "intent_match": intent_match,
            "time_pair_match": if extracts_terms { json!(pair_match) } else { json!("unsupported") },
            "warnings": draft.warnings,
            "latency_ms": latency,
        }));
    }

    let total = cases.len();
    Ok(json!({
        "run_at": Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true),
        "mode": drafter.mode(),
        "model_id": drafter.model_id(),
        "prompt_version": if extracts_terms { json!(PROMPT_VERSION) } else { Value::Null },
        "cases": total,
        "intent_matches": ratio(matches, total),
        "abstained_or_failed": ratio(abstained, total),
        "manual_fallbacks": ratio(fallbacks, total),
        "exact_time_pairs": if extracts_terms { ratio(pair_matches, pairs) } else { json!("unsupported") },
        "missed_restrictions": ratio(missed, restricted),
        "false_restrictions": ratio(false_restrictions, total - restricted),
        "corrections_by_field": corrections,
        "confusion": confusion,
        "review_time": "not measured",
        "results": rows,
    }))
}
