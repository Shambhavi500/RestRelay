//! Layered checks on model output: shape, grounding, then meaning.

use super::{Failure, Intent, NoteContext, Proposal, Quote};
use crate::domain::types::{Minute, parse_date};
use chrono::Datelike;
use serde::{Deserialize, Deserializer};

const MAX_EVIDENCE: usize = 12;
const MAX_QUOTE: usize = 160;
const MAX_QUESTIONS: usize = 8;
const MAX_QUESTION: usize = 200;

/// Every key must be present, even when its value is null.
fn required<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::deserialize(deserializer)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Payload {
    intent: Intent,
    #[serde(deserialize_with = "required")]
    date: Option<String>,
    #[serde(deserialize_with = "required")]
    start: Option<String>,
    #[serde(deserialize_with = "required")]
    end: Option<String>,
    #[serde(deserialize_with = "required")]
    purchase: Option<bool>,
    evidence: Vec<Evidence>,
    questions: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Evidence {
    field: Field,
    quote: String,
}

#[derive(Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum Field {
    Intent,
    Date,
    Start,
    End,
    Purchase,
}

impl Field {
    fn name(self) -> &'static str {
        match self {
            Field::Intent => "intent",
            Field::Date => "date",
            Field::Start => "start",
            Field::End => "end",
            Field::Purchase => "purchase",
        }
    }
}

pub type Checked = (Proposal, Vec<&'static str>);

pub fn payload(json: &str, note: &str, context: &NoteContext) -> Result<Checked, Failure> {
    let raw: Payload = serde_json::from_str(json).map_err(|_| Failure("invalid_response"))?;
    let too_long = |text: &str, max: usize| text.trim().is_empty() || text.chars().count() > max;
    if raw.evidence.len() > MAX_EVIDENCE
        || raw.evidence.iter().any(|e| too_long(&e.quote, MAX_QUOTE))
        || raw.questions.len() > MAX_QUESTIONS
        || raw.questions.iter().any(|q| too_long(q, MAX_QUESTION))
    {
        return Err(Failure("invalid_response"));
    }

    // Grounding: a single invented quote discredits the whole answer.
    if raw.evidence.iter().any(|e| !note.contains(&e.quote)) {
        return Err(Failure("invalid_quote"));
    }
    let quotes = |field: Field| {
        raw.evidence
            .iter()
            .filter(move |e| e.field == field)
            .map(|e| e.quote.as_str())
            .collect::<Vec<_>>()
    };
    let populated = [
        (Field::Intent, raw.intent != Intent::Review),
        (Field::Date, raw.date.is_some()),
        (Field::Start, raw.start.is_some()),
        (Field::End, raw.end.is_some()),
        (Field::Purchase, raw.purchase.is_some()),
    ];
    if populated
        .iter()
        .any(|(field, set)| *set && quotes(*field).is_empty())
    {
        return Err(Failure("ungrounded_field"));
    }

    let mut questions = raw.questions.clone();
    let mut warnings = Vec::new();
    let mut ask = |code: &'static str, question: &str| {
        if !warnings.contains(&code) {
            warnings.push(code);
            questions.push(question.to_string());
        }
    };

    let mut date = None;
    if let Some(text) = &raw.date {
        let parsed = parse_date(text).ok_or(Failure("invalid_response"))?;
        let supported = quotes(Field::Date)
            .iter()
            .any(|quote| names_date(quote, parsed));
        if parsed != context.date {
            ask(
                "different_date",
                "The message is about a different date. Which day is meant?",
            );
        } else if !supported {
            ask("unsupported_date", "Which exact date does the host mean?");
        } else {
            date = Some(text.clone());
        }
    }

    let parse = |text: &Option<String>| match text {
        None => Ok(None),
        Some(text) => Minute::parse(text)
            .map(Some)
            .ok_or(Failure("invalid_response")),
    };
    let (mut start, mut end) = (parse(&raw.start)?, parse(&raw.end)?);
    let supported = |field: Field, value: Option<Minute>| {
        value.is_none_or(|value| quotes(field).iter().any(|q| times_in(q).contains(&value)))
    };
    if !supported(Field::Start, start) || !supported(Field::End, end) {
        ask(
            "unsupported_time",
            "What are the exact start and end times, with am or pm?",
        );
        (start, end) = (None, None);
    }
    if let (Some(from), Some(to)) = (start, end)
        && from >= to
    {
        ask(
            "reversed_times",
            "The end is not after the start. What are the exact times?",
        );
        (start, end) = (None, None);
    }
    if times_in(note).len() > 2 && (start.is_some() || end.is_some()) {
        ask(
            "competing_times",
            "The message gives more than one set of times. Which one applies?",
        );
        (start, end) = (None, None);
    }

    let mut purchase = raw.purchase;
    if purchase == Some(false) && mentions_purchase_condition(note) {
        ask(
            "purchase_conflict",
            "Does someone need to buy anything before sitting down?",
        );
        purchase = None;
    }

    let mut intent = raw.intent;
    let unresolved = !warnings.is_empty() || purchase == Some(true);
    if intent == Intent::Offer && unresolved {
        intent = Intent::Review;
    }

    let evidence = raw
        .evidence
        .iter()
        .map(|e| Quote {
            field: e.field.name().into(),
            quote: e.quote.clone(),
            range: utf16_range(note, &e.quote),
        })
        .collect();
    let proposal = Proposal {
        intent,
        date,
        start: start.map(Minute::hhmm),
        end: end.map(Minute::hhmm),
        purchase,
        evidence,
        questions,
    };
    Ok((proposal, warnings))
}

/// The local classifier only suggests an intent. A purchase condition in the
/// wording still escalates it to a person.
pub fn intent_only(intent: Intent, note: &str) -> Checked {
    let mut warnings = vec!["intent_only"];
    let mut questions =
        vec!["Read the message and enter the date, hours and free access yourself.".to_string()];
    let mut intent = intent;
    if mentions_purchase_condition(note) && intent == Intent::Offer {
        intent = Intent::Review;
        warnings.push("purchase_conflict");
        questions.push("Does someone need to buy anything before sitting down?".into());
    }
    let proposal = Proposal {
        intent,
        date: None,
        start: None,
        end: None,
        purchase: None,
        evidence: Vec::new(),
        questions,
    };
    (proposal, warnings)
}

/// Browser string offsets, or nothing if the words occur more than once.
fn utf16_range(note: &str, quote: &str) -> Option<[usize; 2]> {
    let first = note.find(quote)?;
    let next = first + note[first..].chars().next()?.len_utf8();
    if note[next..].contains(quote) {
        return None;
    }
    let start = note[..first].encode_utf16().count();
    Some([start, start + quote.encode_utf16().count()])
}

fn names_date(quote: &str, date: chrono::NaiveDate) -> bool {
    let lower = quote.to_lowercase();
    if lower.contains(&date.to_string()) {
        return true;
    }
    let day = date.day().to_string();
    let has_day = lower
        .split(|c: char| !c.is_ascii_digit())
        .any(|part| part == day);
    let month = date.format("%b").to_string().to_lowercase();
    has_day && lower.contains(&month)
}

/// Distinct, unambiguous clock times. "5" or "11" alone is ambiguous and is
/// left out; "11:20" without am or pm is read on the 24-hour clock.
pub fn times_in(text: &str) -> Vec<Minute> {
    let lower = text
        .to_lowercase()
        .replace("a.m.", "am")
        .replace("p.m.", "pm");
    let chars: Vec<char> = lower.chars().collect();
    let mut found = Vec::new();
    let mut add = |minute: u16| {
        if !found.contains(&Minute(minute)) {
            found.push(Minute(minute));
        }
    };
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_alphabetic() {
            let start = i;
            while i < chars.len() && chars[i].is_alphabetic() {
                i += 1;
            }
            let word: String = chars[start..i].iter().collect();
            if word == "noon" || word == "midday" {
                add(720);
            }
            continue;
        }
        if !chars[i].is_ascii_digit() {
            i += 1;
            continue;
        }
        let number = |i: &mut usize| {
            let start = *i;
            while *i < chars.len() && chars[*i].is_ascii_digit() {
                *i += 1;
            }
            chars[start..*i].iter().collect::<String>()
        };
        let hour = number(&mut i);
        let mut minutes = None;
        if i + 1 < chars.len() && matches!(chars[i], ':' | '.') && chars[i + 1].is_ascii_digit() {
            i += 1;
            minutes = Some(number(&mut i));
        }
        let mut j = i;
        while j < chars.len() && chars[j] == ' ' {
            j += 1;
        }
        let suffix: String = chars[j..].iter().take(2).collect();
        let ends = chars.get(j + 2).is_none_or(|c| !c.is_alphanumeric());
        let half = match suffix.as_str() {
            "am" if ends => Some(0),
            "pm" if ends => Some(12),
            _ => None,
        };
        let (Ok(hour), Ok(minute)) = (
            hour.parse::<u16>(),
            minutes.as_deref().unwrap_or("0").parse::<u16>(),
        ) else {
            continue;
        };
        if minute > 59 || minutes.as_ref().is_some_and(|m| m.len() != 2) {
            continue;
        }
        match half {
            Some(offset) if (1..=12).contains(&hour) => {
                i = j + 2;
                add((hour % 12 + offset) * 60 + minute);
            }
            None if minutes.is_some() && hour < 24 => add(hour * 60 + minute),
            _ => {}
        }
    }
    found
}

/// Looks for "buy", "order" and similar wording that isn't negated.
pub fn mentions_purchase_condition(note: &str) -> bool {
    let lower = note.to_lowercase().replace('’', "'");
    let words: Vec<&str> = lower
        .split(|c: char| !c.is_alphanumeric() && c != '\'')
        .filter(|word| !word.is_empty())
        .collect();
    const NEGATIONS: [&str; 9] = [
        "no", "not", "without", "don't", "needn't", "never", "nothing", "isn't", "doesn't",
    ];
    words.iter().enumerate().any(|(i, word)| {
        let buying = ["buy", "purchas", "order", "customer", "paying"]
            .iter()
            .any(|stem| word.starts_with(stem));
        buying
            && !words[i.saturating_sub(4)..i]
                .iter()
                .any(|w| NEGATIONS.contains(w))
    })
}
