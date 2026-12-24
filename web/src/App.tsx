import { useEffect } from "react";
import { PlanTrip } from "./PlanTrip";
import { ReviewOffer } from "./ReviewOffer";

export function App({ path }: { path: string }) {
  const coordinator = path === "/coordinator";
  useEffect(() => {
    document.title = coordinator ? "Coordinator | RestRelay" : "RestRelay: plan the walk home, too";
  }, [coordinator]);
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header>
        <div className="top-nav">
          <div className="wrap">
          <a className="wordmark" href="/" aria-current={coordinator ? undefined : "page"}>
            RestRelay
          </a>
          <nav aria-label="Main">
            <a href="/" aria-current={coordinator ? undefined : "page"}>
              Plan a trip
            </a>
            <a href="/coordinator" aria-current={coordinator ? "page" : undefined}>
              Coordinator
            </a>
          </nav>
          </div>
        </div>
        <p className="simulation">
          <span className="wrap">Simulated pharmacy trip · 24 December 2026 · India time</span>
        </p>
      </header>
      <main id="main" tabIndex={-1}>
        {coordinator ? <ReviewOffer /> : <PlanTrip />}
      </main>
      <footer className="footer">
        <div className="wrap">
          <p className="footer-title">What RestRelay can and can’t tell you</p>
          <p>
            It compares a short list of checked paths with seats a person has confirmed. The street,
            shops and seats in this example are fictional. It can’t promise that a seat is empty or
            that a path will suit you on the day.
          </p>
          <p>Your trip isn’t saved. RestRelay doesn’t ask for your location or your health.</p>
        </div>
      </footer>
    </>
  );
}

export function StatusIcon({ kind }: { kind: "ok" | "warning" | "error" | "unknown" }) {
  const mark = {
    ok: "M9 16.5l5 5 9-11",
    warning: "M16 8v10M16 21.5v3",
    error: "M16 8v10M16 21.5v3",
    unknown: "M8 16h16",
  }[kind];
  return (
    <svg className={`status-icon ${kind}`} viewBox="0 0 32 32" aria-hidden="true">
      <path className="plate" d="M1 1h30v30H1z" />
      <path className="mark" d={mark} />
    </svg>
  );
}
