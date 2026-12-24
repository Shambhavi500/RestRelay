export type Pair = [string, string];
export type Place = { id: string; label: string };

export type Trip = {
  from: string;
  to: string;
  out: Pair;
  back: Pair;
  max_gap_m: number;
  budget_m: number | null;
  avoid_stairs: boolean;
  skip_stops: string[];
};

export type Destination = {
  graph_id: string;
  epoch: string;
  revision: number;
  zone: string;
  date: string;
  clock: string;
  from: Place;
  to: Place;
  seats: Seat[];
  default_trip: Trip;
};

export type Suggestion = { change: "home" | "both"; out: Pair; back: Pair; total_m: number };

export type HostMessage =
  | { kind: "offer"; shop: string; start: string; end: string; free: boolean; may_list: boolean }
  | { kind: "remove"; shop: string };

export type Status =
  | "fits"
  | "over_gap"
  | "over_budget"
  | "unknown_turnaround"
  | "no_checked_path";

export type Seat = {
  stop: string;
  label: string;
  start: string;
  end: string;
  expires: string;
  basis: string;
};

export type Leg = {
  path: string[];
  total_m: number;
  max_gap_m: number;
  excess_m: number;
  direct_m: number | null;
  stretches: [string, string, number][];
  used: Seat[];
};

export type Plan = {
  graph_id: string;
  epoch: string;
  revision: number;
  zone: string;
  checked_at: string;
  coverage: { date: string; out: Pair; back: Pair };
  recheck_after_s: number;
  status: Status;
  max_gap_m: number;
  budget_m: number | null;
  total_m: number | null;
  excess_m: number | null;
  budget_excess_m: number | null;
  minimum_budget_shortfall_m: number | null;
  depends_on: string[];
  reason_code: string;
  reason: string;
  notes: string[];
  labels: Record<string, string>;
  out: Leg | null;
  back: Leg | null;
};

export type FieldError = { path: string; code: string; message: string };

export type DraftMode = "gemini" | "local" | "manual";

export type Session = {
  role: "coordinator";
  csrf_token: string;
  expires_at: string;
  draft_mode: DraftMode;
  model_id: string | null;
};

export type OfferState =
  | "pending"
  | "approved"
  | "held"
  | "rejected"
  | "withdrawn"
  | "disputed";

export type Action = "approve" | "reject" | "hold" | "dispute" | "withdraw" | "reopen";

export type Offer = {
  stop_id: string;
  label: string;
  date: string;
  state: OfferState;
  start: string | null;
  end: string | null;
  expires: string | null;
  permission: boolean | null;
  purchase: boolean | null;
  disputed: boolean;
  actions: { action: Action; reasons: string[] }[];
  records: Records | null;
};

export type Records = {
  terms: { ref: string; text: string; start: string; end: string; valid_until: string };
  permission: { ref: string; text: string };
};

/** A message from a host, as the coordinator sees it. */
export type Message = {
  id: number;
  shop: string;
  kind: "offer" | "remove";
  hours: Pair | null;
  graph_id: string | null;
  stop_id: string | null;
  records: Records | null;
  recorded_utc: string;
};

export type ReviewEvent = {
  revision: number;
  stop_id: string;
  action: Action;
  previous_state: OfferState;
  next_state: OfferState;
  reason_code: string;
  recorded_utc: string;
};

export type Queue = {
  graph_id: string;
  epoch: string;
  revision: number;
  date: string;
  zone: string;
  offers: Offer[];
  events: ReviewEvent[];
};

export type Quote = { field: string; quote: string; range: [number, number] | null };

export type Proposal = {
  intent: "offer" | "withdrawal" | "review";
  date: string | null;
  start: string | null;
  end: string | null;
  purchase: boolean | null;
  evidence: Quote[];
  questions: string[];
};

export type Draft = {
  mode: DraftMode;
  model_id: string | null;
  proposal: Proposal | null;
  missing: string[];
  warnings: string[];
};

export type Accepted = {
  graph_id: string;
  epoch: string;
  revision: number;
  stop_id: string;
  action: Action;
  state: OfferState;
};
