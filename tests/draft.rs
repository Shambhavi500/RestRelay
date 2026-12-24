//! M01-M03 with a stubbed provider. No test here needs a key or the network.

use chrono::NaiveDate;
use restrelay::draft::{
    Drafter, Intent, Mode, NoteContext,
    gemini::GeminiClient,
    validate::{mentions_purchase_condition, payload, times_in},
};
use serde_json::{Value, json};
use std::time::Duration;
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{header, method, path},
};

const CLEAR: &str =
    "On 24 December 2026, anyone can sit here from 11 am to noon. No purchase needed.";

fn context() -> NoteContext {
    NoteContext {
        date: NaiveDate::from_ymd_opt(2026, 12, 24).unwrap(),
        zone: "Asia/Kolkata".into(),
    }
}

fn clear_payload() -> Value {
    json!({
        "intent": "offer", "date": "2026-12-24", "start": "11:00", "end": "12:00",
        "purchase": false,
        "evidence": [
            {"field": "intent", "quote": "anyone can sit here"},
            {"field": "date", "quote": "24 December 2026"},
            {"field": "start", "quote": "11 am"},
            {"field": "end", "quote": "noon"},
            {"field": "purchase", "quote": "No purchase needed"}
        ],
        "questions": []
    })
}

fn failure(json: &Value, note: &str) -> &'static str {
    payload(&json.to_string(), note, &context()).unwrap_err().0
}

#[test]
fn clear_note_is_accepted_with_ranges() {
    let (proposal, warnings) = payload(&clear_payload().to_string(), CLEAR, &context()).unwrap();
    assert!(warnings.is_empty());
    assert_eq!(proposal.intent, Intent::Offer);
    assert_eq!(proposal.start.as_deref(), Some("11:00"));
    assert_eq!(proposal.end.as_deref(), Some("12:00"));
    for quote in &proposal.evidence {
        let [start, end] = quote.range.unwrap();
        let units: Vec<u16> = CLEAR.encode_utf16().collect();
        assert_eq!(String::from_utf16(&units[start..end]).unwrap(), quote.quote);
    }
}
