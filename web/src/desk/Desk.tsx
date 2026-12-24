import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiFailure, api } from "../api";
import { BenchPicture, Icon, PlacePicture } from "../art";
import { announceChange, useDestinations } from "../destinations";
import { span } from "../format";
import { Link, useRoute } from "../router";
import type { Accepted, Message, Queue, Session } from "../types";
import { Button, ButtonLink, Heading, Page, Problem } from "../ui";
import { NotFound } from "../pages/NotFound";
import { SeatReview } from "./SeatReview";
import { STATE, reasonText } from "./words";

const IDLE_MS = 30 * 60 * 1000;

type Records = { queues: Queue[]; messages: Message[] };

/** Everything private lives below this component and is dropped on sign-out. */
export function Desk({ path }: { path: string }) {
  const { destinations } = useDestinations();
  const { go } = useRoute();
  const [session, setSession] = useState<Session | null>(null);
  const [records, setRecords] = useState<Records | null>(null);
  const [accepted, setAccepted] = useState<(Accepted & { label: string }) | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [active, setActive] = useState(Date.now());

  const clear = useCallback((reason: string | null) => {
    setSession(null);
    setRecords(null);
    setAccepted(null);
    setNotice(reason);
  }, []);

  /** Returns words to show, after dealing with an ended session. */
  const explain = useCallback(
    (error: unknown): string => {
      if (error instanceof ApiFailure && (error.status === 401 || error.status === 403)) {
        clear("Your session has ended. Sign in again. Nothing was sent for you.");
      }
      return error instanceof Error ? error.message : "Something went wrong. Try again.";
    },
    [clear],
  );

  const graphs = destinations?.map((d) => d.graph_id).join();
  const refresh = useCallback(async () => {
    const [messages, ...queues] = await Promise.all([
      api.messages(),
      ...(graphs?.split(",") ?? []).map((id) => api.queue(id)),
    ]);
    setRecords({ messages, queues });
    setActive(Date.now());
  }, [graphs]);

  useEffect(() => {
    if (!graphs) return;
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
  }, [explain, graphs, refresh]);

  // Private records must not outlive the session or a page restored from history.
  useEffect(() => {
    if (!session) return;
    const left = active + IDLE_MS - Date.now();
    const timer = window.setTimeout(
      () => clear("You were signed out because nothing happened for 30 minutes."),
      left,
    );
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", restored);
    };
  }, [active, clear, session]);

  if (starting) {
    return (
      <Page title="Coordinator">
        <Heading>Coordinator</Heading>
        <p role="status">Checking your sign-in…</p>
      </Page>
    );
  }
  if (!session || !records) {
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

  const label = (graph: string, stop: string) =>
    records.queues.find((q) => q.graph_id === graph)?.offers.find((o) => o.stop_id === stop)
      ?.label ?? stop;

  const signOut = async () => {
    try {
      await api.signOut(session.csrf_token);
      clear("You are signed out.");
      go("/coordinator");
    } catch (error) {
      setNotice(explain(error));
    }
  };
  const closeMessage = async (id: number) => {
    try {
      await api.closeMessage(session.csrf_token, id);
      await refresh();
    } catch (error) {
      setNotice(explain(error));
    }
  };

  const [, , section = "", graph = "", stop = ""] = path.split("/");
  const tabs = [
    { to: "/coordinator", label: `Messages (${records.messages.length})`, open: section === "" },
    { to: "/coordinator/seats", label: "Seats", open: section === "seats" },
    { to: "/coordinator/history", label: "History", open: section === "history" },
  ];
  const top = (
    <>
      <nav className="tabs" aria-label="Coordinator">
        {tabs.map((tab) => (
          <Link key={tab.to} to={tab.to} aria-current={tab.open ? "page" : undefined}>
            {tab.label}
          </Link>
        ))}
        <button type="button" onClick={() => void signOut()}>
          Sign out
        </button>
      </nav>
      {notice && (
        <Problem>
          <p>{notice}</p>
        </Problem>
      )}
    </>
  );

  if (section === "seats" && graph) {
    const queue = records.queues.find((q) => q.graph_id === graph);
    const offer = queue?.offers.find((o) => o.stop_id === stop);
    if (!queue || !offer) return <NotFound />;
    return (
      <Page title={offer.label} className="desk" key={`${graph}-${stop}-${queue.epoch}`}>
        {top}
        <SeatReview
          offer={offer}
          queue={queue}
          messages={records.messages.filter((m) => m.graph_id === graph && m.stop_id === stop)}
          session={session}
          explain={explain}
          refresh={refresh}
          onActive={() => setActive(Date.now())}
          onAccepted={(result) => {
            announceChange();
            setNotice(null);
            setAccepted({ ...result, label: offer.label });
            go("/coordinator/seats");
          }}
        />
      </Page>
    );
  }

  if (section === "seats") {
    return (
      <Page title="Seats" className="desk" key="seats">
        {top}
        {accepted && (
          <section className="verdict good" role="status">
            <Icon name="tick" />
            <div>
              <p className="main-point">
                {accepted.label}: {STATE[accepted.state].toLowerCase()}.
              </p>
              <p>Walkers see the change now. This is change number {accepted.revision}.</p>
            </div>
          </section>
        )}
        <Heading>Seats</Heading>
        {records.queues.map((q) => (
          <section key={q.graph_id}>
            <h2>
              On the way to the{" "}
              {destinations?.find((d) => d.graph_id === q.graph_id)?.to.label.toLowerCase()}
            </h2>
            <ul className="seat-list">
              {q.offers.map((offer) => (
                <li key={offer.stop_id}>
                  <PlacePicture label={offer.label} />
                  <div>
                    <h3>{offer.label}</h3>
                    <p className={`state ${offer.state}`}>{STATE[offer.state]}</p>
                    <p>
                      {offer.start && offer.end
                        ? span([offer.start, offer.end]) +
                          (offer.state === "pending" ? ", not checked yet" : "")
                        : "No times yet"}
                    </p>
                  </div>
                  <ButtonLink to={`/coordinator/seats/${q.graph_id}/${offer.stop_id}`}>
                    Open<span className="visually-hidden"> {offer.label}</span>
                  </ButtonLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Page>
    );
  }

  if (section === "history") {
    const events = records.queues
      .flatMap((q) => q.events.map((event) => ({ ...event, graph: q.graph_id })))
      .sort((a, b) => b.recorded_utc.localeCompare(a.recorded_utc) || b.revision - a.revision);
    return (
      <Page title="History" className="desk" key="history">
        {top}
        <Heading>What has been decided</Heading>
        {events.length === 0 ? (
          <div className="empty">
            <BenchPicture />
            <p>No decisions yet. When you approve or remove a seat, it is listed here.</p>
          </div>
        ) : (
          <ol className="log">
            {events.map((event) => (
              <li key={event.graph + event.revision}>
                <time dateTime={event.recorded_utc}>
                  {new Date(event.recorded_utc).toLocaleTimeString("en-GB")}
                </time>
                <div>
                  <strong>{label(event.graph, event.stop_id)}</strong>
                  <p>
                    From “{STATE[event.previous_state].toLowerCase()}” to “
                    {STATE[event.next_state].toLowerCase()}”. {reasonText(event.reason_code)}.
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Page>
    );
  }
  if (section) return <NotFound />;

  return (
    <Page title="Messages" className="desk" key="messages">
      {top}
      <Heading>Messages from shops</Heading>
      {records.messages.length === 0 ? (
        <div className="empty">
          <BenchPicture />
          <p>No messages are waiting. New ones from “Offer a seat” appear here.</p>
          <Button icon="again" onClick={() => void refresh().catch((e) => setNotice(explain(e)))}>
            Look for new messages
          </Button>
        </div>
      ) : (
        <ul className="messages">
          {records.messages.map((message) => (
            <li key={message.id}>
              <Icon name="message" />
              <div>
                <h2>{message.shop}</h2>
                <p>
                  {message.hours
                    ? `Offers a free seat from ${span(message.hours)}. They agreed to be shown.`
                    : "Asks to be taken off the list."}
                </p>
                {!message.stop_id && (
                  <p>
                    <strong>This shop isn’t on a checked walk yet,</strong> so it can’t be shown to
                    walkers.
                  </p>
                )}
              </div>
              <div className="buttons">
                {message.stop_id && (
                  <ButtonLink
                    tone="main"
                    to={`/coordinator/seats/${message.graph_id}/${message.stop_id}`}
                  >
                    Deal with this<span className="visually-hidden"> message from {message.shop}</span>
                  </ButtonLink>
                )}
                <Button onClick={() => void closeMessage(message.id)}>
                  Put away<span className="visually-hidden"> the message from {message.shop}</span>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

function SignIn(props: {
  notice: string | null;
  onSignedIn: (session: Session) => Promise<void>;
}) {
  const { takesMessages } = useDestinations();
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

  if (!takesMessages) {
    return (
      <Page title="Coordinator sign-in">
        <Heading>There is no coordinator here yet.</Heading>
        <p className="lead">Nobody can sign in on this site. You can still plan a walk.</p>
        <ButtonLink to="/trip/where" tone="main" icon="walk">
          Plan my trip
        </ButtonLink>
      </Page>
    );
  }
  return (
    <Page title="Coordinator sign-in">
      <Heading>Coordinator sign-in</Heading>
      <p className="lead">
        This part is for the person who checks seats. If you want to plan a walk, you don’t need to
        sign in.
      </p>
      {(error || props.notice) && (
        <Problem>
          <p>{error ?? props.notice}</p>
        </Problem>
      )}
      <form onSubmit={(event) => void submit(event)}>
        <label className="field-label" htmlFor="secret">
          Reviewer secret
        </label>
        <p className="hint" id="secret-hint">
          The person who runs this server can tell you what it is.
        </p>
        <input
          id="secret"
          className="text"
          type="password"
          autoComplete="current-password"
          required
          value={secret}
          aria-describedby="secret-hint"
          onChange={(event) => setSecret(event.target.value)}
        />
        <div className="buttons">
          <Button type="submit" tone="main" icon="key" aria-disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          <ButtonLink to="/" icon="back">
            Back to the home page
          </ButtonLink>
        </div>
      </form>
    </Page>
  );
}
