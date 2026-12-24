# RestRelay

**Plan the walk home, too.** RestRelay checks both legs of an errand for confirmed places to sit, because a seat you use on the way out may not be offered when you come back.

Everything in this repository is a **simulation**. The street, distances, shops, hosts and permissions are fictional. No fieldwork has been done and no host has been recruited.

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

1. At `/`, the 11:30 return is 80 m over the 140 m preference (460 m in total).
2. **Try 10:30–10:45** fits through Bakery (480 m). **Restore** brings the warning back.
3. At `/coordinator`, sign in and review Tailor. **Conditional example**, then **Extract terms**: a suggestion appears and nothing is published.
4. **Clear example**: enter 24 December 2026, 11:00 to 12:00, free, valid until 12:00. Confirm both records and approve. Revision 2.
5. The walker's result now fits through Bakery and Tailor (500 m, longest stretch exactly 140 m).
6. Withdraw Tailor. Revision 3, and the original warning returns.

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

- `src/domain/`: pure Rust. Fixture import, validation, seat eligibility, the two-way solver and the review state matrix.
- `src/store.rs`: SQLite. One snapshot per plan; revision, decision and audit row commit together.
- `src/draft/`: advisory model adapters. They have no access to the store.
- `src/http/`: Axum routes, sessions, CSRF and Origin checks, and the static build, all on one origin.
- `web/`: React and TypeScript. It never decides whether a route fits.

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

- Submitted trips aren't stored or logged. Logs hold the route template, status, duration and a random ID.
- Host messages stay in the coordinator's tab. In `gemini` mode the text goes to Google, so remove personal details first.
- One corridor, one day, one local coordinator role. A public deployment needs HTTPS and real authentication.
- A result covers a reviewed list of paths. It can't promise an empty seat, access or safety.

## Departures from the plan

- Gemini's structured output now uses the Interactions API, so the adapter does too.
- A reset ends sessions at once, because sessions are tied to the epoch.
- After an offer is reopened, the server requires newly numbered simulated records, so permission given before a withdrawal can't be reused.
- The plan response adds `labels`, `notes` and `direct_m` to the documented fields.
- The three `src/domain` request, review and solver concerns are separate files, and evaluation notes are tracked in `fixtures/` because they are synthetic.

## Team

- Shambhavi Patil
- Sanskar Tiwari

## Credits

Built with Claude Code during the event. [IBM Plex Sans](https://github.com/IBM/plex) is bundled under the SIL Open Font License. The visual system follows `design.md`; RestRelay isn't affiliated with IBM. The demo video link will be added here.
