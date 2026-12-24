//! Scores both legs, ranks complete pairs and explains the outcome.
//! Pure: no clock, storage or network access.

use super::eligibility::{eligible, passable, turnaround_known};
use super::types::*;
use std::collections::BTreeSet;
use thiserror::Error;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum DomainError {
    #[error("distance overflow")]
    Overflow,
}

/// The chosen pair, before reliance and wording are added.
#[derive(Clone, Debug)]
pub struct Decision {
    pub status: Status,
    pub out: Option<LegScore>,
    pub back: Option<LegScore>,
    pub total: Option<Mm>,
    pub excess: Option<Mm>,
    pub budget_excess: Option<Mm>,
    pub minimum_budget_shortfall: Option<Mm>,
}

#[derive(Clone, Debug)]
pub struct Plan {
    pub status: Status,
    pub out: Option<LegScore>,
    pub back: Option<LegScore>,
    pub total: Option<Mm>,
    pub excess: Option<Mm>,
    pub budget_excess: Option<Mm>,
    pub minimum_budget_shortfall: Option<Mm>,
    pub depends_on: Vec<NodeId>,
    pub reason_code: &'static str,
    pub reason: String,
    pub notes: Vec<String>,
}

// ------------------------------------------------------------------ scoring

fn score_with(
    path: &Path,
    snapshot: &Snapshot,
    trip: &Trip,
    seat: impl Fn(&str) -> Option<Coverage>,
) -> Result<LegScore, PathExclusion> {
    let destination = path.nodes.last().ok_or(PathExclusion::MissingEdge)?;
    let mut anchor = path.nodes[0].clone();
    let (mut total, mut gap) = (Mm(0), Mm(0));
    let (mut stretches, mut used) = (Vec::<Stretch>::new(), Vec::new());

    for pair in path.nodes.windows(2) {
        let edge = passable(&pair[0], &pair[1], &snapshot.topology, trip)?;
        // The edge counts before any reset, so the last one always contributes.
        total = total
            .checked_add(edge.length)
            .ok_or(PathExclusion::TooLong)?;
        gap = gap.checked_add(edge.length).ok_or(PathExclusion::TooLong)?;
        let arrived = &edge.to == destination;
        let coverage = if arrived { None } else { seat(&edge.to) };
        if arrived || coverage.is_some() {
            stretches.push(Stretch {
                from: anchor,
                to: edge.to.clone(),
                length: gap,
            });
            anchor = edge.to.clone();
            gap = Mm(0);
            used.extend(coverage);
        }
    }

    // First maximum in travel order, for a stable explanation.
    let mut largest = stretches
        .first()
        .cloned()
        .ok_or(PathExclusion::MissingEdge)?;
    for stretch in &stretches[1..] {
        if stretch.length > largest.length {
            largest = stretch.clone();
        }
    }
    let excess = largest.length.saturating_sub(trip.max_gap);
    Ok(LegScore {
        path: path.clone(),
        total,
        stretches,
        largest,
        used,
        excess,
    })
}

pub fn score_path(
    path: &Path,
    leg: &Window,
    snapshot: &Snapshot,
    trip: &Trip,
) -> Result<LegScore, PathExclusion> {
    score_with(path, snapshot, trip, |stop| {
        eligible(stop, leg, snapshot, trip).ok()
    })
}

fn score_all(paths: &[Path], leg: &Window, snapshot: &Snapshot, trip: &Trip) -> Vec<LegScore> {
    paths
        .iter()
        .filter_map(|path| score_path(path, leg, snapshot, trip).ok())
        .collect()
}

// ------------------------------------------------------------------ ranking

struct Pair<'a> {
    out: &'a LegScore,
    back: &'a LegScore,
    total: Mm,
    worst: Mm,
    excess: Mm,
    failures: u8,
    budget_excess: Mm,
}

impl<'a> Pair<'a> {
    fn new(out: &'a LegScore, back: &'a LegScore, trip: &Trip) -> Result<Self, DomainError> {
        let total = out
            .total
            .checked_add(back.total)
            .ok_or(DomainError::Overflow)?;
        let worst = out.largest.length.max(back.largest.length);
        Ok(Pair {
            out,
            back,
            total,
            worst,
            excess: worst.saturating_sub(trip.max_gap),
            failures: u8::from(out.excess > Mm(0)) + u8::from(back.excess > Mm(0)),
            budget_excess: trip
                .budget
                .map_or(Mm(0), |budget| total.saturating_sub(budget)),
        })
    }
    fn ids(&self) -> (&str, &str) {
        (&self.out.path.id, &self.back.path.id)
    }
    fn gap_ok(&self) -> bool {
        self.excess == Mm(0)
    }
    fn budget_ok(&self) -> bool {
        self.budget_excess == Mm(0)
    }
}

pub fn solve_core(snapshot: &Snapshot, trip: &Trip) -> Result<Decision, DomainError> {
    let topology = &snapshot.topology;
    let outs = score_all(&topology.out, &trip.out, snapshot, trip);
    let backs = score_all(&topology.back, &trip.back, snapshot, trip);

    let separate = |status| {
        // Legs shown for information only: no combined figures are claimed.
        let best = |scores: &[LegScore]| {
            scores
                .iter()
                .min_by_key(|s| (s.excess, s.total, s.path.id.clone()))
                .cloned()
        };
        Decision {
            status,
            out: best(&outs),
            back: best(&backs),
            total: None,
            excess: None,
            budget_excess: None,
            minimum_budget_shortfall: None,
        }
    };
    if outs.is_empty() || backs.is_empty() {
        return Ok(separate(Status::NoCheckedPath));
    }
    if !turnaround_known(topology, trip) {
        return Ok(separate(Status::UnknownTurnaround));
    }

    let mut pairs = Vec::with_capacity(outs.len() * backs.len());
    for out in &outs {
        for back in &backs {
            pairs.push(Pair::new(out, back, trip)?);
        }
    }

    let shortest = |pool: &mut dyn Iterator<Item = &Pair>| -> Option<usize> {
        pool.min_by_key(|p| (p.total, p.worst, p.ids()))
            .and_then(|best| pairs.iter().position(|p| std::ptr::eq(p, best)))
    };
    let closest = |pool: &mut dyn Iterator<Item = &Pair>| -> Option<usize> {
        pool.min_by_key(|p| (p.excess, p.failures, p.total, p.ids()))
            .and_then(|best| pairs.iter().position(|p| std::ptr::eq(p, best)))
    };
    let (status, index) =
        if let Some(i) = shortest(&mut pairs.iter().filter(|p| p.gap_ok() && p.budget_ok())) {
            (Status::Fits, i)
        } else if let Some(i) = shortest(&mut pairs.iter().filter(|p| p.gap_ok())) {
            (Status::OverBudget, i)
        } else if let Some(i) = closest(&mut pairs.iter().filter(|p| p.budget_ok())) {
            (Status::OverGap, i)
        } else {
            let i = closest(&mut pairs.iter()).unwrap_or(0);
            (Status::OverGap, i)
        };

    let chosen = &pairs[index];
    Ok(Decision {
        status,
        out: Some(chosen.out.clone()),
        back: Some(chosen.back.clone()),
        total: Some(chosen.total),
        excess: Some(chosen.excess),
        budget_excess: Some(chosen.budget_excess),
        minimum_budget_shortfall: pairs.iter().map(|p| p.budget_excess).min(),
    })
}

/// Seats without which no pair would still meet the original limits.
fn reliance(
    decision: &Decision,
    snapshot: &Snapshot,
    trip: &Trip,
) -> Result<Vec<NodeId>, DomainError> {
    if decision.status != Status::Fits {
        return Ok(Vec::new());
    }
    let used: BTreeSet<NodeId> = [&decision.out, &decision.back]
        .into_iter()
        .flatten()
        .flat_map(|leg| leg.used.iter().map(|seat| seat.stop.clone()))
        .collect();
    let mut essential = Vec::new();
    for stop in used {
        let mut without = trip.clone();
        without.skip.insert(stop.clone());
        if solve_core(snapshot, &without)?.status != Status::Fits {
            essential.push(stop);
        }
    }
    Ok(essential)
}

pub fn solve(snapshot: &Snapshot, trip: &Trip) -> Result<Plan, DomainError> {
    let decision = solve_core(snapshot, trip)?;
    let depends_on = reliance(&decision, snapshot, trip)?;
    let (reason_code, reason, notes) = explain(&decision, snapshot, trip);
    Ok(Plan {
        status: decision.status,
        out: decision.out,
        back: decision.back,
        total: decision.total,
        excess: decision.excess,
        budget_excess: decision.budget_excess,
        minimum_budget_shortfall: decision.minimum_budget_shortfall,
        depends_on,
        reason_code,
        reason,
        notes,
    })
}

/// Length of the direct walk, only when that path is itself checked.
pub fn direct_length(leg: Leg, snapshot: &Snapshot, trip: &Trip) -> Option<Mm> {
    let topology = &snapshot.topology;
    let (paths, window) = match leg {
        Leg::Out => (&topology.out, &trip.out),
        Leg::Back => (&topology.back, &trip.back),
    };
    let direct = paths.iter().find(|path| path.nodes.len() == 2)?;
    score_path(direct, window, snapshot, trip)
        .ok()
        .map(|score| score.total)
}

// ------------------------------------------------------------------ wording

fn explain(
    decision: &Decision,
    snapshot: &Snapshot,
    trip: &Trip,
) -> (&'static str, String, Vec<String>) {
    let mut notes = Vec::new();
    match decision.status {
        Status::Fits => (
            "fits",
            format!(
                "Both walks fit your {} m preference.",
                trip.max_gap.metres()
            ),
            notes,
        ),
        Status::OverBudget => (
            "over_budget",
            format!(
                "The shortest option with enough breaks is {} m. Your total limit is {} m.",
                decision.total.unwrap_or_default().metres(),
                trip.budget.unwrap_or_default().metres()
            ),
            notes,
        ),
        Status::UnknownTurnaround => {
            let place = snapshot.topology.label(&trip.to).to_lowercase();
            (
                "unknown_turnaround",
                format!(
                    "We can’t confirm a seated break at the {place} between walks, so we can’t treat the two walks as separate."
                ),
                notes,
            )
        }
        Status::NoCheckedPath => {
            let (code, direction) = match (&decision.out, &decision.back) {
                (None, None) => ("no_path_both", "in either direction"),
                (None, Some(_)) => ("no_path_out", "there"),
                _ => ("no_path_back", "home"),
            };
            let mut reason = format!("We don’t have a checked path {direction} for these choices.");
            let missing = |leg: Leg| match leg {
                Leg::Out => decision.out.is_none(),
                Leg::Back => decision.back.is_none(),
            };
            let stairs_only = trip.avoid_stairs
                && [Leg::Out, Leg::Back]
                    .into_iter()
                    .filter(|l| missing(*l))
                    .all(|leg| {
                        let (paths, window) = leg_paths(leg, snapshot, trip);
                        let relaxed = Trip {
                            avoid_stairs: false,
                            ..trip.clone()
                        };
                        !score_all(paths, window, snapshot, &relaxed).is_empty()
                    });
            if stairs_only {
                reason.push_str(" Every checked path uses stairs, which you asked to avoid.");
            }
            if !turnaround_known(&snapshot.topology, trip) {
                let place = snapshot.topology.label(&trip.to).to_lowercase();
                notes.push(format!(
                    "We also can’t confirm a seated break at the {place}."
                ));
            }
            (code, reason, notes)
        }
        Status::OverGap => {
            let failing = |leg: &Option<LegScore>| leg.clone().filter(|l| l.excess > Mm(0));
            let (out, back) = (failing(&decision.out), failing(&decision.back));
            let code = match (&out, &back) {
                (Some(_), Some(_)) => "both_gaps",
                (Some(_), None) => "out_gap",
                _ => "return_gap",
            };
            let mut sentences: Vec<String> = Vec::new();
            for (leg, score) in [(Leg::Out, out), (Leg::Back, back)] {
                let Some(score) = score else { continue };
                if let Some(cause) = gap_cause(leg, &score, snapshot, trip)
                    && !sentences.contains(&cause)
                {
                    sentences.push(cause);
                }
                sentences.push(format!(
                    "{} has a {} m stretch, {} m above your preference.",
                    if leg == Leg::Out {
                        "The walk there"
                    } else {
                        "The return"
                    },
                    score.largest.length.metres(),
                    score.excess.metres()
                ));
            }
            let over = decision.budget_excess.unwrap_or_default();
            if let (Some(budget), true) = (trip.budget, over > Mm(0)) {
                sentences.push(format!(
                    "Both walks together are also {} m over your {} m total limit.",
                    over.metres(),
                    budget.metres()
                ));
                let shortfall = decision.minimum_budget_shortfall.unwrap_or_default();
                notes.push(format!(
                    "Even the shortest checked pair of walks is {} m over your total limit, and it doesn’t have enough breaks.",
                    shortfall.metres()
                ));
            }
            (code, sentences.join(" "), notes)
        }
    }
}

fn leg_paths<'a>(leg: Leg, snapshot: &'a Snapshot, trip: &'a Trip) -> (&'a [Path], &'a Window) {
    match leg {
        Leg::Out => (&snapshot.topology.out, &trip.out),
        Leg::Back => (&snapshot.topology.back, &trip.back),
    }
}

/// The actual exclusion that, if lifted, would have closed this gap.
fn gap_cause(leg: Leg, chosen: &LegScore, snapshot: &Snapshot, trip: &Trip) -> Option<String> {
    let (paths, window) = leg_paths(leg, snapshot, trip);
    let fits = |score: &LegScore| score.excess == Mm(0);
    let label = |stop: &str| snapshot.topology.label(stop).to_lowercase();

    if score_all(paths, window, snapshot, trip).iter().any(fits) {
        return Some("Your total limit rules out the longer path with enough breaks.".into());
    }

    let unskipped = Trip {
        skip: BTreeSet::new(),
        ..trip.clone()
    };
    for path in paths {
        if let Ok(score) = score_path(path, window, snapshot, &unskipped)
            && fits(&score)
        {
            let skipped: Vec<String> = score
                .used
                .iter()
                .filter(|seat| trip.skip.contains(&seat.stop))
                .map(|seat| format!("the {}", label(&seat.stop)))
                .collect();
            if !skipped.is_empty() {
                return Some(format!("You chose to skip {}.", skipped.join(" and ")));
            }
        }
    }

    // Would a published seat have helped at another time of day?
    let timing = |stop: &str| {
        let public = snapshot.is_public(stop);
        eligible(stop, window, snapshot, trip)
            .err()
            .filter(|exclusion| {
                public
                    && matches!(
                        exclusion,
                        Exclusion::StartsLate | Exclusion::EndsEarly | Exclusion::Expired
                    )
            })
    };
    for path in paths {
        let hypothetical = score_with(path, snapshot, trip, |stop| {
            eligible(stop, window, snapshot, trip).ok().or_else(|| {
                timing(stop).map(|_| Coverage {
                    stop: stop.to_string(),
                    window: *window,
                    expires: window.end,
                })
            })
        });
        let Ok(score) = hypothetical else { continue };
        if !fits(&score) {
            continue;
        }
        let blocked = score
            .used
            .iter()
            .find_map(|seat| timing(&seat.stop).map(|why| (seat.stop.clone(), why)));
        let Some((stop, why)) = blocked else { continue };
        let offer = snapshot.offer(&stop)?;
        let name = label(&stop);
        return Some(match why {
            Exclusion::StartsLate => {
                format!(
                    "The {name} starts offering a seat at {}.",
                    offer.start?.spoken()
                )
            }
            Exclusion::Expired => {
                format!("The confirmation for the {name} seat has expired.")
            }
            _ if offer.expires? < offer.end? => format!(
                "The confirmation for the {name} seat runs out at {}.",
                offer.expires?.spoken()
            ),
            _ => format!(
                "The {name} stops offering a seat at {}.",
                offer.end?.spoken()
            ),
        });
    }

    if trip.avoid_stairs {
        let relaxed = Trip {
            avoid_stairs: false,
            ..trip.clone()
        };
        if score_all(paths, window, snapshot, &relaxed)
            .iter()
            .any(fits)
        {
            return Some("A path with enough breaks uses stairs, which you asked to avoid.".into());
        }
    }

    let mut opened = snapshot.clone();
    for edge in opened.topology.edges.values_mut() {
        edge.status = EdgeStatus::Checked;
    }
    if score_all(paths, window, &opened, trip).iter().any(fits) {
        return Some(
            "A path with enough breaks can’t be used because part of it isn’t checked.".into(),
        );
    }

    chosen
        .used
        .is_empty()
        .then(|| "No confirmed seat covers this time.".into())
}
