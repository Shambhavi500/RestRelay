import type { Action, DraftMode, OfferState } from "../types";

export const MODE: Record<DraftMode, string> = {
  gemini: "Gemini",
  local: "Local trained model, intent only",
  manual: "Manual entry, no model connected",
};

export const STATE: Record<OfferState, string> = {
  pending: "Waiting for a check",
  approved: "Shown to walkers",
  held: "On hold",
  rejected: "Turned down",
  withdrawn: "Taken off the list",
  disputed: "Under question",
};

export const VERB: Record<Action, string> = {
  approve: "Approve",
  reject: "Turn down",
  hold: "Put on hold",
  dispute: "Question it",
  withdraw: "Take off the list",
  reopen: "Start a new check",
};

const REASON: Record<string, string> = {
  terms_verified: "Times and permission checked",
  purchase_required: "You have to buy something",
  terms_unclear: "The times aren’t clear",
  permission_declined: "The host doesn’t want to be listed",
  needs_check: "It needs another check",
  terms_changed: "The times have changed",
  host_unreachable: "The host can’t be reached",
  access_concern: "Someone couldn’t get to the seat",
  terms_disputed: "Someone says the times are wrong",
  host_requested: "The host asked us to",
  seat_unavailable: "The seat isn’t there any more",
  new_review: "Start a new check",
};
export const reasonText = (code: string) => REASON[code] ?? code;

export const INTENT = {
  offer: "It offers a seat.",
  withdrawal: "It asks to be taken off the list.",
  review: "A person needs to decide.",
};

export const WARNING: Record<string, string> = {
  manual_mode: "No model is connected. Read the message and enter the times yourself.",
  model_abstained: "The model wasn’t sure enough to suggest anything. Carry on by hand.",
  intent_only: "This model only suggests what the message is about. It can’t read dates or times.",
  provider_timeout: "The model took too long to answer. Carry on by hand.",
  provider_unavailable: "The model can’t be reached. Carry on by hand.",
  provider_rate_limited: "The model is limiting requests. Carry on by hand.",
  provider_refused_key: "The model refused the server’s key. Carry on by hand.",
  invalid_response: "The model’s answer didn’t pass our checks, so it isn’t shown.",
  invalid_quote: "The model quoted words that aren’t in the message, so its answer isn’t shown.",
  ungrounded_field: "The model gave details without quoting the message, so its answer isn’t shown.",
  purchase_conflict: "The message mentions buying something.",
  competing_times: "The message gives more than one set of times.",
  unsupported_time: "The times in the message aren’t exact.",
  reversed_times: "The times in the message don’t make sense together.",
  different_date: "The message is about a different date.",
  unsupported_date: "The message doesn’t give an exact date.",
};
