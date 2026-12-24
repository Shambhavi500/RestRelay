//! Acceptance cases S01-S20 and V01-V05 from implementation.md section 15.

use proptest::prelude::*;
use restrelay::domain::{
    fixture::{Fixture, PHARMACY_JSON},
    request::{PlanRequest, validate},
    solver::{Plan, score_path, solve},
    types::*,
};
use serde_json::{Value, json};

fn m(minute: &str) -> Minute {
    Minute::parse(minute).unwrap()
}
fn win(start: &str, end: &str) -> Window {
    Window::new(m(start), m(end)).unwrap()
}
fn mm(metres: u64) -> Mm {
    Mm::from_metres(metres).unwrap()
}

fn seed() -> Snapshot {
    Fixture::pharmacy().unwrap().snapshot()
}

fn approved() -> Snapshot {
    let mut snapshot = seed();
    let tailor = offer(&mut snapshot, "T");
    tailor.state = OfferState::Approved;
    tailor.permission = Some(true);
    snapshot.revision = 2;
    snapshot
}

fn offer<'a>(snapshot: &'a mut Snapshot, stop: &str) -> &'a mut Offer {
    snapshot.offers.iter_mut().find(|o| o.stop == stop).unwrap()
}

fn edge<'a>(snapshot: &'a mut Snapshot, from: &str, to: &str) -> &'a mut Edge {
    snapshot
        .topology
        .edges
        .get_mut(&(from.into(), to.into()))
        .unwrap()
}

fn trip() -> Trip {
    Trip {
        from: "G".into(),
        to: "P".into(),
        out: win("10:00", "10:15"),
        back: win("11:30", "11:45"),
        max_gap: mm(140),
        budget: None,
        avoid_stairs: true,
        skip: Default::default(),
    }
}

/// (status, out path, out max, back path, back max, total, excess)
type Shape = (Status, String, u64, String, u64, u64, u64);

fn shape(plan: &Plan) -> Shape {
    let (out, back) = (plan.out.as_ref().unwrap(), plan.back.as_ref().unwrap());
    (
        plan.status,
        out.path.id.clone(),
        out.largest.length.metres(),
        back.path.id.clone(),
        back.largest.length.metres(),
        plan.total.unwrap().metres(),
        plan.excess.unwrap().metres(),
    )
}

fn expect(status: Status, out: (&str, u64), back: (&str, u64), total: u64, excess: u64) -> Shape {
    (
        status,
        out.0.into(),
        out.1,
        back.0.into(),
        back.1,
        total,
        excess,
    )
}

#[test]
fn s01_reset_warns_about_the_return() {
    let snapshot = seed();
    assert_eq!(snapshot.revision, 1);
    let plan = solve(&snapshot, &trip()).unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::OverGap, ("G>B>P", 130), ("P>G", 220), 460, 80)
    );
    assert_eq!(plan.reason_code, "return_gap");
    assert_eq!(
        plan.reason,
        "The bakery stops offering a seat at 11 am. The return has a 220 m stretch, 80 m above your preference."
    );
    assert!(plan.depends_on.is_empty());
}

#[test]
fn s02_earlier_return_fits_through_bakery() {
    let plan = solve(
        &seed(),
        &Trip {
            back: win("10:30", "10:45"),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::Fits, ("G>B>P", 130), ("P>B>G", 130), 480, 0)
    );
    assert_eq!(plan.depends_on, ["B"]);
}

#[test]
fn s03_exact_closing_time_is_covered() {
    let plan = solve(
        &seed(),
        &Trip {
            back: win("10:45", "11:00"),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::Fits, ("G>B>P", 130), ("P>B>G", 130), 480, 0)
    );
}

#[test]
fn s04_one_minute_past_closing_is_not_covered() {
    let plan = solve(
        &seed(),
        &Trip {
            back: win("10:46", "11:01"),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::OverGap, ("G>B>P", 130), ("P>G", 220), 460, 80)
    );
}

#[test]
fn s05_approved_tailor_fits_exactly() {
    let plan = solve(&approved(), &trip()).unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::Fits, ("G>B>P", 130), ("P>T>G", 140), 500, 0)
    );
    assert_eq!(plan.back.as_ref().unwrap().total, mm(260));
    assert_eq!(plan.depends_on, ["B", "T"]);
}

#[test]
fn s06_one_metre_under_is_reported() {
    let plan = solve(
        &approved(),
        &Trip {
            max_gap: mm(139),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::OverGap, ("G>B>P", 130), ("P>T>G", 140), 500, 1)
    );
}

#[test]
fn s07_budget_one_metre_short() {
    let plan = solve(
        &approved(),
        &Trip {
            budget: Some(mm(499)),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(plan.status, Status::OverBudget);
    assert_eq!(plan.total, Some(mm(500)));
    assert_eq!(plan.budget_excess, Some(mm(1)));
    assert_eq!(plan.excess, Some(mm(0)));
    assert_eq!(
        plan.reason,
        "The shortest option with enough breaks is 500 m. Your total limit is 499 m."
    );
}

#[test]
fn s08_budget_exact_fits() {
    let plan = solve(
        &approved(),
        &Trip {
            budget: Some(mm(500)),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(plan.status, Status::Fits);
}

#[test]
fn s09_expiry_inside_the_window_does_not_count() {
    let mut snapshot = approved();
    offer(&mut snapshot, "T").expires = Some(m("11:40"));
    let plan = solve(&snapshot, &trip()).unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::OverGap, ("G>B>P", 130), ("P>G", 220), 460, 80)
    );
}

#[test]
fn s10_withdrawal_restores_the_warning() {
    let mut snapshot = approved();
    offer(&mut snapshot, "T").state = OfferState::Withdrawn;
    let plan = solve(&snapshot, &trip()).unwrap();
    let original = solve(&seed(), &trip()).unwrap();
    assert_eq!(shape(&plan), shape(&original));
    assert_eq!(plan.reason, original.reason);
}

#[test]
fn s11_skip_bakery() {
    let plan = solve(
        &approved(),
        &Trip {
            skip: ["B".into()].into(),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::OverGap, ("G>P", 220), ("P>T>G", 140), 480, 80)
    );
    assert_eq!(plan.reason_code, "out_gap");
    assert!(
        plan.reason.starts_with("You chose to skip the bakery."),
        "{}",
        plan.reason
    );
}

#[test]
fn s12_skip_tailor_then_undo() {
    let snapshot = approved();
    let skipped = solve(
        &snapshot,
        &Trip {
            skip: ["T".into()].into(),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(
        shape(&skipped),
        expect(Status::OverGap, ("G>B>P", 130), ("P>G", 220), 460, 80)
    );
    assert!(
        skipped.reason.starts_with("You chose to skip the tailor."),
        "{}",
        skipped.reason
    );
    let undone = solve(&snapshot, &trip()).unwrap();
    assert_eq!((undone.status, undone.total), (Status::Fits, Some(mm(500))));
}

#[test]
fn s13_unknown_turnaround_never_claims_a_total() {
    for rest in [
        None,
        Some(EndpointRest::Unknown),
        Some(EndpointRest::None),
        Some(EndpointRest::During(win("10:20", "12:00"))),
        Some(EndpointRest::During(win("10:00", "11:29"))),
    ] {
        let mut snapshot = approved();
        match rest {
            None => snapshot.topology.rest.remove("P"),
            Some(rest) => snapshot.topology.rest.insert("P".into(), rest),
        };
        let plan = solve(&snapshot, &trip()).unwrap();
        assert_eq!(plan.status, Status::UnknownTurnaround, "{rest:?}");
        assert_eq!((plan.total, plan.excess), (None, None));
        assert!(plan.depends_on.is_empty());
    }
    let mut snapshot = approved();
    let exact = EndpointRest::During(win("10:15", "11:30"));
    snapshot.topology.rest.insert("P".into(), exact);
    assert_eq!(solve(&snapshot, &trip()).unwrap().status, Status::Fits);
}

#[test]
fn s14_no_checked_path_out_keeps_the_return() {
    let mut snapshot = seed();
    for to in ["B", "T", "P"] {
        edge(&mut snapshot, "G", to).status = EdgeStatus::Blocked;
    }
    let plan = solve(&snapshot, &trip()).unwrap();
    assert_eq!(plan.status, Status::NoCheckedPath);
    assert_eq!(plan.reason_code, "no_path_out");
    assert!(plan.out.is_none());
    assert!(plan.back.is_some());
    assert_eq!(plan.total, None);
}

#[test]
fn s15_stairs_filter() {
    let mut snapshot = seed();
    edge(&mut snapshot, "G", "B").stairs = true;
    let avoiding = solve(&snapshot, &trip()).unwrap();
    assert_ne!(avoiding.out.as_ref().unwrap().path.id, "G>B>P");
    assert!(avoiding.reason.contains("stairs"), "{}", avoiding.reason);
    let allowed = solve(
        &snapshot,
        &Trip {
            avoid_stairs: false,
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(allowed.out.as_ref().unwrap().path.id, "G>B>P");
    assert_eq!(allowed.out.unwrap().largest.length, mm(130));
}

#[test]
fn s16_equality_fits_directly() {
    let plan = solve(
        &seed(),
        &Trip {
            max_gap: mm(220),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::Fits, ("G>P", 220), ("P>G", 220), 440, 0)
    );
    assert!(plan.depends_on.is_empty());
}

#[test]
fn s17_budget_forces_two_direct_walks() {
    let plan = solve(
        &seed(),
        &Trip {
            budget: Some(mm(440)),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::OverGap, ("G>P", 220), ("P>G", 220), 440, 80)
    );
    assert_eq!(plan.reason_code, "both_gaps");
    assert_eq!(plan.budget_excess, Some(mm(0)));
    assert_eq!(plan.out.unwrap().excess, mm(80));
}

#[test]
fn s18_neither_limit_can_be_met() {
    let plan = solve(
        &seed(),
        &Trip {
            budget: Some(mm(439)),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(
        shape(&plan),
        expect(Status::OverGap, ("G>B>P", 130), ("P>G", 220), 460, 80)
    );
    assert_eq!(plan.budget_excess, Some(mm(21)));
    assert_eq!(plan.minimum_budget_shortfall, Some(mm(1)));
    assert!(
        plan.reason.contains("21 m over your 439 m total limit"),
        "{}",
        plan.reason
    );
}

#[test]
fn s19_a_waypoint_alone_never_resets_the_gap() {
    let path = Path::new(vec!["P".into(), "B".into(), "G".into()]);
    let trip = trip();
    let score = score_path(&path, &trip.back, &seed(), &trip).unwrap();
    assert_eq!(score.stretches.len(), 1);
    assert_eq!(score.largest.length, mm(240));
    assert!(score.used.is_empty());
}

#[test]
fn s20_exact_offer_coverage() {
    let mut snapshot = approved();
    let tailor = offer(&mut snapshot, "T");
    (tailor.start, tailor.end) = (Some(m("11:30")), Some(m("11:45")));
    tailor.expires = Some(m("11:45"));
    assert_eq!(solve(&snapshot, &trip()).unwrap().status, Status::Fits);
    offer(&mut snapshot, "T").expires = Some(m("11:44"));
    assert_eq!(solve(&snapshot, &trip()).unwrap().status, Status::OverGap);
}

// ---------------------------------------------------------------- V01

fn request(change: impl FnOnce(&mut Value)) -> Result<PlanRequest, serde_json::Error> {
    let mut body = json!({
        "graph_id": "pharmacy", "date": "2026-12-24",
        "trip": {"from": "G", "to": "P", "out": ["10:00", "10:15"], "back": ["11:30", "11:45"],
                 "max_gap_m": 140, "budget_m": null, "avoid_stairs": true, "skip_stops": []}
    });
    change(&mut body);
    serde_json::from_value(body)
}

#[test]
fn v01_requests_are_rejected_with_field_paths() {
    let topology = seed().topology;
    assert!(validate(&request(|_| {}).unwrap(), &topology).is_ok());
    let touching = request(|b| b["trip"]["back"] = json!(["10:15", "10:30"])).unwrap();
    assert!(validate(&touching, &topology).is_ok());

    let cases: Vec<(&str, Value, &str)> = vec![
        ("max_gap_m", json!(0), "trip.max_gap_m"),
        ("max_gap_m", json!(-5), "trip.max_gap_m"),
        ("max_gap_m", json!(12.5), "trip.max_gap_m"),
        ("max_gap_m", json!(140.0), "trip.max_gap_m"),
        ("max_gap_m", json!(100_001), "trip.max_gap_m"),
        ("max_gap_m", json!("140"), "trip.max_gap_m"),
        ("budget_m", json!(0), "trip.budget_m"),
        ("out", json!(["24:00", "10:15"]), "trip.out[0]"),
        ("out", json!(["9:00", "10:15"]), "trip.out[0]"),
        ("out", json!(["10:15", "10:00"]), "trip.out[1]"),
        ("back", json!(["10:14", "10:30"]), "trip.back[0]"),
        ("skip_stops", json!(["X"]), "trip.skip_stops[0]"),
        ("skip_stops", json!(["G"]), "trip.skip_stops[0]"),
        ("skip_stops", json!(["B", "B"]), "trip.skip_stops[1]"),
        ("from", json!("P"), "trip.from"),
    ];
    for (key, value, path) in cases {
        let request = request(|b| b["trip"][key] = value.clone()).unwrap();
        let errors = validate(&request, &topology).unwrap_err();
        assert_eq!(errors[0].path, path, "{key}={value}");
    }
    assert!(request(|b| b["trip"]["avoid_stairs"] = json!("yes")).is_err());
    assert!(request(|b| b["trip"]["edges"] = json!([])).is_err());
    for date in ["2026-12-25", "2026-02-30", "24-12-2026"] {
        let request = request(|b| b["date"] = json!(date)).unwrap();
        assert_eq!(validate(&request, &topology).unwrap_err()[0].path, "date");
    }
}

#[test]
fn v01_fixture_import_rejects_bad_graphs() {
    let broken = |change: &dyn Fn(&mut Value)| {
        let mut value: Value = serde_json::from_str(PHARMACY_JSON).unwrap();
        change(&mut value);
        Fixture::parse(&value.to_string()).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|v| v["edges"][1] = v["edges"][0].clone()));
    assert!(broken(&|v| v["edges"][0][2] = json!(0)));
    assert!(broken(&|v| v["edges"][0][2] = json!(-1)));
    assert!(broken(&|v| v["edges"][0][1] = json!("G")));
    assert!(broken(&|v| v["edges"][0][1] = json!("Z")));
    assert!(broken(
        &|v| v["edge_columns"] = json!(["to", "from", "metres", "status", "stairs"])
    ));
    assert!(broken(&|v| v["paths"]["out"][0] = json!(["P", "G"])));
    assert!(broken(
        &|v| v["paths"]["out"][0] = json!(["G", "B", "G", "P"])
    ));
    assert!(broken(
        &|v| v["paths"]["out"][0] = json!(["G", "B", "T", "P"])
    ));
    assert!(broken(
        &|v| v["paths"]["out"][0] = v["paths"]["out"][1].clone()
    ));
    assert!(broken(&|v| v["surprise"] = json!(1)));
}

// ---------------------------------------------------------------- V02-V05

#[test]
fn v02_input_order_does_not_matter() {
    let mut value: Value = serde_json::from_str(PHARMACY_JSON).unwrap();
    // Make both detours the same length so only the path ID can decide.
    for edge in value["edges"].as_array_mut().unwrap() {
        let direct = !["B", "T"].contains(&edge[0].as_str().unwrap())
            && !["B", "T"].contains(&edge[1].as_str().unwrap());
        edge[2] = json!(if direct { 220 } else { 120 });
    }
    let plan_for = |value: &Value| {
        let mut snapshot = Fixture::parse(&value.to_string()).unwrap().snapshot();
        for offer in &mut snapshot.offers {
            offer.state = OfferState::Approved;
            offer.permission = Some(true);
            (offer.start, offer.end, offer.expires) =
                (Some(m("09:50")), Some(m("12:00")), Some(m("12:00")));
        }
        solve(&snapshot, &trip()).unwrap()
    };
    let first = plan_for(&value);
    for key in ["offers", "edges"] {
        value[key].as_array_mut().unwrap().reverse();
    }
    for key in ["out", "back"] {
        value["paths"][key].as_array_mut().unwrap().reverse();
    }
    let second = plan_for(&value);
    assert_eq!(shape(&first), shape(&second));
    assert_eq!(first.reason, second.reason);
    assert_eq!(first.out.unwrap().path.id, "G>B>P");
}

#[test]
fn v03_each_predicate_blocks_the_reset_but_not_the_pavement() {
    type Change = fn(&mut Offer);
    let changes: [(&str, Change); 14] = [
        ("pending", |o| o.state = OfferState::Pending),
        ("held", |o| o.state = OfferState::Held),
        ("withdrawn", |o| o.state = OfferState::Withdrawn),
        ("null permission", |o| o.permission = None),
        ("no permission", |o| o.permission = Some(false)),
        ("unknown purchase", |o| o.purchase = None),
        ("purchase", |o| o.purchase = Some(true)),
        ("disputed", |o| o.disputed = true),
        ("wrong date", |o| o.date = o.date.succ_opt().unwrap()),
        ("no expiry", |o| o.expires = None),
        ("expired", |o| o.expires = Some(m("09:45"))),
        ("starts late", |o| o.start = Some(m("11:31"))),
        ("ends early", |o| o.end = Some(m("11:44"))),
        ("no hours", |o| o.start = None),
    ];
    let path = Path::new(vec!["P".into(), "T".into(), "G".into()]);
    let trip = trip();
    for (name, change) in changes {
        let mut snapshot = approved();
        change(offer(&mut snapshot, "T"));
        let score = score_path(&path, &trip.back, &snapshot, &trip).unwrap();
        assert_eq!(score.largest.length, mm(260), "{name}");
        assert_eq!(
            solve(&snapshot, &trip).unwrap().status,
            Status::OverGap,
            "{name}"
        );
    }
}

#[test]
fn v04_reliance_respects_the_budget() {
    let mut snapshot = approved();
    // Bakery now also covers the return, so Tailor has a real replacement.
    let bakery = offer(&mut snapshot, "B");
    (bakery.end, bakery.expires) = (Some(m("12:00")), Some(m("12:00")));
    let tailor = offer(&mut snapshot, "T");
    tailor.start = Some(m("09:50"));
    let plan = solve(&snapshot, &trip()).unwrap();
    assert_eq!((plan.status, plan.total), (Status::Fits, Some(mm(480))));
    assert!(plan.depends_on.is_empty());
    // Without Bakery both legs need Tailor: 520 m, no longer affordable.
    let tight = solve(
        &snapshot,
        &Trip {
            budget: Some(mm(519)),
            ..trip()
        },
    )
    .unwrap();
    assert_eq!(tight.depends_on, ["B"]);
    let enough = solve(
        &snapshot,
        &Trip {
            budget: Some(mm(520)),
            ..trip()
        },
    )
    .unwrap();
    assert!(enough.depends_on.is_empty());
}

#[test]
fn v05_consecutive_seats_keep_order_and_the_last_edge() {
    let mut snapshot = approved();
    for offer in &mut snapshot.offers {
        (offer.start, offer.end, offer.expires) =
            (Some(m("09:50")), Some(m("12:00")), Some(m("12:00")));
    }
    let link = Edge {
        from: "B".into(),
        to: "T".into(),
        length: mm(50),
        status: EdgeStatus::Checked,
        stairs: false,
    };
    snapshot
        .topology
        .edges
        .insert(("B".into(), "T".into()), link);
    edge(&mut snapshot, "T", "P").length = mm(300);
    let path = Path::new(["G", "B", "T", "P"].map(String::from).to_vec());
    let trip = trip();
    let score = score_path(&path, &trip.out, &snapshot, &trip).unwrap();
    let lengths: Vec<u64> = score.stretches.iter().map(|s| s.length.metres()).collect();
    assert_eq!(lengths, [110, 50, 300]);
    assert_eq!(
        (score.largest.from.as_str(), score.largest.to.as_str()),
        ("T", "P")
    );
}

// ---------------------------------------------------------------- properties

/// Independent brute force: is there any pair within both limits?
fn any_fit(snapshot: &Snapshot, trip: &Trip) -> bool {
    let options = |paths: &[Path], leg: &Window| -> Vec<(u64, u64)> {
        paths
            .iter()
            .filter_map(|path| {
                let (mut total, mut run, mut worst) = (0, 0, 0);
                for pair in path.nodes.windows(2) {
                    let edge = &snapshot.topology.edges[&(pair[0].clone(), pair[1].clone())];
                    if edge.status != EdgeStatus::Checked || (edge.stairs && trip.avoid_stairs) {
                        return None;
                    }
                    total += edge.length.0;
                    run += edge.length.0;
                    worst = worst.max(run);
                    let seat = !trip.skip.contains(&pair[1])
                        && snapshot.offers.iter().any(|o| {
                            o.stop == pair[1]
                                && o.state == OfferState::Approved
                                && o.start.unwrap() <= leg.start
                                && leg.end <= o.end.unwrap()
                                && leg.end <= o.expires.unwrap()
                        });
                    if seat {
                        run = 0;
                    }
                }
                Some((total, worst))
            })
            .collect()
    };
    let backs = options(&snapshot.topology.back, &trip.back);
    options(&snapshot.topology.out, &trip.out)
        .iter()
        .any(|out| {
            backs.iter().any(|back| {
                out.1.max(back.1) <= trip.max_gap.0
                    && trip.budget.is_none_or(|budget| out.0 + back.0 <= budget.0)
            })
        })
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(400))]
    #[test]
    fn solver_agrees_with_enumeration(
        lengths in proptest::collection::vec((1u64..400, 0u8..10, 0u8..6), 10),
        seats in proptest::collection::vec((any::<bool>(), 540u16..720, 1u16..240, 1u16..240), 2),
        gap in 1u64..500, budget in proptest::option::of(1u64..1500), avoid in any::<bool>(),
    ) {
        let mut snapshot = seed();
        for (edge, (length, status, stairs)) in
            snapshot.topology.edges.values_mut().zip(&lengths)
        {
            edge.length = mm(*length);
            edge.status = match status { 0 => EdgeStatus::Blocked, 1 => EdgeStatus::Unverified, _ => EdgeStatus::Checked };
            edge.stairs = *stairs == 0;
        }
        for (offer, (on, start, long, valid)) in snapshot.offers.iter_mut().zip(&seats) {
            offer.state = if *on { OfferState::Approved } else { OfferState::Pending };
            offer.permission = Some(true);
            offer.start = Some(Minute(*start));
            offer.end = Some(Minute(start + long));
            offer.expires = Some(Minute(start + valid + 60));
        }
        let trip = Trip { max_gap: mm(gap), budget: budget.map(mm), avoid_stairs: avoid, ..trip() };
        let plan = solve(&snapshot, &trip).unwrap();
        let fits = plan.status == Status::Fits;
        prop_assert_eq!(fits, any_fit(&snapshot, &trip));

        for leg in [&plan.out, &plan.back].into_iter().flatten() {
            let sum: u64 = leg.stretches.iter().map(|s| s.length.0).sum();
            prop_assert_eq!(sum, leg.total.0);
            prop_assert!(leg.largest.length <= leg.total);
            for pair in leg.path.nodes.windows(2) {
                let edge = &snapshot.topology.edges[&(pair[0].clone(), pair[1].clone())];
                prop_assert_eq!(edge.status, EdgeStatus::Checked);
            }
        }
        if fits {
            let looser = Trip { max_gap: mm(gap + 1), budget: budget.map(|b| mm(b + 1)), ..trip.clone() };
            prop_assert_eq!(solve(&snapshot, &looser).unwrap().status, Status::Fits);
        } else {
            for stop in ["B", "T"] {
                let fewer = Trip { skip: [stop.to_string()].into(), ..trip.clone() };
                prop_assert_ne!(solve(&snapshot, &fewer).unwrap().status, Status::Fits);
            }
        }
    }
}
