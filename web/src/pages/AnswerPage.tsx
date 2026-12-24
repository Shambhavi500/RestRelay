import { useEffect, useRef } from "react";
import { Icon, PlacePicture } from "../art";
import { useDestinations } from "../destinations";
import { clock, longDate, metres, span, timeOf } from "../format";
import { Redirect } from "../router";
import { firstUnanswered, toTrip, useTrip } from "../trip";
import type { Destination, Leg, Pair, Plan, Seat, Trip } from "../types";
import { Button, ButtonLink, Heading, Milestone, Page, Problem } from "../ui";
import { type Answer, useAnswer } from "../useAnswer";
import { useSpeech } from "../useSpeech";
import { headline, mainPoint, why } from "../wording";

export function AnswerPage() {
  const { destinations, error, refresh } = useDestinations();
  const { answers } = useTrip();
  const missing = firstUnanswered(answers);
  if (missing) return <Redirect to={`/trip/${missing}`} />;
  if (!destinations) {
    return (
      <Page title="Your trip">
        <Heading>Your trip</Heading>
        {error ? (
          <>
            <Problem>
              <p>{error}</p>
            </Problem>
            <Button tone="main" icon="again" onClick={() => void refresh()}>
              Try again
            </Button>
          </>
        ) : (
          <p role="status">Checking both walks…</p>
        )}
      </Page>
    );
  }
  const destination = destinations.find((d) => d.graph_id === answers.where);
  const trip = destination && toTrip(answers, destination);
  if (!trip) return <Redirect to="/trip/where" />;
  return <TripAnswer destination={destination} trip={trip} />;
}

function TripAnswer({ destination, trip }: { destination: Destination; trip: Trip }) {
  const { answer, checking, failure, announcement, checkAgain } = useAnswer(
    destination.graph_id,
    destination.date,
    trip,
  );
  // After you change something, start reading from the new answer.
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (!answer) return;
    if (seen.current && seen.current !== answer.key) document.getElementById("verdict")?.focus();
    seen.current = answer.key;
  }, [answer]);
  const place = destination.to.label;
  const title = `Your trip to the ${place.toLowerCase()}`;

  return (
    <Page title={title} className="answer">
      <Heading>{title}</Heading>
      <p className="when">
        {longDate(destination.date)}. Set off at {clock(trip.out[0])}, walk home at{" "}
        {clock(trip.back[0])}.
      </p>
      {failure && (
        <Problem quiet>
          <p>
            <strong>{failure}</strong>
          </p>
          {answer && (
            <p>
              This is your earlier answer, from {timeOf(answer.at)}. Check
              again before you go.
            </p>
          )}
          <Button icon="again" onClick={checkAgain} aria-disabled={checking}>
            {checking ? "Checking…" : "Check again"}
          </Button>
        </Problem>
      )}
      {answer ? (
        <Result
          answer={answer}
          destination={destination}
          old={failure !== null}
          checking={checking}
          onCheckAgain={checkAgain}
        />
      ) : (
        !failure && (
          <p className="waiting" role="status">
            Checking both walks…
          </p>
        )
      )}
      <p className="visually-hidden" role="status">
        {announcement}
      </p>
    </Page>
  );
}

function Result(props: {
  answer: Answer;
  destination: Destination;
  old: boolean;
  checking: boolean;
  onCheckAgain: () => void;
}) {
  const { answer, destination, old, checking, onCheckAgain } = props;
  const { plan, options } = answer;
  const { answers, change } = useTrip();
  const speech = useSpeech();
  const fits = plan.status === "fits";
  const tone = old ? "old" : fits ? "good" : "care";

  const seats = new Map<string, Seat>();
  for (const seat of [...(plan.out?.used ?? []), ...(plan.back?.used ?? [])]) {
    seats.set(seat.stop, seat);
  }
  // A seat that was withdrawn stays skipped but loses its name.
  const skipped = answers.skip.map((id) => ({
    id,
    label:
      destination.seats.find((seat) => seat.stop === id)?.label ?? "a place you left out earlier",
  }));
  const before = answers.before;

  return (
    <>
      <section className={`verdict ${tone}`} aria-labelledby="verdict">
        <Icon name={old ? "clock" : fits ? "tick" : "warning"} />
        <div>
          <h2 id="verdict" tabIndex={-1}>
            {old && "Earlier answer: "}
            {headline(plan)}
          </h2>
          <p className="main-point">{mainPoint(plan)}</p>
          {why(plan).map((sentence) => (
            <p key={sentence}>{sentence}</p>
          ))}
        </div>
      </section>

      {!fits && (
        <section className="better" aria-labelledby="better">
          <h2 id="better">
            {options.length ? "These times do work" : "What you can try"}
          </h2>
          {options.length > 0 ? (
            <div className="buttons">
              {options.map((option) => (
                <Button
                  key={option.out[0] + option.back[0]}
                  tone="main"
                  icon="clock"
                  onClick={() =>
                    change({
                      leave: option.out[0],
                      home: option.back[0],
                      before: { leave: answers.leave!, home: answers.home! },
                    })
                  }
                >
                  {option.change === "home"
                    ? `Walk home at ${clock(option.back[0])}`
                    : `Set off at ${clock(option.out[0])}, home at ${clock(option.back[0])}`}
                </Button>
              ))}
            </div>
          ) : (
            <p>
              No other time today works with your answers. You could change how far you walk before
              a rest, or ask someone to go with you.
            </p>
          )}
        </section>
      )}
      {before && (
        <p className="undo">
          You changed your times.{" "}
          <Button
            icon="again"
            onClick={() => change({ leave: before.leave, home: before.home, before: null })}
          >
            Go back to walking home at {clock(before.home)}
          </Button>
        </p>
      )}

      <Walk
        title={`Walking to the ${destination.to.label.toLowerCase()}`}
        none="We don’t have a checked path there."
        times={plan.coverage.out}
        leg={plan.out}
        plan={plan}
      />
      <Walk
        title="Walking home"
        none="We don’t have a checked path home."
        times={plan.coverage.back}
        leg={plan.back}
        plan={plan}
      />
      {plan.total_m !== null && (
        <p className="total">
          Both walks together: <strong>{metres(plan.total_m)}</strong>
        </p>
      )}

      {(seats.size > 0 || skipped.length > 0) && (
        <section aria-labelledby="seats">
          <h2 id="seats">Seats on this trip</h2>
          <ul className="seat-list">
            {[...seats.values()].map((seat) => (
              <li key={seat.stop}>
                <PlacePicture label={seat.label} />
                <div>
                  <h3>{seat.label}</h3>
                  <p>
                    You can sit here from {span([seat.start, seat.end])}. It is free. You don’t need
                    to buy anything.
                  </p>
                </div>
                <Button
                  onClick={() => change({ skip: [...answers.skip, seat.stop].sort() })}
                  className="no-print"
                >
                  Don’t use<span className="visually-hidden"> the seat at the {seat.label.toLowerCase()}</span>
                </Button>
              </li>
            ))}
            {skipped.map(({ id, label }) => (
              <li key={id} className="left-out">
                <PlacePicture label={label} />
                <div>
                  <h3>{label.startsWith("a place") ? "A place you left out" : label}</h3>
                  <p>You asked us not to use this seat.</p>
                </div>
                <Button
                  onClick={() => change({ skip: answers.skip.filter((other) => other !== id) })}
                  className="no-print"
                >
                  Use it again<span className="visually-hidden">: {label}</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="next-steps no-print" aria-labelledby="next-steps">
        <h2 id="next-steps">What would you like to do?</h2>
        <div className="buttons">
          <Button icon="print" onClick={() => window.print()}>
            Print this trip
          </Button>
          {speech.available && (
            <Button
              icon={speech.speaking ? "stop" : "speak"}
              onClick={() =>
                speech.speaking ? speech.stop() : speech.speak(spoken(plan, destination))
              }
            >
              {speech.speaking ? "Stop reading" : "Read it to me"}
            </Button>
          )}
          <Button icon="again" onClick={onCheckAgain} aria-disabled={checking}>
            {checking ? "Checking…" : "Check again"}
          </Button>
          <ButtonLink to="/trip/check">Change my answers</ButtonLink>
        </div>
        <p className="hint">
          Checked at {timeOf(answer.at)}. We check again by ourselves every half
          minute while this page is open. Someone may already be using a seat.
        </p>
      </section>
      <p className="print-only">
        Made-up practice trip. Seats can change, so check again before you leave.
        {old && " This answer is out of date."}
      </p>
    </>
  );
}

function spoken(plan: Plan, destination: Destination): string {
  const walk = (name: string, leg: Leg | null, [start]: Pair) =>
    leg
      ? `${name}, at ${clock(start)}. ${leg.stretches
          .map(([, to, length], index) =>
            index === leg.stretches.length - 1
              ? `Then walk ${metres(length)} to the ${plan.labels[to]}.`
              : `Walk ${metres(length)} to the ${plan.labels[to]}, and sit down.`,
          )
          .join(" ")}`
      : "";
  return [
    headline(plan),
    mainPoint(plan),
    ...why(plan),
    walk(`Walking to the ${destination.to.label}`, plan.out, plan.coverage.out),
    walk("Walking home", plan.back, plan.coverage.back),
  ]
    .join(" ")
    .replace(/\u00a0/g, " ");
}

/** One walk drawn as a street. Each stretch is as long as its distance. */
function Walk(props: { title: string; none: string; times: Pair; leg: Leg | null; plan: Plan }) {
  const { title, none, times, leg, plan } = props;
  const label = (id: string) => plan.labels[id] ?? id;
  return (
    <section className="walk">
      <h2>{title}</h2>
      <p className="when">
        {span(times)}
        {leg && `, ${metres(leg.total_m)} in all`}
      </p>
      {!leg && <p>{none}</p>}
      {leg && (
        <ol className="street">
          <li className="stop">
            <PlacePicture label={label(leg.path[0] ?? "")} />
            <span className="stop-name">{label(leg.path[0] ?? "")}</span>
            <span className="stop-note">Start here</span>
          </li>
          {leg.stretches.map(([from, to, length], index) => {
            const far = length > plan.max_gap_m;
            const last = index === leg.stretches.length - 1;
            const seat = leg.used.find((used) => used.stop === to);
            return [
              <li
                key={`${from}-${to}`}
                className={far ? "stretch far" : "stretch"}
                style={{ flexGrow: length }}
              >
                <span className="visually-hidden">Walk</span>
                <Milestone metres={length} tone={far ? "far" : undefined} />
                <span className="road" aria-hidden="true" />
                {far && <span className="far-note">No seat on this part</span>}
              </li>,
              <li key={to} className={last ? "stop" : "stop rest"}>
                <PlacePicture label={label(to)} />
                <span className="stop-name">{label(to)}</span>
                <span className="stop-note">
                  {last ? "You have arrived" : seat ? `Sit here until ${clock(seat.end)}` : "Sit here"}
                </span>
              </li>,
            ];
          })}
        </ol>
      )}
    </section>
  );
}
