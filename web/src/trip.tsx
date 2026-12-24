import { type ReactNode, createContext, useCallback, useContext, useState } from "react";
import { fromMinutes, later, toMinutes } from "./format";
import type { Destination, Trip } from "./types";

/** The answers so far. Empty until each question is answered. */
export type Answers = {
  where: string | null;
  distance: number | null;
  stairs: "yes" | "no" | null;
  leave: string | null;
  length: number | null;
  home: string | null;
  /** Optional limit for both walks together. */
  limit: number | null;
  skip: string[];
  /** Times before a suggestion was taken, so it can be undone. */
  before: { leave: string; home: string } | null;
};

export const QUESTIONS = ["where", "distance", "stairs", "leave", "length", "home"] as const;
export type Question = (typeof QUESTIONS)[number];

const EMPTY: Answers = {
  where: null,
  distance: null,
  stairs: null,
  leave: null,
  length: null,
  home: null,
  limit: null,
  skip: [],
  before: null,
};

/** Kept for this browser tab only, so refreshing the page loses nothing. */
const KEY = "restrelay-trip";

function saved(): Answers {
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(KEY) ?? "{}") };
  } catch {
    return EMPTY;
  }
}

type Value = {
  answers: Answers;
  change: (part: Partial<Answers>) => Answers;
  startAgain: () => void;
};

const Context = createContext<Value | null>(null);

export function TripProvider({ children }: { children: ReactNode }) {
  const [answers, setAnswers] = useState(saved);
  const keep = useCallback((next: Answers) => {
    setAnswers(next);
    try {
      if (next === EMPTY) sessionStorage.removeItem(KEY);
      else sessionStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage can be blocked. The answers still last until the page closes.
    }
  }, []);
  const change = (part: Partial<Answers>) => {
    const next = tidy({ ...answers, ...part });
    keep(next);
    return next;
  };
  return (
    <Context value={{ answers, change, startAgain: () => keep(EMPTY) }}>{children}</Context>
  );
}

export function useTrip(): Value {
  const value = useContext(Context);
  if (!value) throw new Error("useTrip needs its provider");
  return value;
}

/** A walk home that would start too early has to be asked about again. */
function tidy(answers: Answers): Answers {
  const { leave, length, home } = answers;
  const tooEarly = leave && length && home && toMinutes(home) < toMinutes(leave) + length;
  return tooEarly ? { ...answers, home: null } : answers;
}

export const firstUnanswered = (answers: Answers): Question | null =>
  QUESTIONS.find((question) => answers[question] === null) ?? null;

export function toTrip(answers: Answers, destination: Destination): Trip | null {
  const { distance, stairs, leave, length, home } = answers;
  if (!distance || !stairs || !leave || !length || !home) return null;
  return {
    from: destination.from.id,
    to: destination.to.id,
    out: [leave, later(leave, length)],
    back: [home, later(home, length)],
    max_gap_m: distance,
    budget_m: answers.limit,
    avoid_stairs: stairs === "no",
    skip_stops: answers.skip,
  };
}

export function exampleAnswers(destination: Destination): Answers {
  const trip = destination.default_trip;
  return {
    ...EMPTY,
    where: destination.graph_id,
    distance: trip.max_gap_m,
    stairs: trip.avoid_stairs ? "no" : "yes",
    leave: trip.out[0],
    length: toMinutes(trip.out[1]) - toMinutes(trip.out[0]),
    home: trip.back[0],
    limit: trip.budget_m,
  };
}

const halfHours = (from: number, to: number) =>
  Array.from({ length: Math.floor((to - from) / 30) + 1 }, (_, i) => fromMinutes(from + i * 30));

const withCurrent = (times: string[], current: string | null) =>
  current && !times.includes(current) ? [...times, current].sort() : times;

export const leaveTimes = (answers: Answers) => withCurrent(halfHours(600, 930), answers.leave);

/** Half hours from a quarter of an hour after arriving. */
export function homeTimes(answers: Answers): string[] {
  if (!answers.leave || !answers.length) return [];
  const arrive = toMinutes(answers.leave) + answers.length;
  return withCurrent(halfHours(Math.ceil((arrive + 15) / 30) * 30, 1050), answers.home);
}
