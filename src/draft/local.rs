//! A small trained classifier for use without a provider key.
//!
//! Multinomial Naive Bayes over character 3-5 grams with Laplace smoothing.
//! It predicts intent only and abstains when the evidence is thin.

use super::Intent;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};

const TRAINING: &str = include_str!("../../fixtures/intent-train.jsonl");
const LABELS: [Intent; 3] = [Intent::Offer, Intent::Withdrawal, Intent::Review];
/// Smallest accepted per-gram log-likelihood margin over the runner-up. Chosen
/// by leave-one-out on the training notes, before any held-out note was run.
const THRESHOLD: f64 = 0.02;

#[derive(Clone, Deserialize)]
pub struct Example {
    pub note: String,
    pub intent: Intent,
}

pub struct Classifier {
    counts: [HashMap<String, f64>; 3],
    totals: [f64; 3],
    priors: [f64; 3],
    vocabulary: f64,
}

pub fn training_examples() -> Vec<Example> {
    TRAINING
        .lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| serde_json::from_str(line).expect("bundled training data is valid"))
        .collect()
}

fn grams(note: &str) -> Vec<String> {
    let words = note
        .to_lowercase()
        .replace('’', "'")
        .split(|c: char| !c.is_alphanumeric() && c != '\'')
        .filter(|word| !word.is_empty())
        // Digits say when, not what: 11 and 9 should look the same.
        .map(|word| {
            word.chars()
                .map(|c| if c.is_numeric() { '0' } else { c })
                .collect()
        })
        .collect::<Vec<String>>()
        .join(" ");
    let chars: Vec<char> = format!(" {words} ").chars().collect();
    (3..=5)
        .flat_map(|n| {
            chars
                .windows(n)
                .map(|w| w.iter().collect::<String>())
                .collect::<Vec<_>>()
        })
        .collect()
}

impl Classifier {
    pub fn bundled() -> Classifier {
        Classifier::train(&training_examples())
    }

    pub fn train(examples: &[Example]) -> Classifier {
        let mut counts: [HashMap<String, f64>; 3] = Default::default();
        let (mut totals, mut priors) = ([0.0; 3], [0.0; 3]);
        let mut vocabulary = HashSet::new();
        for example in examples {
            let label = LABELS
                .iter()
                .position(|l| *l == example.intent)
                .unwrap_or(2);
            priors[label] += 1.0;
            for gram in grams(&example.note) {
                vocabulary.insert(gram.clone());
                *counts[label].entry(gram).or_default() += 1.0;
                totals[label] += 1.0;
            }
        }
        let all: f64 = priors.iter().sum();
        for prior in &mut priors {
            *prior = ((*prior + 1.0) / (all + 3.0)).ln();
        }
        Classifier {
            counts,
            totals,
            priors,
            vocabulary: vocabulary.len() as f64,
        }
    }

    pub fn id(&self) -> String {
        "restrelay-intent-nb-1".into()
    }

    pub fn scored(&self, note: &str) -> Option<(Intent, f64)> {
        let grams = grams(note);
        if grams.is_empty() {
            return None;
        }
        let mut scores: Vec<(f64, usize)> = (0..3)
            .map(|label| {
                let likelihood: f64 = grams
                    .iter()
                    .map(|gram| {
                        let count = self.counts[label].get(gram).copied().unwrap_or(0.0);
                        ((count + 1.0) / (self.totals[label] + self.vocabulary)).ln()
                    })
                    .sum();
                (self.priors[label] + likelihood, label)
            })
            .collect();
        scores.sort_by(|a, b| b.0.total_cmp(&a.0));
        Some((
            LABELS[scores[0].1],
            (scores[0].0 - scores[1].0) / grams.len() as f64,
        ))
    }

    pub fn classify(&self, note: &str) -> Option<Intent> {
        self.scored(note)
            .filter(|(_, margin)| *margin >= THRESHOLD)
            .map(|(intent, _)| intent)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Development measurement only. Prints the numbers used to set THRESHOLD.
    #[test]
    fn leave_one_out_on_training_notes() {
        let examples = training_examples();
        let results: Vec<(bool, f64)> = (0..examples.len())
            .map(|i| {
                let mut rest = examples.clone();
                let held = rest.remove(i);
                let (intent, margin) = Classifier::train(&rest).scored(&held.note).unwrap();
                (intent == held.intent, margin)
            })
            .collect();
        for threshold in [0.0, 0.01, 0.02, 0.03, 0.05, 0.08] {
            let kept: Vec<_> = results.iter().filter(|(_, m)| *m >= threshold).collect();
            let right = kept.iter().filter(|(ok, _)| *ok).count();
            println!(
                "threshold {threshold}: {right}/{} kept, {} total",
                kept.len(),
                results.len()
            );
        }
        let right = results
            .iter()
            .filter(|(ok, m)| *ok && *m >= THRESHOLD)
            .count();
        assert!(right * 2 > results.len(), "{right}/{}", results.len());
    }
}
