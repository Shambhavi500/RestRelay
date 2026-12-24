import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiFailure, api } from "./api";
import { longDate, range } from "./format";
import { ReviewDesk } from "./ReviewDesk";
import type { Accepted, DraftMode, Offer, Queue, Session } from "./types";

const IDLE_MS = 30 * 60 * 1000;

export const MODE_LABEL: Record<DraftMode, string> = {
  gemini: "Gemini",
  local: "Local trained model, intent only",
  manual: "Manual entry, no model connected",
};

export const STATE_LABEL: Record<Offer["state"], string> = {
  pending: "Pending",
  approved: "Approved",
  held: "On hold",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  disputed: "Disputed",
};

const REASON_LABEL: Record<string, string> = {
  terms_verified: "Terms verified",
  purchase_required: "Purchase required",
  terms_unclear: "Terms unclear",
  permission_declined: "Host declined listing",
  needs_check: "Needs another check",
  terms_changed: "Terms changed",
  host_unreachable: "Host can’t be reached",
  access_concern: "Access concern reported",
  terms_disputed: "Terms disputed",
  host_requested: "Host asked to stop",
  seat_unavailable: "Seat no longer available",
  new_review: "Start a new review",
};
export const reasonLabel = (code: string) => REASON_LABEL[code] ?? code;

/** Everything private lives in this component and is dropped on sign-out. */
export function ReviewOffer() {
  const [session, setSession] = useState<Session | null>(null);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<Accepted | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [active, setActive] = useState(Date.now());
  const message = useRef<HTMLDivElement>(null);

  const clear = useCallback((why: string | null) => {
    setSession(null);
    setQueue(null);
    setSelected(null);
    setAccepted(null);
    setNotice(why);
  }, []);

  /** Returns a message to show, after dealing with an ended session. */
  const explain = useCallback(
    (error: unknown): string => {
      if (error instanceof ApiFailure && (error.status === 401 || error.status === 403)) {
        clear("Your session has ended. Sign in again. Nothing was sent on your behalf.");
      }
      return error instanceof Error ? error.message : "Something went wrong. Try again.";
    },
    [clear],
  );

  const refresh = useCallback(async () => {
    const next = await api.queue();
    setQueue(next);
    setActive(Date.now());
    return next;
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const existing = await api.session();
        await refresh();
        setSession(existing);
      } catch (error) {
        if (!(error instanceof ApiFailure && error.status === 401)) setNotice(explain(error));
      } finally {
        setStarting(false);
      }
    })();
  }, [explain, refresh]);

  // Private state must not outlive the session or a page restored from history.
  useEffect(() => {
    if (!session) return;
    const left = active + IDLE_MS - Date.now();
    const timer = window.setTimeout(() => clear("You were signed out after 30 idle minutes."), left);
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", restored);
    };
  }, [active, clear, session]);

  useEffect(() => {
    if (accepted) message.current?.focus();
  }, [accepted]);

  if (starting) {
    return (
      <div className="wrap narrow">
        <h1>Coordinator</h1>
        <p role="status">Checking your session…</p>
      </div>
    );
  }
  if (!session || !queue) {
    return (
      <SignIn
        notice={notice}
        onSignedIn={async (next) => {
          await refresh();
          setNotice(null);
          setSession(next);
        }}
      />
    );
  }

  const offer = queue.offers.find((o) => o.stop_id === selected) ?? null;
  const label = (id: string) => queue.offers.find((o) => o.stop_id === id)?.label ?? id;

  const signOut = async () => {
    try {
      await api.signOut(session.csrf_token);
      clear("You’re signed out.");
    } catch (error) {
      setNotice(explain(error));
    }
  };

  return (
    <div className="wrap coordinator">
      <div className="desk-head">
        <h1>Review seat offers</h1>
        <button type="button" className="button tertiary" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
      <dl className="facts-line">
        <div>
          <dt>Record</dt>
          <dd>Revision {queue.revision}</dd>
        </div>
        <div>
          <dt>Day</dt>
          <dd>{longDate(queue.date)}</dd>
        </div>
        <div>
          <dt>Reading messages</dt>
          <dd>
            {MODE_LABEL[session.draft_mode]}
            {session.model_id && ` (${session.model_id})`}
          </dd>
        </div>
      </dl>

      {notice && (
        <div className="notice error" role="alert">
          <p>{notice}</p>
        </div>
      )}
      {accepted && (
        <div className="notice success" ref={message} tabIndex={-1} role="status">
          <p>
            <strong>
              {label(accepted.stop_id)} is now {STATE_LABEL[accepted.state].toLowerCase()}.
            </strong>{" "}
            Recorded as revision {accepted.revision}.
          </p>
          <p>
            <a href="/">See the walker’s result</a>
          </p>
        </div>
      )}

      <h2 id="queue-title">Offers</h2>
      <table className="queue" aria-labelledby="queue-title">
        <thead>
          <tr>
            <th scope="col">Stop</th>
            <th scope="col">State</th>
            <th scope="col">Hours</th>
            <th scope="col">Valid until</th>
            <th scope="col">
              <span className="visually-hidden">Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {queue.offers.map((o) => (
            <tr key={o.stop_id} className={o.stop_id === selected ? "selected" : undefined}>
              <th scope="row">{o.label}</th>
              <td data-label="State">
                <span className={`state ${o.state}`}>{STATE_LABEL[o.state]}</span>
              </td>
              <td data-label="Hours">
                {o.start && o.end ? range([o.start, o.end]) : "Not stated"}
                {o.state === "pending" && o.start && " (unverified)"}
              </td>
              <td data-label="Valid until">{o.expires ?? "Not stated"}</td>
              <td>
                <button
                  type="button"
                  className="button tertiary"
                  aria-pressed={o.stop_id === selected}
                  onClick={() => {
                    setAccepted(null);
                    setSelected(o.stop_id === selected ? null : o.stop_id);
                  }}
                >
                  {o.stop_id === selected ? "Close" : "Review"}
                  <span className="visually-hidden"> {o.label}</span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {offer && (
        <ReviewDesk
          key={`${offer.stop_id}-${queue.epoch}`}
          offer={offer}
          queue={queue}
          session={session}
          explain={explain}
          refresh={refresh}
          onActive={() => setActive(Date.now())}
          onAccepted={(result) => {
            setSelected(null);
            setNotice(null);
            setAccepted(result);
          }}
        />
      )}

      <section aria-labelledby="log-title">
        <h2 id="log-title">Decisions in this run</h2>
        {queue.events.length === 0 ? (
          <p>No decisions yet. The example starts at revision 1.</p>
        ) : (
          <ol className="log">
            {queue.events.map((event) => (
              <li key={event.revision}>
                <strong>Revision {event.revision}</strong>
                <span>
                  {label(event.stop_id)}: {STATE_LABEL[event.previous_state].toLowerCase()} to{" "}
                  {STATE_LABEL[event.next_state].toLowerCase()}. {reasonLabel(event.reason_code)}.
                </span>
                <time dateTime={event.recorded_utc}>
                  {new Date(event.recorded_utc).toLocaleTimeString("en-GB")}
                </time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function SignIn(props: {
  notice: string | null;
  onSignedIn: (session: Session) => Promise<void>;
}) {
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await props.onSignedIn(await api.signIn(secret));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Sign-in didn’t work.");
      setSecret("");
      setBusy(false);
    }
  };

  return (
    <div className="wrap narrow">
      <h1>Coordinator sign-in</h1>
      <p>Review messages from hosts and decide which seats walkers can count on.</p>
      {(error || props.notice) && (
        <div className={error ? "notice error" : "notice"} role="alert">
          <p>{error ?? props.notice}</p>
        </div>
      )}
      <form onSubmit={(event) => void submit(event)}>
        <div className="field">
          <label htmlFor="secret">Reviewer secret</label>
          <p className="hint" id="secret-hint">
            Set on the server by whoever runs this demo.
          </p>
          <input
            id="secret"
            type="password"
            autoComplete="current-password"
            required
            value={secret}
            aria-describedby="secret-hint"
            onChange={(e) => setSecret(e.target.value)}
          />
        </div>
        <button type="submit" className="button primary" aria-disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p>
        <a href="/">Back to planning a trip</a>
      </p>
    </div>
  );
}
