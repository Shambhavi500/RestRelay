# Decisions

What we built differs from `implementation.md` and `design.md` in these ways, and why.

| Decision | Why |
|---|---|
| The interface doesn't follow `design.md` | The people it is for are older. They need separate pages, larger text and larger buttons |
| Added the market, the health centre, shop messages and other times that work | One walk was too little to show the idea |
| The Gemini adapter uses the Interactions API | Gemini's structured output now lives there |
| A reset ends every session at once | Sessions belong to one copy of the data |
| Reopening a seat asks for new records | Permission given before a withdrawal can't be used again |
| The plan response adds `labels`, `notes` and `direct_m` | The pages need place names and plain explanations |
| Evaluation notes are in `fixtures/` | They are synthetic, so they can be public |
| The live site plans trips but has no coordinator | Vercel runs several copies of the server at once, each with its own short-lived disk. We measured four. A decision made on one copy would be missing on the others, so messages are refused openly until there is shared storage |

To repeat the evaluation in the README:

```sh
cargo run --locked -- evaluate --input fixtures/heldout-synthetic.jsonl --output var/evaluation.json
```
