import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure, api } from "./api";
import { onRecheck } from "./destinations";
import type { Plan, Suggestion, Trip } from "./types";
import { headline } from "./wording";

const CANT_RECHECK = "We couldn’t check these seats again just now.";

export type Answer = { key: string; plan: Plan; options: Suggestion[]; at: Date };
type Kind = "asked" | "background";

/** Asks for the answer, keeps it fresh and never lets an old reply win. */
export function useAnswer(graphId: string, date: string, trip: Trip) {
  const key = JSON.stringify([graphId, date, trip]);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [checking, setChecking] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const latest = useRef({ key, answer });
  latest.current.key = key;
  const sequence = useRef(0);
  const inFlight = useRef<AbortController | null>(null);

  const check = useCallback(async (kind: Kind) => {
    if (kind === "background" && inFlight.current) return;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    const id = ++sequence.current;
    const asked = latest.current.key;
    const [graph_id, date, trip] = JSON.parse(asked) as [string, string, Trip];
    if (kind === "asked") setChecking(true);
    try {
      const request = { graph_id, date, trip };
      const plan = await api.plan(request, controller.signal);
      const options =
        plan.status === "fits"
          ? []
          : await api.suggest(request, controller.signal).catch(() => []);
      if (id !== sequence.current) return;
      const previous = latest.current.answer;
      const next = { key: asked, plan, options, at: new Date() };
      latest.current.answer = next;
      setAnswer(next);
      setFailure(null);
      const changed = previous?.key === asked && headline(previous.plan) !== headline(plan);
      setAnnouncement(changed ? `Your answer has changed. ${headline(plan)}` : "");
    } catch (error) {
      if (id !== sequence.current) return;
      const known = latest.current.answer?.key === asked;
      const message = error instanceof ApiFailure ? error.message : "Something went wrong.";
      setFailure(known ? CANT_RECHECK : message);
    } finally {
      if (id === sequence.current) {
        inFlight.current = null;
        setChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    void check("asked");
    return () => {
      // Leaving the page, or a changed trip, makes the pending reply worthless.
      sequence.current++;
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [check, key]);

  const interval = answer?.plan.recheck_after_s ?? 30;
  useEffect(() => {
    const again = () => void check("background");
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") again();
    }, interval * 1000);
    const offline = () => setFailure(CANT_RECHECK);
    window.addEventListener("offline", offline);
    const stop = onRecheck(again);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("offline", offline);
      stop();
    };
  }, [check, interval]);

  return {
    answer: answer?.key === key ? answer : null,
    checking,
    failure,
    announcement,
    checkAgain: () => void check("asked"),
  };
}
