<p align="center">
  <img src="web/public/assets/icon.svg" width="88" alt="">
</p>

<h1 align="center">RestRelay</h1>

<p align="center">
  <strong>Plan the walk home, too.</strong><br>
  RestRelay tells older people whether they can sit down often enough on the way there <em>and</em> on the way back.
</p>

<p align="center">
  <a href="https://restrelay.vercel.app"><strong>Open the live site</strong></a> ·
  <a href="#the-problem">Problem</a> ·
  <a href="#what-the-research-says">Research</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#run-it-on-your-computer">Run it</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Rust-2024-0b4b39" alt="Rust 2024">
  <img src="https://img.shields.io/badge/React-19-0b4b39" alt="React 19">
  <img src="https://img.shields.io/badge/SQLite-embedded-0b4b39" alt="SQLite">
  <img src="https://img.shields.io/badge/tests-99%20passing-0b4b39" alt="99 tests passing">
  <img src="https://img.shields.io/badge/theme-AI%20for%20Social%20Good-ffc72c" alt="AI for Social Good">
</p>

![The RestRelay home page, with a drawn street of shops, a bench and a milestone](docs/images/home.png)

> **This is a simulation.** The streets, distances, shops and permissions are made up. No shop has been recruited and no older person has tested it yet.

## The problem

Meera can walk about 140 metres before she needs to sit down. At 10 in the morning she walks to the pharmacy and rests on a chair at the bakery. It goes well.

At 11:30 she starts for home. The bakery stopped offering its chair at 11. Now there are **220 metres with nowhere to sit**.

![The walk home at 11:30: 220 metres from the pharmacy to the gate, marked in red, with no seat](docs/images/walk-home-gap.png)

A route is usually checked in one direction, at one time. For someone who needs to rest, the way home is a different walk. If she can't be sure of it, the safe choice is to stay in.

*Meera is an invented example.*

