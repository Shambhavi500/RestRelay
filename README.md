# RestRelay

**Plan the walk home, too.** RestRelay checks both legs of an errand for confirmed places to sit, because a seat you use on the way out may not be offered when you come back.

It is made for older people first: one question per page, large buttons, plain words and a text size you can change.

Everything in this repository is a **simulation**. The streets, distances, shops, hosts and permissions are fictional. No fieldwork has been done, no host has been recruited, and no older person has tested it yet.

## What is in it

| Page | What you do there |
|---|---|
| `/` Home | Start a trip, open an example or go back to your last trip |
| `/trip/…` Plan a trip | Answer six questions, check them, and get a yes or a not yet. If it is not yet, take another time that works |
| `/trip/answer` | See both walks drawn as streets, leave out a seat, print the trip or have it read aloud |
| `/places` Places to sit | See every checked seat and its hours for the pharmacy, market and health centre |
| `/offer` Offer a seat | A shop offers a free seat, or asks to be taken off the list |
| `/help` and `/settings` | A short guide, three text sizes and a black and white mode |
| `/coordinator` | Sign in to read shop messages, check seats, approve or remove them, and see the history |

## Run it

You need Rust (stable, edition 2024) with a C toolchain, and Node.js.

```powershell
npm --prefix web ci
```
```powershell
npm --prefix web run build
```
```powershell
cargo run --locked -- serve
```

Open <http://127.0.0.1:8080>. Copy `.env.example` to `.env` to configure it. Planning works with no `.env` and no key. Coordinator sign-in stays off until `RESTRELAY_REVIEWER_SECRET` holds at least 12 characters.

To restore the example, stop the server first, then run:

```powershell
cargo run --locked -- reset-demo --confirm simulation
```

For client development, set `RESTRELAY_ORIGIN=http://127.0.0.1:5173`, start the server, and run `npm --prefix web run dev`.

## Walk through the demo

1. On Home, press **Show me an example**. The walk home has 220 metres without a seat, and the person asked for 140 at most (460 metres in total).
2. Press **Walk home at 10:30 am**. Both walks now have a seat often enough (480 metres). **Go back** restores the first times.
3. Open **Offer a seat**. Offer one at the `Tailor`, 11 am to 12 noon, free, and send it. Nothing changes for walkers.
4. Choose **Coordinator sign-in** at the bottom of the page. Open the tailor's message, check the times, tick both records and approve.
5. Go back to the trip with 11:30 am as the time to walk home. It now fits through the bakery and the tailor (500 metres, longest part exactly 140).
6. In **Seats**, open the tailor and take it off the list. The first warning comes back.

To see the AI step, open a seat that is waiting for a check and choose **Read a written message with AI**. It only suggests. It can't approve anything.

## Designed for older people

| What we read | What we did |
|---|---|
| Small text and small targets are the main recurring trouble for older web users ([Nielsen Norman Group](https://www.nngroup.com/articles/usability-testing-older-adults/)) | Text starts at 20 px and goes up to 27 px. Tests fail if any control is under 48 px |
| Larger, well-spaced touch targets suit older adults better ([Jin et al., 2007](https://www.springerprofessional.de/en/touch-screen-user-interfaces-for-older-adults-button-size-and-sp/2824982)) | Main buttons are 66 px tall with clear gaps |
| Asking one thing per page helps people focus ([GOV.UK](https://design-system.service.gov.uk/patterns/question-pages)) and a check page catches mistakes ([GOV.UK](https://design-system.service.gov.uk/patterns/check-answers)) | Six single questions, then **Is this right?** |
| Ageing affects sight, movement, hearing and memory ([W3C](https://www.w3.org/WAI/older-users/)) | Same menu on every page, words beside icons, no time limits for walkers, reading aloud, strong contrast |
| Places to rest support older people's walking ([study on benches](https://pmc.ncbi.nlm.nih.gov/articles/PMC5334744)) | Seats are the centre of the app |

The look comes from the painted milestones on Indian roads: a white stone with a yellow cap carries every distance.

## How messages are read

| `RESTRELAY_DRAFT_MODE` | What happens |
|---|---|
| `manual` (default) | No model. The coordinator reads the message and enters the terms. |
| `local` | A small Naive Bayes classifier trained in Rust on 48 synthetic notes suggests intent only. It can't read dates or hours. |
| `gemini` | Gemini proposes terms with exact quotes, which the server checks. Needs `GEMINI_MODEL` and `GEMINI_API_KEY`. Requests set `store: false`. |

No mode can change a public record. The screen always names the mode that ran. **The Gemini adapter has only been tested against a stub, never with a real key.**

### Measured result, local mode

18 synthetic notes that are not in the training set (`fixtures/heldout-synthetic.jsonl`), run once on 24 December 2026:

| Measure | Result |
|---|---|
| Intent matches | 16 of 18 |
| Abstained | 1 of 18 |
| Missed restrictions | 1 of 6 (a note that shortened its own hours was read as a plain offer) |
| False restrictions | 0 of 12 |
| Time extraction | Unsupported in this mode |
| Review time | Not measured |

Claude, the coding assistant, wrote and labelled both the training and the held-out notes, and no second person labelled them. Read this as a check that the pipeline works, not as evidence of performance on real messages. To repeat it:

```powershell
cargo run --locked -- evaluate --input fixtures/heldout-synthetic.jsonl --output var/evaluation.json
```

## Architecture

- `src/domain/`: pure Rust. Fixture import, validation, seat eligibility, the two-way solver, other times that work and the review state matrix.
- `src/store.rs`: SQLite. One snapshot per plan; revision, decision and audit row commit together.
- `src/draft/`: advisory model adapters. They have no access to the store.
- `src/http/`: Axum routes, sessions, CSRF and Origin checks, and the static build, all on one origin.
- `web/`: React and TypeScript. It never decides whether a route fits. `src/pages/` holds one file per page, `src/desk/` the coordinator's side.

## Tests

```powershell
cargo test --locked --all-targets
```
```powershell
npm --prefix web run test
```
```powershell
npm --prefix web run test:e2e
```

Browser tests need `cargo build`, a web build, and `npx playwright install chromium` inside `web/`. Each worker uses its own temporary store, never yours. Tested on Windows 11 with Rust 1.100.1, Node 24.15.0, npm 11.12.1 and Playwright 1.66.1 (Chromium).

## Privacy and limits

- Submitted trips aren't stored on the server or logged. Your answers stay in the browser tab until you close it, and the text size stays on the device. Logs hold the route template, status, duration and a random ID.
- A message from **Offer a seat** is stored on the server until the coordinator deals with it. It holds a shop name and times only. Text pasted into the AI reader is never stored. In `gemini` mode the text goes to Google, so remove personal details first.
- Reading aloud uses only voices already on the device.
- Three made-up walks, one day, one local coordinator role. A public deployment needs HTTPS and real authentication.
- A result covers a reviewed list of paths. It can't promise an empty seat, access or safety.

## Departures from the plan

- Gemini's structured output now uses the Interactions API, so the adapter does too.
- A reset ends sessions at once, because sessions are tied to the epoch.
- After an offer is reopened, the server requires newly numbered simulated records, so permission given before a withdrawal can't be reused.
- The plan response adds `labels`, `notes` and `direct_m` to the documented fields.
- The interface no longer follows `design.md`. The team asked for a new design for older people, with separate pages.
- The market, the health centre, the shop messages and the list of other times are additions to the plan.
- The three `src/domain` request, review and solver concerns are separate files, and evaluation notes are tracked in `fixtures/` because they are synthetic.

## Team

- Shambhavi Patil
- Sanskar Tiwari

## Credits

Built with Claude Code during the event. Atkinson Hyperlegible Next, by the Braille Institute, and the numerals of Hanken Grotesk are bundled under the SIL Open Font License. All drawings were made for RestRelay. The demo video link will be added here.
