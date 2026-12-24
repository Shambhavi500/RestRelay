import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { clock, longDate } from "./format";
import { TripResult } from "./TripResult";
import type { FieldError, Form, Pair } from "./types";
import { sameForm, usePlan } from "./usePlan";
import { headline } from "./wording";

const FIELD_IDS: Record<string, string> = {
  date: "date",
  "trip.from": "from",
  "trip.to": "to",
  "trip.out[0]": "out-start",
  "trip.out[1]": "out-end",
  "trip.back[0]": "back-start",
  "trip.back[1]": "back-end",
  "trip.max_gap_m": "max-gap",
  "trip.budget_m": "budget",
};
const fieldId = (path: string) =>
  FIELD_IDS[path] ?? (path.startsWith("trip.skip_stops") ? "skip-group" : "trip-form");

export function PlanTrip() {
  const plan = usePlan();
  const { scenario, form, errors } = plan;
  const summary = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (errors.length) summary.current?.focus();
  }, [errors]);

  const intro = (
    <div className="intro">
      <h1>Plan the walk home, too.</h1>
      <p>
        A seat you rest on going out may not be offered when you come back. RestRelay checks the
        whole of both walking times.
      </p>
    </div>
  );

  if (!scenario || !form) {
    return (
      <div className="wrap">
        {intro}
        {plan.loadError ? (
          <div className="notice error" role="alert">
            <p>
              <strong>We couldn’t load the example trip.</strong> {plan.loadError}
            </p>
            <button type="button" className="button primary" onClick={() => void plan.load()}>
              Try again
            </button>
          </div>
        ) : (
          <p role="status">Loading the example trip…</p>
        )}
      </div>
    );
  }

  const set = (change: Partial<Form>) => plan.setForm({ ...form, ...change });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!plan.checking) plan.submit(form);
  };
  const errorFor = (id: string) => errors.find((error) => fieldId(error.path) === id);
  // A withdrawn place keeps its exclusion but loses its name.
  const skippable = [
    ...scenario.places,
    ...form.skip
      .filter((id) => !scenario.places.some((place) => place.id === id))
      .map((id) => ({ id, label: "Previously skipped place" })),
  ];
  const toggleSkip = (id: string) =>
    set({
      skip: form.skip.includes(id)
        ? form.skip.filter((other) => other !== id)
        : [...form.skip, id].sort(),
    });
  const dirty = plan.answer !== null && !sameForm(plan.answer.form, form);

  return (
    <div className="wrap">
      {intro}
      {plan.answer && !plan.stale && !dirty && (
        <p className="jump">
          <a href="#result-title">{headline(plan.answer.plan)} See both walks</a>
        </p>
      )}
      <div className="planner">
        <form
          id="trip-form"
          className="trip-form"
          onSubmit={submit}
          noValidate
          aria-labelledby="trip-title"
        >
          <h2 id="trip-title">Your trip</h2>
          {errors.length > 0 && (
            <div className="notice error" ref={summary} tabIndex={-1} role="alert">
              <p>
                <strong>Check these details</strong>
              </p>
              <ul>
                {errors.map((error) => (
                  <li key={error.path + error.code}>
                    <a
                      href={`#${fieldId(error.path)}`}
                      onClick={(event) => {
                        event.preventDefault();
                        document.getElementById(fieldId(error.path))?.focus();
                      }}
                    >
                      {error.message}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pair">
            <Field id="from" label="Start" error={errorFor("from")}>
              <select id="from" value={form.from} onChange={(e) => set({ from: e.target.value })}>
                {scenario.from.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="to" label="Destination" error={errorFor("to")}>
              <select id="to" value={form.to} onChange={(e) => set({ to: e.target.value })}>
                {scenario.to.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field
            id="date"
            label="Date"
            hint="This example covers one trip on one day."
            error={errorFor("date")}
          >
            <select
              id="date"
              value={form.date}
              aria-describedby="date-hint"
              onChange={(e) => set({ date: e.target.value })}
            >
              <option value={scenario.date}>{longDate(scenario.date)}</option>
            </select>
          </Field>

          <Times
            name="out"
            legend="Walk there"
            hint="Include time for any stops."
            value={form.out}
            errors={[errorFor("out-start"), errorFor("out-end")]}
            onChange={(out) => set({ out })}
          />
          <Times
            name="back"
            legend="Walk home"
            value={form.back}
            errors={[errorFor("back-start"), errorFor("back-end")]}
            onChange={(back) => set({ back })}
          />

          <Field
            id="max-gap"
            label="Longest walk between seats"
            hint="How far would you like to walk before a seated break?"
            error={errorFor("max-gap")}
          >
            <Metres id="max-gap" value={form.maxGap} error={errorFor("max-gap")}
              onChange={(maxGap) => set({ maxGap })} />
          </Field>
          <Field
            id="budget"
            label="Total walking limit (optional)"
            hint="For both walks together. Leave empty for no limit."
            error={errorFor("budget")}
          >
            <Metres id="budget" value={form.budget} error={errorFor("budget")}
              onChange={(budget) => set({ budget })} />
          </Field>

          <label className="check">
            <input
              type="checkbox"
              checked={form.avoidStairs}
              onChange={(e) => set({ avoidStairs: e.target.checked })}
            />
            <span>Avoid stairs</span>
          </label>

          <fieldset id="skip-group" tabIndex={-1}>
            <legend>Places to skip</legend>
            <p className="hint">You can still walk past a skipped place. Its seat won’t count.</p>
            {skippable.map((place) => (
              <label className="check" key={place.id}>
                <input
                  type="checkbox"
                  checked={form.skip.includes(place.id)}
                  onChange={() => toggleSkip(place.id)}
                />
                <span>{place.label}</span>
              </label>
            ))}
            {errorFor("skip-group") && (
              <p className="field-error">{errorFor("skip-group")?.message}</p>
            )}
          </fieldset>

          <button
            type="submit"
            className="button primary wide"
            aria-disabled={plan.checking}
          >
            {plan.checking ? "Checking both walks…" : "Check both walks"}
          </button>
        </form>

        <TripResult
          answer={plan.answer}
          scenario={scenario}
          checking={plan.checking}
          stale={plan.stale}
          dirty={dirty}
          answered={plan.answered}
          onCheckAgain={plan.checkAgain}
          onAmend={plan.amend}
        />
      </div>
      <p className="visually-hidden" role="status">
        {plan.announcement}
      </p>
    </div>
  );
}

function Field(props: {
  id: string;
  label: string;
  hint?: string;
  error?: FieldError;
  children: ReactNode;
}) {
  const { id, label, hint, error, children } = props;
  return (
    <div className={error ? "field invalid" : "field"}>
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error.message}
        </p>
      )}
    </div>
  );
}

function Metres(props: {
  id: string;
  value: string;
  error?: FieldError;
  onChange: (value: string) => void;
}) {
  const { id, value, error, onChange } = props;
  return (
    <div className="with-unit">
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint ${id}-unit${error ? ` ${id}-error` : ""}`}
        onChange={(e) => onChange(e.target.value)}
      />
      <span id={`${id}-unit`}>metres</span>
    </div>
  );
}

function Times(props: {
  name: string;
  legend: string;
  hint?: string;
  value: Pair;
  errors: [FieldError | undefined, FieldError | undefined];
  onChange: (value: Pair) => void;
}) {
  const { name, legend, hint, value, errors, onChange } = props;
  const [start, end] = value;
  return (
    <fieldset>
      <legend>{legend}</legend>
      {hint && (
        <p className="hint" id={`${name}-hint`}>
          {hint}
        </p>
      )}
      <div className="pair">
        {(["start", "end"] as const).map((part, index) => {
          const id = `${name}-${part}`;
          const error = errors[index];
          return (
            <div className={error ? "field invalid" : "field"} key={part}>
              <label htmlFor={id}>
                {part === "start" ? "From" : "Until"}
                <span className="visually-hidden"> {legend.toLowerCase()}</span>
              </label>
              <input
                id={id}
                type="time"
                value={value[index]}
                aria-invalid={error ? true : undefined}
                aria-describedby={
                  [hint && `${name}-hint`, error && `${id}-error`].filter(Boolean).join(" ") ||
                  undefined
                }
                onChange={(e) =>
                  onChange(part === "start" ? [e.target.value, end] : [start, e.target.value])
                }
              />
              {error && (
                <p className="field-error" id={`${id}-error`}>
                  {error.message}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {start && end && start < end && (
        <p className="visually-hidden">
          {clock(start)} to {clock(end)}
        </p>
      )}
    </fieldset>
  );
}
