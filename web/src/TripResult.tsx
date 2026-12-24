import { useEffect, useRef } from "react";
import { StatusIcon } from "./App";
import { clock, longDate, metres, range } from "./format";
import { StopDetails } from "./StopDetails";
import type { Leg, Pair, Plan, Scenario, Seat } from "./types";
import type { Answer } from "./usePlan";
import { explanation, headline } from "./wording";

/** The documented alternative for the pharmacy example only. */
const EARLIER: Pair = ["10:30", "10:45"];

type Props = {
  answer: Answer | null;
  scenario: Scenario;
  checking: boolean;
  stale: string | null;
  dirty: boolean;
  answered: number;
  onCheckAgain: () => void;
  onAmend: (change: { back?: Pair; skip?: string[] }, cause: string) => void;
};

const ICONS = {
  fits: "ok",
  over_gap: "error",
  over_budget: "warning",
  unknown_turnaround: "unknown",
  no_checked_path: "unknown",
} as const;

export function TripResult(props: Props) {
  const { answer, scenario, checking, stale, dirty, answered, onCheckAgain, onAmend } = props;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (answered) heading.current?.focus();
  }, [answered]);

  if (!answer) {
    return (
      <section className="result" aria-labelledby="result-title">
        <h2 id="result-title" ref={heading} tabIndex={-1}>
          Both walks
        </h2>
        {stale && !checking ? (
          <div className="notice error" role="alert">
            <p>{stale} Use “Check both walks” to try again.</p>
          </div>
        ) : (
          <p role="status">Checking both walks…</p>
        )}
      </section>
    );
  }

  const { plan, form, cause } = answer;
  const current = !stale && !dirty;
  const seats = new Map<string, Seat>();
  for (const seat of [...(plan.out?.used ?? []), ...(plan.back?.used ?? [])]) {
    seats.set(seat.stop, seat);
  }
  const name = (id: string) =>
    scenario.places.find((place) => place.id === id)?.label ?? "Previously skipped place";
  const original = scenario.default_trip.back;
  const is = (pair: Pair) => plan.coverage.back.join() === pair.join();
  const example = plan.graph_id === "pharmacy";
  const offerEarlier = example && plan.status !== "fits" && !is(EARLIER);
  const offerRestore = example && is(EARLIER);
  const overlaps = plan.coverage.out[1] > EARLIER[0];
  const scale = Math.max(
    plan.max_gap_m,
    ...[plan.out, plan.back].flatMap((leg) => leg?.stretches.map((s) => s[2]) ?? []),
  );

  return (
    <section
      className={`result ${plan.status} ${current ? "current" : "not-current"}`}
      aria-labelledby="result-title"
      aria-busy={checking}
    >
      {stale && (
        <div className="notice stale" role="alert">
          <p>
            <strong>These seats haven’t been rechecked.</strong> {stale}
          </p>
          <p>Last successful check: {answer.at.toLocaleTimeString("en-GB")} on your device.</p>
        </div>
      )}
      {dirty && !stale && (
        <div className="notice" role="status">
          <p>
            You’ve changed your trip. This answer is for the details you checked before.{" "}
            <a href="#trip-form">Check both walks</a> to update it.
          </p>
        </div>
      )}

      <div className="verdict">
        <StatusIcon kind={current ? ICONS[plan.status] : "unknown"} />
        <div>
          {cause && <p className="cause">{cause}</p>}
          <h2 id="result-title" ref={heading} tabIndex={-1}>
            {!current && <span className="previous">Previous answer: </span>}
            {headline(plan)}
          </h2>
          {explanation(plan).map((sentence) => (
            <p key={sentence}>{sentence}</p>
          ))}
        </div>
      </div>

      <div className="actions no-print">
        {offerEarlier && (
          <button
            type="button"
            className="button primary"
            disabled={overlaps || checking}
            onClick={() => onAmend({ back: EARLIER }, "With an earlier walk home:")}
          >
            Try {range(EARLIER)}
          </button>
        )}
        {offerRestore && (
          <button
            type="button"
            className="button tertiary"
            disabled={checking || plan.coverage.out[1] > original[0]}
            onClick={() => onAmend({ back: original }, "With the original walk home:")}
          >
            Restore {range(original)}
          </button>
        )}
        <button
          type="button"
          className="button tertiary"
          aria-disabled={checking}
          onClick={() => !checking && onCheckAgain()}
        >
          {checking ? "Checking…" : "Check again"}
        </button>
        <button type="button" className="button ghost" onClick={() => window.print()}>
          Print
        </button>
      </div>
      {offerEarlier && overlaps && (
        <p className="hint no-print">
          {range(EARLIER)} would start before your walk there ends.
        </p>
      )}

      <div className="legs">
        <LegView title="There" direction="there" leg={plan.out} plan={plan}
          window={plan.coverage.out} scale={scale} />
        <LegView title="Home" direction="home" leg={plan.back} plan={plan}
          window={plan.coverage.back} scale={scale} />
      </div>
      <p className="hint key">
        Bars are to scale. The upright line marks your {metres(plan.max_gap_m)} preference.
      </p>

      {plan.total_m !== null && (
        <dl className="totals">
          <div>
            <dt>Both walks</dt>
            <dd>{metres(plan.total_m)}</dd>
          </div>
          <div>
            <dt>Your total limit</dt>
            <dd>{plan.budget_m === null ? "None set" : metres(plan.budget_m)}</dd>
          </div>
          <div>
            <dt>Your longest walk between seats</dt>
            <dd>{metres(plan.max_gap_m)}</dd>
          </div>
        </dl>
      )}

      {(seats.size > 0 || form.skip.length > 0) && (
        <section className="stops" aria-labelledby="stops-title">
          <h3 id="stops-title">Places on this plan</h3>
          {[...seats.values()].map((seat) => (
            <StopDetails
              key={seat.stop}
              seat={seat}
              plan={plan}
              busy={checking}
              onSkip={() =>
                onAmend(
                  { skip: [...form.skip, seat.stop].sort() },
                  `After skipping ${seat.label}:`,
                )
              }
            />
          ))}
          {form.skip.map((id) => (
            <div className="skipped" key={id}>
              <p>
                <strong>{name(id)}</strong> is skipped on both walks.
              </p>
              <button
                type="button"
                className="button tertiary no-print"
                disabled={checking}
                onClick={() =>
                  onAmend(
                    { skip: form.skip.filter((other) => other !== id) },
                    `After using ${name(id) === "Previously skipped place" ? "a skipped place" : name(id)} again:`,
                  )
                }
              >
                Use this place again
                <span className="visually-hidden"> {name(id)}</span>
              </button>
            </div>
          ))}
          {seats.size > 0 && <p>A seat may already be in use.</p>}
        </section>
      )}

      <p className="hint freshness">
        Rechecked at {answer.at.toLocaleTimeString("en-GB")} on your device. The example’s own clock
        stays at {clock(plan.checked_at.slice(11, 16))}, India time.
      </p>
      <p className="to-form no-print">
        <a href="#trip-form">Back to your trip details</a>
      </p>

      <div className="print-only">
        <h3>What was checked</h3>
        <p>
          {longDate(plan.coverage.date)}, {plan.zone} time. Walk there {range(plan.coverage.out)}.
          Walk home {range(plan.coverage.back)}. {form.avoidStairs ? "Avoids" : "Allows"} stairs.
          Places skipped: {form.skip.length ? form.skip.map(name).join(", ") : "none"}.
        </p>
        <p>
          Fictional example. {current ? "" : "This answer is out of date. "}Seats can be withdrawn
          at any time. Check again before you leave.
        </p>
      </div>
    </section>
  );
}

function LegView(props: {
  title: string;
  direction: string;
  leg: Leg | null;
  plan: Plan;
  window: Pair;
  scale: number;
}) {
  const { title, direction, leg, plan, window: times, scale } = props;
  if (!leg) {
    return (
      <section className="leg">
        <h3>{title}</h3>
        <p className="leg-meta">{range(times)}</p>
        <p>No checked path {direction} for these choices.</p>
      </section>
    );
  }
  const label = (id: string) => plan.labels[id] ?? id;
  const position = (value: number) => `${(value / scale) * 100}%`;
  return (
    <section className="leg">
      <h3>{title}</h3>
      <p className="leg-meta">
        {range(times)} · {metres(leg.total_m)} total · longest stretch {metres(leg.max_gap_m)}
      </p>
      <ol>
        {leg.stretches.map(([from, to, length], index) => {
          const over = length - plan.max_gap_m;
          const last = index === leg.stretches.length - 1;
          return (
            
              <li key={from + to} className={over > 0 ? "stretch over" : "stretch"}>
                <p className="stretch-line">
                  <span>
                    {label(from)} <span aria-hidden="true">→</span>
                    <span className="visually-hidden">to</span> {label(to)}
                  </span>
                  <strong>{metres(length)}</strong>
                </p>
                <div className="bar" aria-hidden="true">
                  <span className="within" style={{ width: position(Math.min(length, plan.max_gap_m)) }} />
                  {over > 0 && (
                    <span className="beyond" style={{ left: position(plan.max_gap_m), width: position(over) }} />
                  )}
                  <span className="limit" style={{ left: position(plan.max_gap_m) }} />
                </div>
                {over > 0 && <p className="over-text">{metres(over)} over your preference</p>}
                {!last && (
                  <p className="break">
                    <span className="seat-mark" aria-hidden="true" />
                    Seated break at {label(to)}
                  </p>
                )}
              </li>
            
          );
        })}
      </ol>
    </section>
  );
}
