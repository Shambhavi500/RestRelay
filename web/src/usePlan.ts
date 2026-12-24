import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure, api } from "./api";
import { headline } from "./wording";
import type { FieldError, Form, Pair, Plan, Scenario } from "./types";

const STALE =
  "We couldn’t recheck these seats. Check again before relying on this plan.";

/** One answered check: the exact inputs, the answer and when it arrived. */
export type Answer = { form: Form; plan: Plan; at: Date; cause: string | null };

type Kind = "initial" | "explicit" | "background";

export function initialForm(scenario: Scenario): Form {
  const trip = scenario.default_trip;
  return {
    from: trip.from,
    to: trip.to,
    date: scenario.date,
    out: trip.out,
    back: trip.back,
    maxGap: String(trip.max_gap_m),
    budget: trip.budget_m === null ? "" : String(trip.budget_m),
    avoidStairs: trip.avoid_stairs,
    skip: trip.skip_stops,
  };
}

export const sameForm = (a: Form, b: Form) => JSON.stringify(a) === JSON.stringify(b);

export function usePlan() {
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [checking, setChecking] = useState(false);
  const [stale, setStale] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [announcement, setAnnouncement] = useState("");
  /** Rises after each explicit check so the view can move focus once. */
  const [answered, setAnswered] = useState(0);

  const sequence = useRef(0);
  const inFlight = useRef<{ controller: AbortController; kind: Kind } | null>(null);
  const again = useRef(false);
  const latest = useRef<{ scenario: Scenario | null; answer: Answer | null }>({
    scenario: null,
    answer: null,
  });

  const keepScenario = useCallback((next: Scenario) => {
    latest.current.scenario = next;
    setScenario(next);
  }, []);

  const check = useCallback(
    async (next: Form, kind: Kind, cause: string | null = null) => {
      const known = latest.current.scenario;
      if (!known) return;
      if (kind === "background" && inFlight.current) {
        again.current = true;
        return;
      }
      inFlight.current?.controller.abort();
      const controller = new AbortController();
      const id = ++sequence.current;
      inFlight.current = { controller, kind };
      if (kind !== "background") {
        setChecking(true);
        setErrors([]);
      }
      try {
        const plan = await api.plan(known.graph_id, next, controller.signal);
        if (id !== sequence.current) return;
        const previous = latest.current.answer;
        // A changed record may have withdrawn the place that the cause names.
        const unchanged =
          previous?.plan.revision === plan.revision && previous.plan.epoch === plan.epoch;
        const nextAnswer = {
          form: next,
          plan,
          at: new Date(),
          cause: unchanged ? (kind === "background" ? previous.cause : cause) : null,
        };
        latest.current.answer = nextAnswer;
        setAnswer(nextAnswer);
        setStale(null);
        if (kind === "explicit") setAnswered((count) => count + 1);
        if (kind === "background" && previous && previous.plan.reason !== plan.reason) {
          setAnnouncement(`This plan changed. ${headline(plan)} ${plan.reason}`);
        }
        if (plan.epoch !== known.epoch || plan.revision !== known.revision) {
          api.scenario().then(keepScenario, () => undefined);
        }
      } catch (error) {
        if (id !== sequence.current) return;
        const failure =
          error instanceof ApiFailure ? error : new ApiFailure(0, "Something went wrong.");
        if (kind === "explicit" && failure.status === 422) {
          setErrors(
            failure.fields.length
              ? failure.fields
              : [{ path: "", code: failure.code, message: failure.message }],
          );
        } else {
          setStale(latest.current.answer ? STALE : failure.message);
          if (kind === "explicit") setAnswered((count) => count + 1);
        }
      } finally {
        if (id === sequence.current) {
          inFlight.current = null;
          setChecking(false);
          if (again.current) {
            again.current = false;
            const current = latest.current.answer;
            if (current) void check(current.form, "background");
          }
        }
      }
    },
    [keepScenario],
  );

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const loaded = await api.scenario();
      keepScenario(loaded);
      const first = initialForm(loaded);
      setForm(first);
      await check(first, "initial");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Something went wrong.");
    }
  }, [check, keepScenario]);

  // Development rendering runs effects twice; load only once.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const recheck = useCallback(() => {
    const current = latest.current.answer;
    if (current) void check(current.form, "background");
  }, [check]);

  const interval = answer?.plan.recheck_after_s ?? 30;
  useEffect(() => {
    const ifVisible = () => {
      if (document.visibilityState === "visible") recheck();
    };
    const offline = () => {
      if (latest.current.answer) setStale(STALE);
    };
    const timer = window.setInterval(ifVisible, interval * 1000);
    window.addEventListener("focus", ifVisible);
    window.addEventListener("online", ifVisible);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", ifVisible);
    // A hint only. Other devices rely on the timer and focus checks.
    const channel = "BroadcastChannel" in window ? new BroadcastChannel("restrelay") : null;
    channel?.addEventListener("message", recheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", ifVisible);
      window.removeEventListener("online", ifVisible);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", ifVisible);
      channel?.close();
    };
  }, [interval, recheck]);

  /** Changes one part of the submitted trip, leaving other edits alone. */
  const amend = useCallback(
    (change: { back?: Pair; skip?: string[] }, cause: string) => {
      const current = latest.current.answer;
      if (!current) return;
      setForm((editing) => editing && { ...editing, ...change });
      void check({ ...current.form, ...change }, "explicit", cause);
    },
    [check],
  );

  return {
    scenario,
    loadError,
    load,
    form,
    setForm,
    answer,
    checking,
    stale,
    errors,
    answered,
    announcement,
    submit: (next: Form) => void check(next, "explicit"),
    checkAgain: () => {
      const current = latest.current.answer;
      if (current) void check(current.form, "explicit", current.cause);
    },
    amend,
  };
}
