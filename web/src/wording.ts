import { list, metres, plain } from "./format";
import type { Plan } from "./types";

export function headline(plan: Plan): string {
  switch (plan.status) {
    case "fits":
      return "Yes, you can sit down often enough on both walks.";
    case "over_budget":
      return "This trip is longer than your total limit.";
    case "over_gap": {
      const [there, home] = [plan.out?.excess_m ?? 0, plan.back?.excess_m ?? 0];
      if (there && home) return "Both walks have a long stretch with no seat.";
      return `The walk ${there ? "there" : "home"} has a long stretch with no seat.`;
    }
    case "unknown_turnaround":
      return "We can’t be sure you can sit down when you get there.";
    case "no_checked_path":
      return "We don’t have a checked path for this trip.";
  }
}

/** The figure that matters most, in a sentence. */
export function mainPoint(plan: Plan): string {
  const longest = Math.max(plan.out?.max_gap_m ?? 0, plan.back?.max_gap_m ?? 0);
  switch (plan.status) {
    case "fits":
      return `The most you will walk without a seat is ${metres(longest)}.`;
    case "over_gap":
      return `You would walk ${metres(longest)} without a seat. You asked for no more than ${metres(plan.max_gap_m)}.`;
    case "over_budget":
      return `It is ${metres(plan.budget_excess_m ?? 0)} over the limit you set for both walks.`;
    default:
      return plain(plan.reason);
  }
}

/** Why it happened, without repeating the distances shown beside it. */
export function why(plan: Plan): string[] {
  const sentences: string[] = [];
  if (plan.status === "over_gap") {
    sentences.push(
      ...(plan.reason.match(/[^.]+\./g) ?? [])
        .map((sentence) => sentence.trim())
        .filter((sentence) => !/ has a \d+ m stretch/.test(sentence)),
    );
  }
  if (plan.status === "over_budget") sentences.push(plan.reason);
  if (plan.status === "fits" && plan.depends_on.length) {
    const names = list(plan.depends_on.map((id) => `the ${(plan.labels[id] ?? "").toLowerCase()}`));
    sentences.push(
      plan.depends_on.length > 1
        ? `You need the seats at ${names}. Check again just before you go.`
        : `You need the seat at ${names}. Check again just before you go.`,
    );
  }
  return [...sentences, ...plan.notes].map(plain);
}
