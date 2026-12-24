import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { App } from "./App";
import { clock, span } from "./format";
import type { Destination, Plan } from "./types";

const destination: Destination = {
  graph_id: "pharmacy",
  epoch: "e1",
  revision: 1,
  zone: "Asia/Kolkata",
  date: "2026-12-24",
  clock: "2026-12-24T09:45:00+05:30",
  from: { id: "G", label: "Gate" },
  to: { id: "P", label: "Pharmacy" },
  seats: [],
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

type Pending = { reply: (body: unknown, status?: number) => void; fail: () => void };
let plans: Pending[];
let options: unknown[];
let takesMessages: boolean;

const FITS = "Yes, you can sit down often enough on both walks.";
const OVER = "Both walks have a long stretch with no seat.";
const heading = (name: string) => screen.findByRole("heading", { level: 2, name });

beforeEach(() => {
  plans = [];
  options = [];
  takesMessages = true;
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string) => {
      if (path === "/destinations") {
        const body = { mode: "simulation", takes_messages: takesMessages, destinations: [destination] };
        return Promise.resolve(Response.json(body));
      }
      if (path === "/session") {
        const error = { code: "signed_out", message: "Sign in to continue.", fields: [] };
        return Promise.resolve(Response.json({ error }, { status: 401 }));
      }
      if (path === "/suggest") {
        return Promise.resolve(Response.json({ epoch: "e1", revision: 1, options }));
      }
      return new Promise<Response>((resolve, reject) => {
        plans.push({
          reply: (body, status = 200) => resolve(Response.json(body, { status })),
          fail: () => reject(new TypeError("network")),
        });
      });
    }),
  );
});

/** Opens the example, which is waiting for its first answer. */
async function start() {
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Show me an example" }));
  await waitFor(() => expect(plans.length).toBeGreaterThan(0));
}
const newest = () => plans.at(-1)!;

test("times read the way people say them", () => {
  expect(["09:00", "10:30", "12:00", "12:15", "17:00"].map(clock).map((t) => t.replace(/\s/, " ")))
    .toEqual(["9 am", "10:30 am", "12 noon", "12:15 pm", "5 pm"]);
  expect(span(["11:00", "12:00"]).replace(/\u00a0/g, " ")).toBe("11 am to 12 noon");
});

test("U01 only the newest answer is ever shown", async () => {
  options = [{ change: "home", out: ["10:00", "10:15"], back: ["10:30", "10:45"], total_m: 440 }];
  await start();
  await act(async () => newest().reply(answer(140)));
  await heading(OVER);

  // A slow background check is overtaken by a changed trip.
  const before = plans.length;
  act(() => void window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(plans).toHaveLength(before + 1));
  const late = newest();
  await userEvent.click(await screen.findByRole("button", { name: /Walk home at 10:30/ }));
  await waitFor(() => expect(plans).toHaveLength(before + 2));
  await act(async () => newest().reply(answer(220)));
  await heading(FITS);
  await act(async () => late.reply(answer(140)));
  expect(await heading(FITS)).toBeVisible();
});

test("a failed check keeps the old answer but never calls it current", async () => {
  await start();
  await act(async () => newest().reply(answer(220)));
  await heading(FITS);
  await userEvent.click(screen.getByRole("button", { name: "Check again" }));
  await act(async () => newest().fail());
  expect(await screen.findByText("We couldn’t check these seats again just now.")).toBeVisible();
  expect(await heading(`Earlier answer: ${FITS}`)).toBeVisible();
});

test("rechecks every 30 seconds while visible", async () => {
  await start();
  await act(async () => newest().reply(answer(220)));
  await heading(FITS);
  const before = plans.length;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    // Remount so the interval belongs to the fake clock.
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole("link", { name: "Change my answers" }));
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(await screen.findByRole("link", { name: "Check my walks" }));
    await waitFor(() => expect(plans.length).toBeGreaterThan(before));
    await act(async () => newest().reply(answer(220)));
    await heading(FITS);
    const after = plans.length;
    await act(async () => vi.advanceTimersByTime(30_000));
    await waitFor(() => expect(plans).toHaveLength(after + 1));
  } finally {
    vi.useRealTimers();
  }
});

test("a missing path never shows a distance", async () => {
  await start();
  const reason = "We don’t have a checked path home for these choices.";
  await act(async () =>
    newest().reply(
      answer(150, {
        status: "no_checked_path",
        reason,
        back: null,
        total_m: null,
        excess_m: null,
      }),
    ),
  );
  await heading("We don’t have a checked path for this trip.");
  expect(screen.getByText(reason)).toBeVisible();
  expect(screen.getByText("We don’t have a checked path home.")).toBeVisible();
  expect(screen.queryByText(/Both walks together/)).toBeNull();
  expect(document.body.textContent).not.toMatch(/\b0\smetres/);
});

test("a site without a coordinator says so instead of taking a shop’s message", async () => {
  takesMessages = false;
  window.history.replaceState(null, "", "/offer");
  render(<App />);
  expect(await screen.findByText("We can’t take offers here yet.")).toBeVisible();
  expect(screen.queryByRole("radio")).toBeNull();
});

test("nobody is asked for a secret where nobody can sign in", async () => {
  takesMessages = false;
  window.history.replaceState(null, "", "/coordinator");
  render(<App />);
  expect(await screen.findByText("There is no coordinator here yet.")).toBeVisible();
  expect(screen.queryByLabelText("Reviewer secret")).toBeNull();
});
