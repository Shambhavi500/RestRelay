import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiFailure, api } from "./api";
import { longDate, range } from "./format";
import { MODE_LABEL, STATE_LABEL, reasonLabel } from "./ReviewOffer";
import type { Accepted, Action, Draft, Offer, Queue, Quote, Session } from "./types";

const SAMPLES = {
  conditional: "Anyone can sit if they buy tea.",
  clear: "On 24 December 2026, anyone can sit here from 11 am to noon. No purchase needed.",
};

const INTENT = {
  offer: "Offers a seat",
  withdrawal: "Asks to be taken off the list",
  review: "Needs a person to decide",
};

const WARNING: Record<string, string> = {
  manual_mode: "No model is connected. Read the message and enter the terms yourself.",
  model_abstained: "The model wasn’t confident enough to suggest anything. Continue manually.",
  intent_only: "This model only suggests what the message is about. It can’t read dates or hours.",
  provider_timeout: "The model took too long to answer. Continue manually.",
  provider_unavailable: "The model can’t be reached. Continue manually.",
  provider_rate_limited: "The model is limiting requests. Continue manually.",
  provider_refused_key: "The model refused the server’s key. Continue manually.",
  invalid_response: "The model’s answer didn’t pass our checks, so it isn’t shown. Continue manually.",
  invalid_quote: "The model quoted words that aren’t in the message, so its answer isn’t shown.",
  ungrounded_field: "The model gave terms without quoting the message, so its answer isn’t shown.",
  purchase_conflict: "The message mentions buying something.",
  competing_times: "The message gives more than one set of times.",
  unsupported_time: "The times in the message aren’t exact.",
  reversed_times: "The times in the message don’t make sense together.",
  different_date: "The message is about a different date.",
  unsupported_date: "The message doesn’t give an exact date.",
};

const VERB: Record<Action, string> = {
  approve: "Approve",
  reject: "Reject",
  hold: "Put on hold",
  dispute: "Mark as disputed",
  withdraw: "Withdraw",
  reopen: "Reopen",
};

type Access = "unknown" | "free" | "purchase";
type Terms = { date: string; start: string; end: string; expires: string; access: Access };

const EMPTY: Terms = { date: "", start: "", end: "", expires: "", access: "unknown" };

type Props = {
  offer: Offer;
  queue: Queue;
  session: Session;
  explain: (error: unknown) => string;
  refresh: () => Promise<Queue>;
  onActive: () => void;
  onAccepted: (accepted: Accepted) => void;
};

export function ReviewDesk(props: Props) {
  const { offer, queue, session, explain, refresh, onActive, onAccepted } = props;
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reading, setReading] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [terms, setTerms] = useState<Terms>(EMPTY);
  const [termsChecked, setTermsChecked] = useState(false);
  const [permission, setPermission] = useState(false);
  const [sending, setSending] = useState<Action | null>(null);
  const [problem, setProblem] = useState<string[]>([]);
  const [conflict, setConflict] = useState(false);
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstTerm = useRef<HTMLInputElement>(null);
  const alertBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    heading.current?.focus();
    return () => request.current?.abort();
  }, []);
  useEffect(() => {
    if (problem.length) alertBox.current?.focus();
  }, [problem]);

  const can = (action: Action) => offer.actions.some((a) => a.action === action);
  const reviewing = can("approve");
  const records = offer.records;

  /** Any change of message drops everything that came from the old one. */
  const changeNote = (text: string) => {
    request.current?.abort();
    request.current = null;
    setReading(false);
    setNote(text);
    setDraft(null);
    setDraftError(null);
    setTerms(EMPTY);
    setTermsChecked(false);
    setPermission(false);
  };

  const changeTerms = (change: Partial<Terms>) => {
    setTerms({ ...terms, ...change });
    setTermsChecked(false);
  };

  const read = async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setReading(true);
    setDraft(null);
    setDraftError(null);
    try {
      const result = await api.draft(
        session.csrf_token,
        { graph_id: queue.graph_id, stop_id: offer.stop_id, date: queue.date, zone: queue.zone, note },
        controller.signal,
      );
      if (request.current !== controller) return;
      onActive();
      setDraft(result);
      const found = result.proposal;
      if (found) {
        setTerms((typed) => ({
          date: found.date ?? typed.date,
          start: found.start ?? typed.start,
          end: found.end ?? typed.end,
          expires: typed.expires,
          access:
            found.purchase === null ? typed.access : found.purchase ? "purchase" : "free",
        }));
        setTermsChecked(false);
      }
    } catch (error) {
      if (request.current !== controller) return;
      setDraftError(explain(error));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setReading(false);
      }
    }
  };

  const missing = [
    terms.date !== queue.date && `Enter the date, ${longDate(queue.date)}`,
    !terms.start && "Enter when the seat is available from",
    !terms.end && "Enter when the seat is available until",
    !terms.expires && "Enter when this confirmation lapses",
    terms.access === "unknown" && "Choose whether the seat is free to use",
    terms.access === "purchase" && "Only seats that are free to use can be approved",
    !termsChecked && "Confirm the terms record",
    !permission && "Confirm the host’s separate permission",
  ].filter((item): item is string => Boolean(item));

  const decide = async (action: Action, reason: string) => {
    if (sending) return;
    // A decision outranks a message still being read.
    request.current?.abort();
    request.current = null;
    setReading(false);
    setSending(action);
    setProblem([]);
    setConflict(false);
    try {
      const accepted = await api.review(session.csrf_token, {
        graph_id: queue.graph_id,
        stop_id: offer.stop_id,
        expected_epoch: queue.epoch,
        expected_revision: queue.revision,
        action,
        reason_code: reason,
        ...(action === "approve" && {
          terms: {
            date: terms.date,
            start: terms.start,
            end: terms.end,
            expires: terms.expires,
            permission,
            purchase: terms.access === "purchase",
          },
          evidence_ref: records?.terms.ref,
          consent_ref: records?.permission.ref,
        }),
      });
      if ("BroadcastChannel" in window) {
        const channel = new BroadcastChannel("restrelay");
        channel.postMessage({
          graph_id: accepted.graph_id,
          epoch: accepted.epoch,
          revision: accepted.revision,
        });
        channel.close();
      }
      await refresh().catch(() => undefined);
      onAccepted(accepted);
    } catch (error) {
      const text = explain(error);
      if (error instanceof ApiFailure && error.status === 409) {
        setTermsChecked(false);
        setPermission(false);
        setConflict(true);
        await refresh().catch(() => undefined);
        setProblem([text]);
      } else if (error instanceof ApiFailure && error.status === 0) {
        // The answer was lost, so the decision may have been recorded.
        await refresh().catch(() => undefined);
        setTermsChecked(false);
        setPermission(false);
        setProblem([
          "We didn’t get an answer. Look at the latest record before you decide again.",
        ]);
      } else if (error instanceof ApiFailure && error.fields.length) {
        setProblem(error.fields.map((field) => field.message));
      } else {
        setProblem([text]);
      }
      setSending(null);
    }
  };

  const others = offer.actions.filter((a) => a.action !== "approve");
  const wantsRemoval = draft?.proposal?.intent === "withdrawal";
  const controls = (
    <OtherDecisions
      label={offer.label}
      actions={others}
      sending={sending}
      emphasised={wantsRemoval}
      onDecide={(action, reason) => void decide(action, reason)}
    />
  );

  return (
    <section className="desk" aria-labelledby="desk-title">
      <h2 id="desk-title" ref={heading} tabIndex={-1}>
        {offer.label}
      </h2>

      {problem.length > 0 && (
        <div className="notice error" ref={alertBox} tabIndex={-1} role="alert">
          {problem.map((text) => (
            <p key={text}>{text}</p>
          ))}
          {conflict && (
            <p>
              Latest record: {offer.label} is {STATE_LABEL[offer.state].toLowerCase()}
              {offer.start && offer.end ? `, ${range([offer.start, offer.end])}` : ""}, revision{" "}
              {queue.revision}.
              {reviewing &&
                ` Your entries are still here and haven’t been sent${
                  terms.start && terms.end ? `: ${range([terms.start, terms.end])}` : ""
                }. Confirm both checks again to continue.`}
            </p>
          )}
        </div>
      )}

      {!reviewing && (
        <>
          <p>
            {offer.state === "approved"
              ? `Walkers can count on this seat from ${offer.start} to ${offer.end}. To change the hours, put it on hold and review it again.`
              : `This offer is ${STATE_LABEL[offer.state].toLowerCase()} and walkers can’t see it. Reopening clears its old terms and permission.`}
          </p>
          {controls}
        </>
      )}

      {reviewing && (
        <>
          <div className="compare">
            <div>
              <h3>Host’s message</h3>
              <div className="field">
                <label htmlFor="note">Message text</label>
                <p className="hint" id="note-hint">
                  Remove names, phone numbers and addresses first.
                  {session.draft_mode === "gemini" && " The text is sent to Google’s Gemini service."}
                </p>
                <textarea
                  id="note"
                  rows={4}
                  maxLength={2000}
                  value={note}
                  aria-describedby="note-hint"
                  onChange={(e) => changeNote(e.target.value)}
                />
              </div>
              <div className="actions">
                <button type="button" className="button tertiary"
                  onClick={() => changeNote(SAMPLES.conditional)}>
                  Conditional example
                </button>
                <button type="button" className="button tertiary"
                  onClick={() => changeNote(SAMPLES.clear)}>
                  Clear example
                </button>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className="button secondary"
                  disabled={reading || !note.trim()}
                  onClick={() => void read()}
                >
                  {reading ? "Reading the message…" : "Extract terms"}
                </button>
                <button type="button" className="button ghost"
                  onClick={() => firstTerm.current?.focus()}>
                  Continue manually
                </button>
              </div>
              <div role="status">
                {draftError && <p className="field-error">{draftError}</p>}
                {draft && <Suggestion draft={draft} note={note} />}
              </div>
            </div>

            <div>
              <h3>Terms you’ve checked</h3>
              <Term id="term-date" label="Date" quote={quoteFor(draft, "date")} draft={draft}>
                <input ref={firstTerm} id="term-date" type="date" min={queue.date} max={queue.date}
                  value={terms.date} onChange={(e) => changeTerms({ date: e.target.value })} />
              </Term>
              <div className="pair">
                <Term id="term-start" label="Available from" quote={quoteFor(draft, "start")} draft={draft}>
                  <input id="term-start" type="time" value={terms.start}
                    onChange={(e) => changeTerms({ start: e.target.value })} />
                </Term>
                <Term id="term-end" label="Available until" quote={quoteFor(draft, "end")} draft={draft}>
                  <input id="term-end" type="time" value={terms.end}
                    onChange={(e) => changeTerms({ end: e.target.value })} />
                </Term>
              </div>
              <Term id="term-access" label="Cost to sit" quote={quoteFor(draft, "purchase")} draft={draft}>
                <select id="term-access" value={terms.access}
                  onChange={(e) => changeTerms({ access: e.target.value as Access })}>
                  <option value="unknown">Not known yet</option>
                  <option value="free">Free, no purchase needed</option>
                  <option value="purchase">Purchase required</option>
                </select>
              </Term>
              <div className="field">
                <label htmlFor="term-expires">Confirmation valid until</label>
                <p className="hint" id="expires-hint">
                  A message never sets this. Take it from the terms record.
                </p>
                <input id="term-expires" type="time" value={terms.expires}
                  aria-describedby="expires-hint"
                  onChange={(e) => changeTerms({ expires: e.target.value })} />
              </div>
            </div>
          </div>

          {records && (
            <div className="records">
              <h3>Records to confirm</h3>
              <div className="record">
                <p>{records.terms.text}</p>
                <label className="check">
                  <input type="checkbox" checked={termsChecked}
                    onChange={(e) => setTermsChecked(e.target.checked)} />
                  <span>The terms above match this record</span>
                </label>
              </div>
              <div className="record">
                <p>{records.permission.text}</p>
                <label className="check">
                  <input type="checkbox" checked={permission}
                    onChange={(e) => setPermission(e.target.checked)} />
                  <span>The host separately agreed to be listed</span>
                </label>
              </div>
            </div>
          )}

          <div className="decision">
            <h3>Decision</h3>
            {missing.length > 0 ? (
              <>
                <p>Before you can approve {offer.label}:</p>
                <ul id="missing">
                  {missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p id="missing">
                Walkers will be able to count on a free seat at {offer.label} on{" "}
                {longDate(terms.date)}, {range([terms.start, terms.end])}. The confirmation lapses at{" "}
                {terms.expires}. The host has agreed to be listed.
              </p>
            )}
            <button
              type="button"
              className="button primary"
              disabled={missing.length > 0 || sending !== null}
              aria-describedby="missing"
              onClick={() => void decide("approve", "terms_verified")}
            >
              {sending === "approve" ? "Approving…" : `Approve ${offer.label}`}
            </button>
          </div>
          {controls}
        </>
      )}
    </section>
  );
}

const quoteFor = (draft: Draft | null, field: string) =>
  draft?.proposal?.evidence.find((quote) => quote.field === field);

function Term(props: {
  id: string;
  label: string;
  quote: Quote | undefined;
  draft: Draft | null;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      {props.draft?.proposal && props.draft.mode === "gemini" && (
        <p className="hint">
          {props.quote ? <>From the message: “{props.quote.quote}”</> : "Not stated"}
        </p>
      )}
      {props.children}
    </div>
  );
}

function Suggestion({ draft, note }: { draft: Draft; note: string }) {
  const { proposal } = draft;
  return (
    <div className="suggestion">
      <h4>Suggestion only. Nothing has been published.</h4>
      <p className="hint">
        {MODE_LABEL[draft.mode]}
        {draft.model_id && ` (${draft.model_id})`}
      </p>
      {proposal && (
        <p>
          <strong>{INTENT[proposal.intent]}</strong>
        </p>
      )}
      {draft.warnings.map((code) => (
        <p key={code}>{WARNING[code] ?? "Read the message yourself before deciding."}</p>
      ))}
      {proposal && proposal.evidence.length > 0 && (
        <blockquote>{highlight(note, proposal.evidence)}</blockquote>
      )}
      {proposal && proposal.questions.length > 0 && (
        <>
          <p>Still to settle:</p>
          <ul>
            {proposal.questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Marks quoted ranges as text. Overlaps keep the earlier range. */
function highlight(note: string, quotes: Quote[]): ReactNode[] {
  const ranges = quotes
    .flatMap((quote) => (quote.range ? [quote.range] : []))
    .sort((a, b) => a[0] - b[0]);
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start < at) continue;
    parts.push(note.slice(at, start), <mark key={start}>{note.slice(start, end)}</mark>);
    at = end;
  }
  parts.push(note.slice(at));
  return parts;
}

function OtherDecisions(props: {
  label: string;
  actions: Offer["actions"];
  sending: Action | null;
  emphasised: boolean;
  onDecide: (action: Action, reason: string) => void;
}) {
  const { label, actions, sending, emphasised, onDecide } = props;
  const [choice, setChoice] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const area = useRef<HTMLElement>(null);
  const confirm = useRef<HTMLSelectElement>(null);
  const openers = useRef<Partial<Record<Action, HTMLButtonElement | null>>>({});
  const reasons = actions.find((a) => a.action === choice)?.reasons ?? [];

  useEffect(() => {
    if (emphasised) area.current?.scrollIntoView?.({ block: "nearest" });
  }, [emphasised]);
  useEffect(() => {
    if (choice) confirm.current?.focus();
  }, [choice]);

  return (
    <section className="other" ref={area} aria-labelledby="other-title">
      <h3 id="other-title">Other decisions</h3>
      {emphasised && (
        <p>The message seems to ask for removal. You can act now without checking anything else.</p>
      )}
      <div className="actions">
        {actions.map(({ action, reasons: options }) => (
          <button
            key={action}
            type="button"
            ref={(node) => {
              openers.current[action] = node;
            }}
            className="button tertiary"
            aria-expanded={choice === action}
            disabled={sending !== null}
            onClick={() => {
              setChoice(action);
              setReason(options[0] ?? "");
            }}
          >
            {VERB[action]}
            <span className="visually-hidden"> {label}</span>
          </button>
        ))}
      </div>
      {choice && (
        <div className="confirm">
          <div className="field">
            <label htmlFor="reason">Reason to {VERB[choice].toLowerCase()} {label}</label>
            <select id="reason" ref={confirm} value={reason}
              onChange={(e) => setReason(e.target.value)}>
              {reasons.map((code) => (
                <option key={code} value={code}>
                  {reasonLabel(code)}
                </option>
              ))}
            </select>
          </div>
          <div className="actions">
            <button
              type="button"
              className={choice === "withdraw" ? "button danger" : "button secondary"}
              disabled={sending !== null}
              onClick={() => onDecide(choice, reason)}
            >
              {sending ? "Recording…" : `Confirm: ${VERB[choice].toLowerCase()}`}
            </button>
            <button
              type="button"
              className="button ghost"
              disabled={sending !== null}
              onClick={() => {
                openers.current[choice]?.focus();
                setChoice(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
