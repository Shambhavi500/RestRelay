import { useId, useState } from "react";
import { clock, longDate } from "./format";
import type { Plan, Seat } from "./types";

export function StopDetails(props: {
  seat: Seat;
  plan: Plan;
  busy: boolean;
  onSkip: () => void;
}) {
  const { seat, plan, busy, onSkip } = props;
  const [open, setOpen] = useState(false);
  const id = useId();
  const both = [plan.out, plan.back].every((leg) => leg?.used.some((u) => u.stop === seat.stop));
  const onHome = plan.back?.used.some((u) => u.stop === seat.stop);
  const facts: [string, string][] = [
    ["Used on", both ? "Both walks" : onHome ? "The walk home" : "The walk there"],
    ["Seat offered", `${longDate(plan.coverage.date)}, ${clock(seat.start)} to ${clock(seat.end)}`],
    ["Confirmation valid until", clock(seat.expires)],
    ["Cost", "Free to use, no purchase needed"],
    ["How we know", seat.basis],
    ["Last checked", `${clock(plan.checked_at.slice(11, 16))}, on the example’s clock`],
    ...(plan.status === "fits"
      ? ([
          [
            "Does the plan rely on it?",
            plan.depends_on.includes(seat.stop)
              ? "Yes. Without this seat, no checked option fits your limits."
              : "No. Another checked option still fits your limits.",
          ],
        ] as [string, string][])
      : []),
  ];
  return (
    <div className="stop">
      <button
        type="button"
        className="disclosure"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <span>{seat.label} seat details</span>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 6l5 5 5-5" />
        </svg>
      </button>
      <div id={id} className="stop-body" hidden={!open}>
        <dl>
          {facts.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          className="button tertiary no-print"
          disabled={busy}
          onClick={onSkip}
        >
          Skip this place<span className="visually-hidden"> {seat.label}</span>
        </button>
      </div>
    </div>
  );
}
