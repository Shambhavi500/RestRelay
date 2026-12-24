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
