<p align="center">
  <a href="https://restrelay.vercel.app"><img src="docs/images/banner.png" alt="RestRelay. Plan the walk home, too. A road that goes out and comes back, drawn as a bench with a walking stick beside it."></a>
</p>

<p align="center">
  <strong>An older person can walk to the shop, then find nowhere to sit on the way home.</strong><br>
  RestRelay checks both walks before they leave, and looks for a time that works.
</p>

<p align="center">
  <a href="https://restrelay.vercel.app"><img src="https://img.shields.io/badge/Open_the_live_site-ffc72c?style=for-the-badge" alt="Open the live site"></a>
  <a href="https://youtu.be/knU6j5l-aXE"><img src="https://img.shields.io/badge/Watch_the_video-0b4b39?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch the video"></a>
  <a href="#run-it-on-your-computer"><img src="https://img.shields.io/badge/Run_it_yourself-0b4b39?style=for-the-badge" alt="Run it yourself"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Rust-2024-0b4b39?labelColor=17211c&logo=rust&logoColor=white" alt="Rust 2024">
  <img src="https://img.shields.io/badge/Axum-0.8-0b4b39?labelColor=17211c" alt="Axum 0.8">
  <img src="https://img.shields.io/badge/React-19-0b4b39?labelColor=17211c&logo=react&logoColor=white" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-7-0b4b39?labelColor=17211c&logo=typescript&logoColor=white" alt="TypeScript 7">
  <img src="https://img.shields.io/badge/SQLite-embedded-0b4b39?labelColor=17211c&logo=sqlite&logoColor=white" alt="SQLite, embedded">
  <img src="https://img.shields.io/badge/Vercel-live-0b4b39?labelColor=17211c&logo=vercel&logoColor=white" alt="Live on Vercel">
  <br>
  <img src="https://img.shields.io/badge/tests-99_passing-0b6b4f?labelColor=17211c" alt="99 tests passing">
  <img src="https://img.shields.io/badge/touch_targets-48_px_or_more-ffc72c?labelColor=17211c" alt="Touch targets 48 pixels or more">
  <img src="https://img.shields.io/badge/trips_stored-none-ffc72c?labelColor=17211c" alt="No trips stored">
  <img src="https://img.shields.io/badge/data-simulated-ffc72c?labelColor=17211c" alt="Simulated data">
</p>

<p align="center">
  <a href="#you-decide-when-should-meera-walk-home">You decide</a> ·
  <a href="#see-it-work">See it work</a> ·
  <a href="#take-the-tour">Tour</a> ·
  <a href="#designed-for-older-people">Design</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#questions-you-might-have">Questions</a> ·
  <a href="#team">Team</a>
</p>

> [!NOTE]
> **This is a simulation.** The streets, distances, shops and permissions are made up. No shop has been recruited and no older person has tested it yet.

## You decide: when should Meera walk home?

Meera can walk about **140 metres** before she needs to sit down. At 10 am she walks to the pharmacy and rests on a chair at the bakery. It goes well.

Now she has to get home. **Pick an answer to see what happens.**

<details>
<summary><strong>At 11:30 am</strong>, by the shortest way</summary>
<br>

![The walk home at 11:30: 220 metres from the pharmacy to the gate, marked in red, with no seat](docs/images/walk-home-gap.png)

**Not yet.** The bakery stopped offering its chair at 11. That leaves 220 metres with nowhere to sit, which is 80 more than she can manage.

</details>

<details>
<summary><strong>At 10:30 am</strong>, while the bakery still has its chair out</summary>
<br>

![The walk home at 10:30: 130 metres to a seat at the bakery, then 110 metres to the gate](docs/images/walk-home-bakery.png)

**Yes.** This walk is 20 metres longer, but she never goes more than 130 metres without a seat. RestRelay suggests this time for her.

</details>

<details>
<summary><strong>At 11:30 am</strong>, after the tailor offers a chair</summary>
<br>

![The walk home at 11:30: 140 metres to a seat at the tailor, then 120 metres to the gate](docs/images/walk-home-tailor.png)

**Yes.** One chair by one door, from 11 to noon, and she can go home when she wanted to.

</details>

A route is usually checked in one direction, at one time. For someone who needs to rest, **the way home is a different walk**. If she can't be sure of it, the safe choice is to stay in.

<sub>Meera is an invented example.</sub>

## See it work

[![Watch the video. Which walk would you choose, 220 metres or 240 metres?](docs/images/video.png)](https://youtu.be/knU6j5l-aXE)

**[Watch the two-minute video](https://youtu.be/knU6j5l-aXE)**, or see the two main parts below.

### Plan a trip

Six short questions, one clear answer, and another time if the first one doesn't work.

![Recording: six questions are answered one by one. The answer is yellow because the walk home has a long stretch with no seat. Pressing "Walk home at 10:30 am" turns it green.](docs/images/demo-plan.gif)

**[Try this on the live site](https://restrelay.vercel.app)** and press **Show me an example** to skip the questions.

### One chair changes the answer

A shop offers a seat, a person checks it, and the same 11:30 walk now works.

![Recording: the tailor offers a chair from 11 to noon. A coordinator compares the times, confirms permission and approves it. The walk home at 11:30 turns from yellow to green.](docs/images/demo-seat.gif)

This part runs [on your own computer](#run-it-on-your-computer). It is [switched off on the live site](#questions-you-might-have).

## Take the tour

Open a page to see it.

<details>
<summary><strong>The home page</strong></summary>
<br>

[![The RestRelay home page, with a drawn street of shops, a bench and a milestone](docs/images/home.png)](https://restrelay.vercel.app)

</details>

<details>
<summary><strong>The questions</strong>: distances you can picture, such as "about 12 buses in a row"</summary>
<br>

[![How far can you walk before you need to sit down? Four milestones from 100 to 240 metres](docs/images/question-distance.png)](https://restrelay.vercel.app/trip)

</details>

<details>
<summary><strong>The answer</strong>: yes or not yet, in one sentence</summary>
<br>

| Not yet, with times that do work | Yes, after one press |
|---|---|
| ![A yellow answer: the walk home has a long stretch with no seat, with buttons for 10:30 and 10:45](docs/images/answer-not-yet.png) | ![A green answer: yes, you can sit down often enough on both walks](docs/images/answer-yes.png) |

</details>

<details>
<summary><strong>Places to sit</strong>: every seat, with its hours drawn on a bar</summary>
<br>

[![A list of seats with their hours drawn on a bar](docs/images/places.png)](https://restrelay.vercel.app/places)

</details>

<details>
<summary><strong>Offer a seat</strong>: for shops with a chair to share</summary>
<br>

A shop can offer a chair, or ask to be taken off the list. Nothing changes for walkers until a coordinator has checked it.

![Do you have a seat to share? Two large choices](docs/images/offer.png)

</details>

<details>
<summary><strong>The coordinator's desk</strong>: every seat is checked by a person</summary>
<br>

The coordinator compares the shop's times with the record, confirms permission separately, and only then approves.

![The coordinator's page for the tailor, with the shop's message, the times and two boxes to tick](docs/images/coordinator-check.png)

</details>

<details>
<summary><strong>Text size</strong>: three sizes, and a black and white mode</summary>
<br>

[![The text size page, with three sizes and two colour choices](docs/images/text-size.png)](https://restrelay.vercel.app/settings)

</details>

**And on a phone:**

<p align="center">
  <img src="docs/images/phone-home.png" width="31%" alt="The home page on a phone">
  <img src="docs/images/phone-answer.png" width="31%" alt="The answer on a phone">
  <img src="docs/images/phone-walk.png" width="31%" alt="The walk home drawn as a street running down the phone">
</p>

## Designed for older people

| We learned | So RestRelay has |
|---|---|
| Small text is a barrier, and people should be able to enlarge it | Text from 20 px, two larger sizes, and a black and white mode |
| Small targets cause errors | Main buttons 66 px tall. A test fails if any control is under 48 px |
| [One question per page](https://design-system.service.gov.uk/patterns/question-pages) is easier to follow | Six single questions, then a [check page](https://design-system.service.gov.uk/patterns/check-answers) called "Is this right?" |
| [Ageing affects sight, movement, hearing and memory](https://www.w3.org/WAI/older-users/) | The same menu everywhere, a word beside each icon, "Read it to me", and a printed page to carry |
| Distances in metres are hard to picture | "About 12 buses in a row" |

Red is used only for a stretch that is too long, and it always comes with words. The yellow and white stones come from the painted milestones on Indian roads.

<details>
<summary><strong>The research behind it</strong></summary>
<br>

| Finding | Source |
|---|---|
| By 2030, 1 in 6 people in the world will be 60 or older. | [World Health Organization](https://www.who.int/news-room/fact-sheets/detail/ageing-and-health) |
| Benches work as a **mobility aid** for people over 60, and add to their enjoyment and social contact. From interviews in Vancouver with 28 people in 2012 and 22 in 2014. | [Ottoni et al., 2016](https://doi.org/10.1016/j.socscimed.2016.08.044) |
| Steps, kerbs and uneven pavements make walking harder for older adults. Handrails and benches seem to support and encourage it. From 22 people aged 60 and over. | [Brookfield et al., 2017](https://doi.org/10.3390/ijerph14020190) |
| The city of Gävle, Sweden, asked older residents to draw their wishes on a map. The result was more benches across the city. | [WHO Age-friendly World](https://extranet.who.int/agefriendlyworld/afp/more-benches-in-the-outdoor-environment/) |
| People aged 65 and over were 43% slower at using websites than people aged 21 to 55, and should be able to enlarge text. | [Nielsen Norman Group, 2013](https://www.nngroup.com/articles/usability-seniors-improvements/) |
| Healthy older adults made the fewest errors with touch buttons about 19 mm wide. | Jin et al., 2007, reported in [this study](https://pmc.ncbi.nlm.nih.gov/articles/PMC3572909) |

These studies show that benches matter and how to design for older people. They don't test RestRelay itself. We haven't measured whether it helps.

</details>

## How it works

```mermaid
flowchart LR
  S[Shop] -->|offers a seat| M[Message]
  M --> C{Coordinator checks<br>times and permission}
  C -->|approves| D[(Seats)]
  C -->|turns down| X[Not shown]
  W[Walker] -->|six answers| P[Two-way check]
  D --> P
  P -->|fits| Y[Yes]
  P -->|too far| N[Not yet, and<br>times that work]
```

**It checks the longest stretch, never an average.** For each walk, the solver looks at every reviewed path. It adds up the distance and starts again from zero only at a seat that is confirmed, free, permitted and open for the **whole** walk.

**Changes reach walkers.** An open trip is checked again every 30 seconds. If a check fails, the old answer is marked as old.

**No lost decisions.** Each decision names the version it was based on. If someone else got there first, the coordinator sees both and decides again.

<details>
<summary><strong>Where AI helps, and where it isn't allowed to</strong></summary>
<br>

A coordinator can paste a written message, and a model suggests what it means. It only suggests. It can't approve a seat or change anything a walker sees.

| Mode | What it does |
|---|---|
| `manual` (default) | No model. The coordinator enters the times. |
| `local` | A small Naive Bayes classifier, trained in Rust on 48 synthetic notes, suggests whether a note is an offer, a withdrawal or needs a person. It can't read times. |
| `gemini` | Gemini suggests times and must quote the message. The server rejects any quote that isn't there. **Tested against a stand-in only, never with a real key.** |

Results for `local` mode on 18 synthetic notes kept out of training:

| Measure | Result |
|---|---|
| Correct meaning | 16 of 18 |
| Declined to answer | 1 of 18 |
| Missed a restriction | 1 of 6 |
| Wrongly saw a restriction | 0 of 12 |

An AI coding assistant wrote and labelled these notes, and no second person has checked them. They show that the pipeline works, not how it would do on real messages.

</details>

<details>
<summary><strong>Architecture and folders</strong></summary>
<br>

```mermaid
flowchart TB
  B[Browser<br>React and TypeScript] -->|JSON, one origin| H[HTTP layer<br>Axum, sessions, CSRF]
  H --> V[Two-way solver<br>pure Rust]
  H --> R[Review rules<br>pure Rust]
  H --> A[Message reader<br>advice only]
  V --> Q[(SQLite)]
  R --> Q
```

| Folder | What is in it |
|---|---|
| [`src/domain/`](src/domain) | The solver, other times that work, and the review rules. No input or output |
| [`src/store.rs`](src/store.rs) | SQLite. A decision and its history are saved together or not at all |
| [`src/draft/`](src/draft) | The message readers. They can't reach the store |
| [`src/http/`](src/http) | Routes, sign-in and security checks |
| [`web/src/pages/`](web/src/pages), [`web/src/desk/`](web/src/desk) | The walker's pages, and the coordinator's side |
| [`api/`](api), [`vercel.json`](vercel.json) | The Vercel deployment |

Where we left the original plan, and why: [docs/decisions.md](docs/decisions.md).

</details>

<details>
<summary><strong>Tests</strong>: 99, all passing</summary>
<br>

| Suite | Tests | Covers | Run it |
|---|---|---|---|
| Rust | 59 | The solver, a 400-case property check, review rules, storage, privacy, message reading | `cargo test --locked --all-targets` |
| Components | 7 | Late, failed and repeated answers, and a site with no coordinator | `npm --prefix web run test` |
| Browser | 33 | Every flow, keyboard use, print, offline, and layouts from 320 to 1440 px at normal and largest text | `npm --prefix web run test:e2e` |

Browser tests need `cargo build`, a web build and `npx playwright install chromium` inside `web/`. They also run automated accessibility checks. Nobody has tested with a screen reader yet.

</details>

## Run it on your computer

You need [Rust](https://rustup.rs) with a C toolchain, and [Node.js](https://nodejs.org).

```sh
git clone https://github.com/Shambhavi500/RestRelay.git
cd RestRelay
npm --prefix web ci
npm --prefix web run build
cargo run --locked -- serve
```

Open <http://127.0.0.1:8080>. Trip planning needs no settings and no key.

<details>
<summary><strong>Try the whole story, with the shop and the coordinator</strong></summary>
<br>

First, copy `.env.example` to `.env`, give `RESTRELAY_REVIEWER_SECRET` a value of at least 12 characters, and start the server again.

1. Press **Show me an example**. The walk home has 220 metres without a seat.
2. Press **Walk home at 10:30 am**. Both walks now fit. **Go back** restores 11:30.
3. In **Offer a seat**, offer one at the `Tailor`, 11 am to 12 noon.
4. Open **Coordinator sign-in** at the bottom of the page. Open the message, tick both records and approve.
5. Check the 11:30 trip again. It now fits, through the tailor.
6. Take the tailor off the list. The warning comes back.

To go back to the starting example, stop the server and run:

```sh
cargo run --locked -- reset-demo --confirm simulation
```

</details>

<details>
<summary><strong>Turn on the message reader</strong></summary>
<br>

In `.env`, set `RESTRELAY_DRAFT_MODE` to `local` for the small built-in model. No key is needed.

For Gemini, set `RESTRELAY_DRAFT_MODE=gemini`, `GEMINI_MODEL` and `GEMINI_API_KEY`.

</details>

## Questions you might have

<details>
<summary><strong>Why can't I offer a seat on the live site?</strong></summary>
<br>

Offering a seat and the coordinator's side are switched off there. Vercel runs several copies of the server, each with its own short-lived disk, so a decision made on one copy would be missing on the others. Planning, places to sit, printing, reading aloud and text size all work.

</details>

<details>
<summary><strong>What do you do with my answers?</strong></summary>
<br>

- We never ask for a name, a health condition or a location.
- Your answers stay in your browser tab. The server doesn't store or log trips.
- A shop's message holds a shop name and times only.
- Reading aloud uses only voices already on your device.
- In `gemini` mode the pasted message goes to Google, so personal details must be removed first.

</details>

<details>
<summary><strong>Does it promise that I'll find a seat?</strong></summary>
<br>

No. RestRelay can't promise that a seat is empty or that a path is safe, and it isn't medical advice.

</details>

<details>
<summary><strong>What is missing before real use?</strong></summary>
<br>

Today it covers three made-up walks on one day, and one coordinator role with a shared secret. Real use needs proper accounts and shared storage.

**Next:** walk a real street with older people, ask shops for permission, and test with the people it is for.

</details>

## Team

RestRelay is made by **Sanskar Tiwari** and **Shambhavi Patil**.

<sub>Built with the help of an AI coding assistant. Type is <a href="https://www.brailleinstitute.org/freefont/">Atkinson Hyperlegible Next</a> by the Braille Institute, with numerals from <a href="https://github.com/marcologous/hanken-grotesk">Hanken Grotesk</a>, both under the SIL Open Font License. The drawings were made for RestRelay.</sub>
