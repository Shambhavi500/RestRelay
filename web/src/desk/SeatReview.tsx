import { type ReactNode, useEffect, useRef, useState } from "react";
import { ApiFailure, api } from "../api";
import { PlacePicture } from "../art";
import { longDate, span } from "../format";
import type { Accepted, Action, Draft, Message, Offer, Queue, Quote, Session } from "../types";
import { Button, ButtonLink, Heading, Problem } from "../ui";
import { INTENT, MODE, STATE, VERB, WARNING, reasonText } from "./words";

const SAMPLES = {
  unclear: "Anyone can sit if they buy tea.",
  clear: "On 24 December 2026, anyone can sit here from 11 am to noon. No purchase needed.",
};

type Access = "unknown" | "free" | "purchase";
type Terms = { start: string; end: string; expires: string; access: Access };
const EMPTY: Terms = { start: "", end: "", expires: "", access: "unknown" };

type Props = {
  offer: Offer;
  queue: Queue;
  messages: Message[];
  session: Session;
  explain: (error: unknown) => string;
  refresh: () => Promise<void>;
  onActive: () => void;
  onAccepted: (accepted: Accepted) => void;
};

const fromMessage = (message: Message | undefined): Terms =>
  message?.hours
    ? {
        start: message.hours[0],
        end: message.hours[1],
        expires: message.hours[1],
        access: "free",
      }
    : EMPTY;

export function SeatReview(props: Props) {
  const { offer, queue, messages, session, explain, refresh, onActive, onAccepted } = props;
  const offered = messages.findLast((message) => message.kind === "offer");
  const [source, setSource] = useState<Message | undefined>(offered);
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reading, setReading] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [terms, setTerms] = useState<Terms>(() => fromMessage(offered));
  const [termsChecked, setTermsChecked] = useState(false);
  const [permission, setPermission] = useState(false);
  const [sending, setSending] = useState<Action | null>(null);
  const [problem, setProblem] = useState<string[]>([]);
  const [conflict, setConflict] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const can = (action: Action) => offer.actions.some((a) => a.action === action);
  const reviewing = can("approve");
  const records = source?.records ?? offer.records;
  const name = offer.label.toLowerCase();

  const uncheck = () => {
    setTermsChecked(false);
    setPermission(false);
  };
  /** Any change of message drops everything that came from the old one. */
  const changeNote = (text: string) => {
    request.current?.abort();
    request.current = null;
    setReading(false);
    setNote(text);
    setDraft(null);
    setDraftError(null);
    if (!source) setTerms(EMPTY);
    uncheck();
  };
  const changeTerms = (change: Partial<Terms>) => {
    setTerms({ ...terms, ...change });
    setTermsChecked(false);
  };
  const changeSource = (message: Message | undefined) => {
    setSource(message);
    setTerms(fromMessage(message));
    uncheck();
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
      // A suggestion only fills the boxes. A person still confirms each one.
      if (found && !source) {
        setTerms((typed) => ({
          start: found.start ?? typed.start,
          end: found.end ?? typed.end,
          expires: typed.expires,
          access: found.purchase === null ? typed.access : found.purchase ? "purchase" : "free",
        }));
        setTermsChecked(false);
      }
    } catch (error) {
      if (request.current === controller) setDraftError(explain(error));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setReading(false);
      }
    }
  };

  const missing = [
    !terms.start && "Enter when people can sit from",
    !terms.end && "Enter when people can sit until",
    !terms.expires && "Enter how long this check lasts",
    terms.access === "unknown" && "Say whether the seat is free",
    terms.access === "purchase" && "Only free seats can be approved",
    !termsChecked && "Tick that the times match the record",
    !permission && "Tick that the host agreed to be shown",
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
            date: queue.date,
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
      await refresh().catch(() => undefined);
      if (action === "reopen") {
        // The next step is on this same page.
        setSending(null);
        return;
      }
      onAccepted(accepted);
    } catch (error) {
      const text = explain(error);
      if (error instanceof ApiFailure && error.status === 409) {
        uncheck();
        setConflict(true);
        await refresh().catch(() => undefined);
        setProblem([text]);
      } else if (error instanceof ApiFailure && error.status === 0) {
        // The answer was lost, so the decision may have been recorded.
        await refresh().catch(() => undefined);
        uncheck();
        setProblem(["We didn’t get an answer. Look at the latest record before you decide again."]);
      } else if (error instanceof ApiFailure && error.fields.length) {
        setProblem(error.fields.map((field) => field.message));
      } else {
        setProblem([text]);
      }
      setSending(null);
    }
  };

  const removal = messages.some((message) => message.kind === "remove");
  const suggestsRemoval = draft?.proposal?.intent === "withdrawal";

  return (
    <>
      <div className="seat-title">
        <PlacePicture label={offer.label} />
        <div>
          <Heading>{offer.label}</Heading>
          <p className={`state ${offer.state}`}>{STATE[offer.state]}</p>
        </div>
      </div>

      {problem.length > 0 && (
        <Problem>
          {problem.map((text) => (
            <p key={text}>{text}</p>
          ))}
          {conflict && (
            <p>
              The latest record says {offer.label} is “{STATE[offer.state].toLowerCase()}”.
              {reviewing && " Your entries are still here and haven’t been sent. Tick both boxes again to carry on."}
            </p>
          )}
        </Problem>
      )}
      {removal && (
        <p className="nudge">
          <strong>This shop asked to be taken off the list.</strong> You can do that now, under
          “Other choices”.
        </p>
      )}
      {!reviewing && (
        <p className="lead">
          {offer.state === "approved"
            ? `Walkers can count on this seat from ${span([offer.start ?? "", offer.end ?? ""])}. To change the times, put it on hold first.`
            : "Walkers can’t see this seat. Start a new check to list it again. Old times and permission are cleared."}
        </p>
      )}
      {!reviewing && offered && (
        <p className="nudge">
          <strong>A new offer from this shop is waiting.</strong>{" "}
          {offer.state === "approved" ? "Put the seat on hold" : "Start a new check"} to use it.
        </p>
      )}

      {reviewing && (
        <>
          <section aria-labelledby="says">
            <h2 id="says">1. What the shop says</h2>
            {source?.hours ? (
              <blockquote>
                <p>
                  “People can sit at {source.shop} from {span(source.hours)}. It is free.”
                </p>
              </blockquote>
            ) : (
              <p>There is no message from the offer page in use. Enter the times yourself.</p>
            )}
            {offered && (
              <Button onClick={() => changeSource(source ? undefined : offered)}>
                {source ? "Don’t use this message" : "Use the shop’s message"}
              </Button>
            )}
            <details>
              <summary>Read a written message with AI</summary>
              <label className="field-label" htmlFor="note">
                Message text
              </label>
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
                onChange={(event) => changeNote(event.target.value)}
              />
              <div className="buttons">
                <Button onClick={() => changeNote(SAMPLES.unclear)}>Unclear example</Button>
                <Button onClick={() => changeNote(SAMPLES.clear)}>Clear example</Button>
                <Button tone="main" disabled={reading || !note.trim()} onClick={() => void read()}>
                  {reading ? "Reading…" : "Read this message"}
                </Button>
              </div>
              <div role="status">
                {draftError && <p className="field-error">{draftError}</p>}
                {draft && <Suggestion draft={draft} note={note} />}
              </div>
            </details>
          </section>

          <section aria-labelledby="times">
            <h2 id="times">2. The times for {longDate(queue.date)}</h2>
            <div className="fields">
              <Field id="start" label="People can sit from" quote={quoteFor(draft, "start")}>
                <input id="start" type="time" className="text" value={terms.start}
                  onChange={(event) => changeTerms({ start: event.target.value })} />
              </Field>
              <Field id="end" label="Until" quote={quoteFor(draft, "end")}>
                <input id="end" type="time" className="text" value={terms.end}
                  onChange={(event) => changeTerms({ end: event.target.value })} />
              </Field>
              <Field id="expires" label="This check lasts until">
                <input id="expires" type="time" className="text" value={terms.expires}
                  onChange={(event) => changeTerms({ expires: event.target.value })} />
              </Field>
              <Field id="access" label="Cost to sit" quote={quoteFor(draft, "purchase")}>
                <select id="access" className="text" value={terms.access}
                  onChange={(event) => changeTerms({ access: event.target.value as Access })}>
                  <option value="unknown">Not known yet</option>
                  <option value="free">Free, nothing to buy</option>
                  <option value="purchase">You have to buy something</option>
                </select>
              </Field>
            </div>
          </section>

          {records && (
            <section aria-labelledby="confirm">
              <h2 id="confirm">3. Check these two records</h2>
              <p>{records.terms.text}</p>
              <label className="tick">
                <input type="checkbox" checked={termsChecked}
                  onChange={(event) => setTermsChecked(event.target.checked)} />
                <span>The times above match this record</span>
              </label>
              <p>{records.permission.text}</p>
              <label className="tick">
                <input type="checkbox" checked={permission}
                  onChange={(event) => setPermission(event.target.checked)} />
                <span>The host agreed to be shown</span>
              </label>
            </section>
          )}

          <section aria-labelledby="decide">
            <h2 id="decide">4. Decide</h2>
            {missing.length > 0 ? (
              <>
                <p>Before you can approve the {name}:</p>
                <ul id="missing">
                  {missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p id="missing">
                Walkers will see a free seat at the {name}, {span([terms.start, terms.end])}.
              </p>
            )}
            <Button
              tone="main"
              icon="tick"
              disabled={missing.length > 0 || sending !== null}
              aria-describedby="missing"
              onClick={() => void decide("approve", "terms_verified")}
            >
              {sending === "approve" ? "Approving…" : `Approve ${offer.label}`}
            </Button>
          </section>
        </>
      )}

      <OtherChoices
        label={offer.label}
        actions={offer.actions.filter((a) => a.action !== "approve")}
        sending={sending}
        title={reviewing ? "Other choices" : "What you can do"}
        note={suggestsRemoval ? "The written message seems to ask for removal." : null}
        onDecide={(action, reason) => void decide(action, reason)}
      />
      <ButtonLink to="/coordinator/seats" icon="back">
        Back to all seats
      </ButtonLink>
    </>
  );
}

const quoteFor = (draft: Draft | null, field: string) =>
  draft?.proposal?.evidence.find((quote) => quote.field === field);

function Field(props: { id: string; label: string; quote?: Quote; children: ReactNode }) {
  return (
    <div>
      <label className="field-label" htmlFor={props.id}>
        {props.label}
      </label>
      {props.quote && <p className="hint">From the message: “{props.quote.quote}”</p>}
      {props.children}
    </div>
  );
}

function Suggestion({ draft, note }: { draft: Draft; note: string }) {
  const { proposal } = draft;
  return (
    <div className="suggestion">
      <p>
        <strong>This is only a suggestion. Nothing has changed.</strong>
      </p>
      {proposal && <p>{INTENT[proposal.intent]}</p>}
      {draft.warnings.map((code) => (
        <p key={code}>{WARNING[code] ?? "Read the message yourself before you decide."}</p>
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
      <p className="hint">
        Read by: {MODE[draft.mode]}
        {draft.model_id && ` (${draft.model_id})`}
      </p>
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

function OtherChoices(props: {
  label: string;
  actions: Offer["actions"];
  sending: Action | null;
  title: string;
  note: string | null;
  onDecide: (action: Action, reason: string) => void;
}) {
  const { label, actions, sending, title, note, onDecide } = props;
  const [choice, setChoice] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const select = useRef<HTMLSelectElement>(null);
  const reasons = actions.find((a) => a.action === choice)?.reasons;

  useEffect(() => {
    if (choice) select.current?.focus();
  }, [choice]);

  return (
    <section aria-labelledby="other">
      <h2 id="other">{title}</h2>
      {note && <p>{note}</p>}
      <div className="buttons">
        {actions.map(({ action, reasons: options }) => (
          <Button
            key={action}
            id={`choice-${action}`}
            aria-expanded={action === "reopen" ? undefined : choice === action}
            disabled={sending !== null}
            onClick={() => {
              // A new check has one reason only and publishes nothing.
              if (action === "reopen") onDecide(action, options[0] ?? "");
              else {
                setChoice(action);
                setReason(options[0] ?? "");
              }
            }}
          >
            {VERB[action]}
            <span className="visually-hidden"> ({label})</span>
          </Button>
        ))}
      </div>
      {choice && reasons && (
        <div className="confirm">
          <label className="field-label" htmlFor="reason">
            Why? {VERB[choice]}: {label}
          </label>
          <select id="reason" className="text" ref={select} value={reason}
            onChange={(event) => setReason(event.target.value)}>
            {reasons.map((code) => (
              <option key={code} value={code}>
                {reasonText(code)}
              </option>
            ))}
          </select>
          <div className="buttons">
            <Button
              tone={choice === "withdraw" ? "danger" : "main"}
              disabled={sending !== null}
              onClick={() => onDecide(choice, reason)}
            >
              {sending ? "Saving…" : `Yes, ${VERB[choice].toLowerCase()}`}
            </Button>
            <Button
              disabled={sending !== null}
              onClick={() => {
                document.getElementById(`choice-${choice}`)?.focus();
                setChoice(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
