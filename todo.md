# RestRelay build checklist

**Start with A1.** Read [requirement.txt](requirement.txt), [implementation.md](implementation.md) and [design.md](design.md). The simulated workflow is built and tested. Unchecked work is unverified.

Work in order within each dependency chain. Check a box only after its observable outcome passes. Record the command or evidence in the log below. If a step needs credentials, fieldwork or a human decision, keep it open and proceed with independent work. Never commit a key, real host record or private note.

## Work plan

This is a 20-hour target for one developer starting on 24 December 2026. Time boxes include integration and are estimates. Start provider access and requests for human participation early. If the build slips, protect the core walkthrough and recording time.

| Stage | Depends on | Target | Read in implementation.md | Evidence |
|---|---|---:|---|---|
| A. Setup and feasibility | None | 1 h | 1–3, 10 | Fixture parses, failing test, provider status |
| B. Two-way solver | A | 3 h | 4–6, 15 | S01–S20 and V01–V05 |
| C. Storage and API | A, B | 2.5 h | 6–9 | A01–A06 and stable reset |
| D. Walker interface | B, public API | 2.5 h | 12, 14 | Complete form, result and print |
| E. Review and inference | A, C | 3 h | 8–10, 13 | M01–M03 and reversible review |
| F. Integration and accessibility | C, D, E | 2 h | 9, 14–15 | U01–U06 and two full replays |
| G. Evidence | Start after A | 2 h | 11, 16 | Honest model and field evidence |
| H. Recording and release | F, available G evidence | 3 h | 17–18 | README, video and verified entry |
| Reserve | Any blocker | 1 h | 17 | Recovery and upload buffer |

**Suggested milestones in India time.** On 24 December finish A and B and start C. On 25 December finish C and D and implement the manual review loop. On 26 December finish E, F and available G work. Aim to freeze features by 4 pm and record while the demo is stable. On 27 December verify the release and target submission by 8 pm IST. The published cutoff is 10:30 pm IST.

## A. Create a reproducible starting point

- [x] **A1** Inspect the working tree, preserve existing changes and record installed Rust, Cargo, Node and npm versions. Create the Rust package and React TypeScript client only where missing.
- [x] **A2** Add lockfiles and scripts. Ignore private inputs, local databases and sidecars, credentials, build directories and browser recordings. Track an example config with blank secrets.
- [x] **A3** Copy the exact section 3 fixture into fixtures/pharmacy.json. Validate four nodes, ten directed edges, six ordered paths, two offers and the frozen local clock.
- [x] **A4** Write S01 before the solver. Capture the intended failure. The test should fail because the return calculation is missing, without a broken import or missing file.
- [ ] **A5** Test authorised synthetic extraction with clear and conditional messages as early as possible. Record actual provider access and model ID or start the fallback plan.
- [ ] **A6** Prepare independent held-out examples and blank field forms before prompt tuning. The human team can invite willing participants separately.

## B. Implement the pure Rust solver

- [x] **B1** Build typed graph import and validated request conversions. Reject malformed windows, out-of-range lengths, bad endpoints, duplicate IDs and unknown edges. Run V01.
- [x] **B2** Enforce directed edge checks, stairs and destination coverage. Show the correct missing-information state. Run S13–S15.
- [x] **B3** Implement offer eligibility against the whole leg. Exercise exact closing, date mismatch, partial coverage, permission, purchase, dispute, skip and expiry. Run S03, S04, S09, S20 and V03.
- [x] **B4** Score every edge before resetting a gap. Check stretch endpoints, final edge and uncounted intermediate stops. Run S19 and V05.
- [x] **B5** Rank all path pairs, including all four budget and gap outcomes. Test S01, S02, S05–S08 and S16–S18. Verify ordering under shuffled input with V02.
- [x] **B6** Implement single-seat removal on private copies. Verify S11, S12 and V04. Removing an excluded seat must never make a new fit possible.
- [x] **B7** Generate reasons from actual exclusions. Check 140 m versus 139 m, both failed legs, a skipped place and no checked path. Compare full baseline and approved projections with section 6.

## C. Persist and expose decisions

- [x] **C1** Add schema migration, seed importer and temporary-store tests. Ensure a second startup preserves stored reviews. Use one coherent snapshot per plan.
- [x] **C2** Implement simulation-only reset with a fresh epoch and real-time session invalidation. Test restart and S10, then A04. Confirm no public reset endpoint.
- [x] **C3** Serve the public scenario, health and plan routes with typed responses, private data filtering and no-store headers. Check 400, 404, 413, 415 and 422 behavior.
- [x] **C4** Implement session creation, expiration, logout, Origin and CSRF validation. Verify A01 and empty-secret behavior.
- [x] **C5** Add coordinator-only queue and review APIs. Enforce the state matrix, human verification and distinct simulated evidence references. Run A05 and A06.
- [x] **C6** Implement the guarded transaction and event log. Race two edits and force rollback. Pass A02 and A03. Inspect one audit row per accepted decision.

## D. Build the public planner

- [x] **D1** Translate the supplied palette, typography, spacing and control states into CSS variables. Bundle IBM Plex Sans and its license locally.
- [x] **D2** Build the form with two fieldsets, date, endpoints, preference, optional budget, stairs and skip controls. Verify null budget, visible units, error links and accessible names.
- [x] **D3** Load the labelled scenario and initial response once. Display the two legs and all five domain statuses. Read the complete answer without a diagram.
- [x] **D4** Add the earlier-return action and restore control. Check that only the return times change. Preserve exclusions, total budget and gap preference.
- [x] **D5** Add stop details, coverage, expiry, dependency explanation, skip and undo. Print the complete current or stale result with no private information.
- [x] **D6** Verify a 320 px phone, a tablet, a desktop and 200% zoom. Make the warning, primary action and recheck control easy to find.

## E. Connect the coordinator and AI workflow

- [x] **E1** Build sign-in, queue, manual form and active offer controls. Demonstrate approval and withdrawal before adding a model dependency.
- [x] **E2** Add separate editable values, explicit free-access confirmation, expiry and separate listing permission. Reject incomplete approval on the server even when the UI is bypassed.
- [x] **E3** Implement protected draft extraction in Rust with a strict schema, timeout, source matching and Unicode handling. Pass M01–M03 with no network dependency in CI.
- [x] **E4** Keep sample loading, extraction, review and publication as distinct actions. Show mode and missing evidence. Switching a note must clear prior consent and stale quotes.
- [x] **E5** Verify that the conditional tea offer leaves revision 1 unchanged. Review the clear offer, confirm separate simulated permission, approve T and verify revision 2.
- [x] **E6** Confirm the 260 m return, 140 m maximum and 500 m total. Withdraw T without waiting for inference. Verify revision 3 and the original warning.
- [x] **E7** Handle stale edits with comparison and fresh confirmation. Test duplicate clicks, logout, timeout, delayed inference and failed network responses.

## F. Prove the full workflow

- [x] **F1** Add request cancellation, latest-response guards and submitted-versus-editing state. Run U01 with delayed responses.
- [x] **F2** Recheck after commits, every 30 seconds while visible, on focus, on reconnect and on request. Run U02 with two independent contexts and tab events disabled. Run U06 for a skipped seat that is later withdrawn.
- [x] **F3** Simulate offline mode and retry. Verify stale messaging in the page and print. Run U03.
- [ ] **F4** Complete keyboard, screen-reader, reduced-motion, contrast and monochrome-print checks. Run automated accessibility checks and manually verify U04.
- [x] **F5** Inspect public API responses, logs, browser storage, built assets and Git changes for private material. Complete U05.
- [x] **F6** Run formatting, Clippy, all Rust tests, web typecheck, web tests, production build and browser tests. Record real outputs and versions.
- [x] **F7** From a clean local simulation, replay the complete judge sequence twice. Verify unchanged outcomes, fresh epochs and no retained reviewer session.

## G. Collect evidence without inventing results

- [ ] **G1** Label 18 unseen messages, six per class, with no prompt or training overlap. Document the labelling method and hold the labels out of the provider request.
- [x] **G2** Run the Rust evaluation CLI in a real model mode. Report intent matches, abstentions, time pairs, missed restrictions, corrected values and actual denominators. Check that drafts caused zero public approvals.
- [ ] **G3** Measure manual and assisted review on comparable notes if participants are available. Report counts, medians and limitations or record that timing was not measured.
- [ ] **G4** Human team only. Independently check both corridor directions, destination rest, host terms, expiry, listing consent and withdrawal process. Keep the simulation separate if any evidence is missing.
- [ ] **G5** Invite up to three willing people to explain the warning and try another time. Record actual observations, fix the largest usability defect and retest where possible.

## H. Package and submit

- [ ] **H1** Write the README with setup, reset, privacy, limitations, architecture, model mode, team roles, test evidence, credits and new versus reused work.
- [x] **H2** Reproduce from a clean clone using lockfiles. Confirm that planning works with no key and that missing inference is labelled honestly.
- [ ] **H3** Capture the walkthrough from section 17. Target 165 seconds, stay within three minutes, add captions and verify phone readability.
- [ ] **H4** Human or explicitly authorised release step. Publish the public video, confirm judge access to code and test links signed out. Check the current [event requirements](https://forgehacks-december-2026.devpost.com/).
- [ ] **H5** Confirm one AI for Social Good entry with all teammates, user problem, approach, actual model use, demonstrated impact and limitations. Verify the saved entry before the cutoff.

## Session handoff

Append evidence as tasks are completed. Keep private values out of this file. When a check fails, record the exact failure and the smallest next action. Do not mark a manual or externally blocked item complete.

| Task ID | Changed path or observation | Command or check | Result | Next action |
|---|---|---|---|---|
| A1–A4 | Rust 1.100.1, Node 24.15.0, npm 11.12.1. Committed to GitHub on main | S01 run before the solver | Failed as intended: "the return calculation is missing" | None |
| A5 | No provider key available. Fallback local classifier in use | None against the provider | Open | Set GEMINI_MODEL and GEMINI_API_KEY, then try two synthetic notes |
| A6, G1 | 18 synthetic notes in fixtures/heldout-synthetic.jsonl, written and labelled by an AI coding assistant | None | Open: no independent labeller; field forms are only the blanks in implementation.md | A second person labels or replaces the notes |
| B1–B7 | src/domain, tests/solver.rs | cargo test --test solver | 27 passed: S01–S20, V01–V05 and a 400-case property check | None |
| C1–C6 | src/store.rs, src/http, tests/http.rs | cargo test --test http | 15 passed: A01–A06, reset, restart, privacy | None |
| D1–D6 | web/src | npm run test:e2e | Passed at 320, 640, 768 and 1440 px | None |
| E1–E7 | src/draft, web/src/ReviewDesk.tsx, tests/draft.rs | cargo test --test draft; npm run test:e2e | 7 draft tests passed (M01–M03, stubbed provider); replay and E7 cases passed | Real provider still untried, see A5 |
| F1–F3, F5–F7 | web/src/planner.test.tsx, web/e2e | fmt, clippy -D warnings, cargo test, typecheck, vitest, build, Playwright | 50 Rust, 5 component and 18 browser tests passed. Replay ran twice from reset. Log scan found no private text | None |
| F4 | axe, keyboard paths, target size and one-page print checked automatically | npm run test:e2e | Open: no screen reader or physical printer was used | A person tests with NVDA and a monochrome printer |
| G2 | Local mode, restrelay-intent-nb-1 | restrelay evaluate | 16 of 18 intents, 1 abstention, 1 of 6 restrictions missed, times unsupported | Repeat in gemini mode with independent labels |
| H1 | README.md | Read through | Team names added. Open: roles and video link missing | Team to add |
| H2 | Fresh clone from GitHub | npm ci, build, typecheck, vitest; cargo test --locked --all-targets | 50 Rust and 5 component tests passed with no .env or key. Browser suite not repeated in the clone | None |
| D1–D6, E1, F1–F6 redone | Front end rebuilt as separate pages for older people. web/src/pages, web/src/desk, web/src/styles. The new look replaces design.md at the team's request | clippy -D warnings, cargo test, typecheck, vitest, build, Playwright | 58 Rust, 5 component and 33 browser tests passed, at 320 to 1440 px with normal and largest text | An older person tries it, see G5 |
| New | Market and health centre walks, other times that work, shop messages. src/domain/suggest.rs, src/http/messages.rs, migrations/002_messages.sql | cargo test --test features | 8 passed | None |
| H1, H4 partly | README rewritten with pictures and checked sources. Planner live at restrelay.vercel.app | 59 Rust, 7 component and 33 browser tests; live walkthrough of three destinations | Passed. Live copies of the server share no storage, so shop messages and the coordinator are off there | Add shared storage, team roles and the video |
