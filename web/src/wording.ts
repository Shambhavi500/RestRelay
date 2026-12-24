import { list, metres, unbroken } from "./format";
import type { Leg, Plan } from "./types";

export function headline(plan: Plan): string {
  switch (plan.status) {
    case "fits":
      return `Both walks fit your ${metres(plan.max_gap_m)} preference.`;
    case "over_budget":
      return `This trip is ${metres(plan.budget_excess_m ?? 0)} over your total limit.`;
    case "over_gap": {
      const [out, back] = [plan.out?.excess_m ?? 0, plan.back?.excess_m ?? 0];
      if (out && back) {
        return out === back
          ? `Both walks are ${metres(out)} over your preference.`
          : `The walk there is ${metres(out)} over your preference, and the walk home is ${metres(back)} over.`;
      }
      return out
        ? `The walk there is ${metres(out)} over your preference.`
        : `The walk home is ${metres(back)} over your preference.`;
    }
    // These two are complete sentences already.
    case "unknown_turnaround":
    case "no_checked_path":
      return unbroken(plan.reason);
  }
}

/** Sentences under the headline. */
export function explanation(plan: Plan): string[] {
  const sentences: string[] = [];
  if (plan.status === "over_gap") {
    sentences.push(`You chose up to ${metres(plan.max_gap_m)} between seats. ${plan.reason}`);
  }
  if (plan.status === "over_budget") sentences.push(plan.reason);
  if (plan.status === "fits") {
    const detours = [detour("walk there", plan.out), detour("return", plan.back)].filter(Boolean);
    const longest = Math.max(plan.out?.max_gap_m ?? 0, plan.back?.max_gap_m ?? 0);
    sentences.push([...detours, `Your longest stretch is ${metres(longest)}.`].join(" "));
    const essential = plan.depends_on.map((id) => plan.labels[id] ?? "one place");
    if (essential.length) {
      sentences.push(
        `This plan relies on the seat${essential.length > 1 ? "s" : ""} at ${list(essential)}. ${
          essential.length > 1 ? "If either is withdrawn" : "If it is withdrawn"
        }, these walks no longer fit.`,
      );
    }
  }
  return [...sentences, ...plan.notes].map(unbroken);
}

function detour(name: string, leg: Leg | null): string | null {
  if (!leg || leg.direct_m === null || leg.total_m <= leg.direct_m) return null;
  return `The ${name} is ${metres(leg.total_m - leg.direct_m)} longer than the direct walk.`;
}
