import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { App } from "./App";
import type { Plan, Scenario } from "./types";

const scenario: Scenario = {
  graph_id: "pharmacy",
  mode: "simulation",
  epoch: "e1",
  revision: 1,
  zone: "Asia/Kolkata",
  date: "2026-12-24",
  from: [{ id: "G", label: "Gate" }],
  to: [{ id: "P", label: "Pharmacy" }],
  places: [{ id: "B", label: "Bakery" }],
  default_trip: {
    from: "G",
    to: "P",
    out: ["10:00", "10:15"],
    back: ["11:30", "11:45"],
    max_gap_m: 140,
    budget_m: null,
    avoid_stairs: true,
    skip_stops: [],
  },
};

const leg = (from: string, to: string, metres: number, limit: number) => ({
  path: [from, to],
  total_m: metres,
  max_gap_m: metres,
  excess_m: Math.max(0, metres - limit),
  direct_m: metres,
  stretches: [[from, to, metres]] as [string, string, number][],
  used: [],
});

function answer(limit: number, change: Partial<Plan> = {}): Plan {
  const over = Math.max(0, 220 - limit);
  return {
    graph_id: "pharmacy",
    epoch: "e1",
    revision: 1,
    zone: "Asia/Kolkata",
    checked_at: "2026-12-24T09:45:00+05:30",
    coverage: { date: "2026-12-24", out: ["10:00", "10:15"], back: ["11:30", "11:45"] },
    recheck_after_s: 30,
    status: over ? "over_gap" : "fits",
    max_gap_m: limit,
    budget_m: null,
    total_m: 440,
    excess_m: over,
    budget_excess_m: 0,
    minimum_budget_shortfall_m: 0,
    depends_on: [],
    reason_code: "test",
    reason: `Reason for ${limit}.`,
    notes: [],
    labels: { G: "Gate", P: "Pharmacy" },
    out: leg("G", "P", 220, limit),
    back: leg("P", "G", 220, limit),
    ...change,
  };
}

type Pending = { limit: number; reply: (body: unknown, status?: number) => void; fail: () => void };
let plans: Pending[];

beforeEach(() => {
  plans = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string, init: RequestInit) => {
      if (path === "/scenario") return Promise.resolve(Response.json(scenario));
      return new Promise<Response>((resolve, reject) => {
        plans.push({
          limit: JSON.parse(String(init.body)).trip.max_gap_m,
          reply: (body, status = 200) => resolve(Response.json(body, { status })),
          fail: () => reject(new TypeError("network")),
        });
      });
    }),
  );
});

/** Accessible names keep the no-break space before a unit. */
const named = (text: string) => (name: string) => name.replace(/\s/g, " ") === text;

async function start() {
  render(
    <StrictMode>
      <App path="/" />
    </StrictMode>,
  );
  await waitFor(() => expect(plans).toHaveLength(1));
  await act(async () => plans[0]!.reply(answer(140)));
  await screen.findByRole("heading", { name: named("Both walks are 80 m over your preference.") });
}

async function submit(limit: string) {
  const user = userEvent.setup();
  const input = screen.getByLabelText("Longest walk between seats");
  await user.clear(input);
  await user.type(input, `${limit}{Enter}`);
}

test("asks for the first answer once, even with doubled development effects", async () => {
  await start();
  expect(plans).toHaveLength(1);
});

test("U01 only the newest answer is ever shown", async () => {
  await start();
  await submit("220");
  // The submit control ignores repeats while busy, so amend through a new recheck.
  await waitFor(() => expect(plans).toHaveLength(2));
  await act(async () => plans[1]!.reply(answer(220)));
  await screen.findByRole("heading", { name: named("Both walks fit your 220 m preference.") });

  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Check again" }));
  await waitFor(() => expect(plans).toHaveLength(3));
  await user.click(screen.getByRole("button", { name: "Checking…" }));
  expect(plans).toHaveLength(3);
  await act(async () => plans[2]!.fail());
  // The old fit is now marked as previous, never as current.
  expect(await screen.findByText("These seats haven’t been rechecked.")).toBeVisible();
  expect(screen.getByRole("heading", { level: 2, name: /^Previous answer:\s*Both walks fit/ }))
    .toBeVisible();
});

test("U01 a background check that finishes late cannot replace a newer answer", async () => {
  await start();
  act(() => void window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(plans).toHaveLength(2));
  await submit("220");
  await waitFor(() => expect(plans).toHaveLength(3));
  await act(async () => plans[2]!.reply(answer(220)));
  await screen.findByRole("heading", { name: named("Both walks fit your 220 m preference.") });
  await act(async () => plans[1]!.reply(answer(140)));
  expect(screen.getByRole("heading", { name: named("Both walks fit your 220 m preference.") }))
    .toBeVisible();
});

test("rechecks every 30 seconds while visible", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await start();
    await act(async () => vi.advanceTimersByTime(30_000));
    await waitFor(() => expect(plans).toHaveLength(2));
  } finally {
    vi.useRealTimers();
  }
});

test("missing paths and unknown rests never show a distance", async () => {
  await start();
  await submit("150");
  await waitFor(() => expect(plans).toHaveLength(2));
  const reason = "We don’t have a checked path home for these choices.";
  await act(async () =>
    plans[1]!.reply(
      answer(150, {
        status: "no_checked_path",
        reason,
        back: null,
        total_m: null,
        excess_m: null,
      }),
    ),
  );
  await screen.findByRole("heading", { name: reason });
  expect(screen.getByText("No checked path home for these choices.")).toBeVisible();
  expect(screen.queryByText("Both walks")).toBeNull();
  expect(document.body.textContent).not.toMatch(/\b0\sm\b/);
});
