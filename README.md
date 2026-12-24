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
