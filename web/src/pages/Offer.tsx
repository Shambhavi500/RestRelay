import { type FormEvent, useState } from "react";
import { ApiFailure, api } from "../api";
import { Icon } from "../art";
import { useDestinations } from "../destinations";
import { clock, fromMinutes, span } from "../format";
import { Redirect, useRoute } from "../router";
import { Button, ButtonLink, Heading, Options, Page, Problem, Summary } from "../ui";
import { NotFound } from "./NotFound";

type Offered = {
  kind: "offer" | "remove" | null;
  shop: string;
  start: string | null;
  end: string | null;
  free: "yes" | "no" | null;
  agree: boolean;
};
const EMPTY: Offered = { kind: null, shop: "", start: null, end: null, free: null, agree: false };

const HOURS = Array.from({ length: 10 }, (_, i) => fromMinutes((9 + i) * 60));

/** For shops: one question at a time, like planning a trip. */
export function Offer() {
  const { query, go } = useRoute();
  const { takesMessages } = useDestinations();
  const step = query.get("step") ?? "kind";
  const [offered, setOffered] = useState<Offered>(EMPTY);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const set = (part: Partial<Offered>) => {
    setOffered({ ...offered, ...part });
    setProblem(null);
  };
  const open = (next: string) => {
    setProblem(null);
    go(next === "kind" ? "/offer" : `/offer?step=${next}`);
  };
  /** Moves on, or says what is missing. */
  const onNext = (missing: string | false, next: string) => (event: FormEvent) => {
    event.preventDefault();
    if (missing) setProblem(missing);
    else open(next);
  };

  const { kind, start, end, free } = offered;
  const shop = offered.shop.trim();
  if (!takesMessages) {
    return (
      <Page title="Offer a seat" key="closed">
        <Heading>We can’t take offers here yet.</Heading>
        <p className="lead">
          This site has no coordinator to check your message, so please don’t rely on it. Thank you
          for thinking of your neighbours.
        </p>
        <ButtonLink to="/places" tone="main" icon="seat">
          See places to sit
        </ButtonLink>
      </Page>
    );
  }
  // Refreshing the page part way through loses the answers, so begin again.
  if (step !== "kind" && step !== "sent" && !kind) return <Redirect to="/offer" />;

  const buttons = (back: string, label = "Next") => (
    <div className="buttons">
      <Button type="submit" tone="main" aria-disabled={sending}>
        {label}
      </Button>
      <ButtonLink to={back === "kind" ? "/offer" : `/offer?step=${back}`} icon="back">
        Back
      </ButtonLink>
    </div>
  );
  const alert = problem && (
    <Problem>
      <p>{problem}</p>
    </Problem>
  );

  switch (step) {
    case "kind":
      return (
        <Page title="Offer a seat" key={step}>
          <form onSubmit={onNext(!kind && "Choose what you would like to do.", "shop")} noValidate>
            <Heading>Do you have a seat to share?</Heading>
            <p className="lead">
              One chair by your door can help a neighbour get to the shops and back.
            </p>
            {alert}
            <Options
              name="kind"
              legend="What would you like to do?"
              options={[
                {
                  value: "offer",
                  label: "Offer a seat at my shop",
                  detail: "Tell us the times. We check them before anyone sees them.",
                  picture: <Icon name="seat" />,
                },
                {
                  value: "remove",
                  label: "Take my seat off the list",
                  detail: "You can do this at any time.",
                  picture: <Icon name="cross" />,
                },
              ]}
              value={kind}
              onChoose={(value) => set({ kind: value as "offer" | "remove" })}
            />
            <div className="buttons">
              <Button type="submit" tone="main">
                Next
              </Button>
            </div>
          </form>
        </Page>
      );
    case "shop":
      return (
        <Page title="Your shop" key={step}>
          <form
            onSubmit={onNext(
              shop.length < 2 && "Enter the name of your shop.",
              kind === "offer" ? "from" : "check",
            )}
            noValidate
          >
            <Heading>What is your shop called?</Heading>
            <p className="hint" id="shop-hint">
              Use the name on your sign, such as Tailor. Please don’t add a phone number.
            </p>
            {alert}
            <label className="visually-hidden" htmlFor="shop">
              Shop name
            </label>
            <input
              id="shop"
              className="text"
              maxLength={40}
              autoComplete="off"
              value={offered.shop}
              aria-describedby="shop-hint"
              onChange={(event) => set({ shop: event.target.value })}
            />
            {buttons("kind")}
          </form>
        </Page>
      );
    case "from":
    case "until": {
      const from = step === "from";
      const title = from ? "From what time can people sit?" : "Until what time can people sit?";
      const times = from ? HOURS.slice(0, -1) : HOURS.filter((time) => start && time > start);
      return (
        <Page title={title} key={step}>
          <form
            onSubmit={onNext(!(from ? start : end) && "Choose a time.", from ? "until" : "free")}
            noValidate
          >
            <Heading>{title}</Heading>
            {alert}
            <Options
              name={step}
              legend={title}
              layout="times"
              options={times.map((time) => ({ value: time, label: clock(time) }))}
              value={from ? start : end}
              onChoose={(time) =>
                set(from ? { start: time, end: end && end > time ? end : null } : { end: time })
              }
            />
            {buttons(from ? "shop" : "from")}
          </form>
        </Page>
      );
    }
    case "free":
      return (
        <Page title="Is the seat free?" key={step}>
          <form
            onSubmit={onNext(
              !free
                ? "Choose yes or no."
                : free === "no" &&
                    "We can only list seats that are free to use. Thank you for thinking of it.",
              "check",
            )}
            noValidate
          >
            <Heading>Can people sit without buying anything?</Heading>
            {alert}
            <Options
              name="free"
              legend="Can people sit without buying anything?"
              options={[
                { value: "yes", label: "Yes, anyone can sit", picture: <Icon name="tick" /> },
                { value: "no", label: "No, they need to buy something" },
              ]}
              value={free}
              onChoose={(value) => set({ free: value as "yes" | "no" })}
            />
            {buttons("until")}
          </form>
        </Page>
      );
    case "check": {
      const offering = kind === "offer";
      const send = async (event: FormEvent) => {
        event.preventDefault();
        if (sending) return;
        if (offering && !offered.agree) {
          setProblem("Tick the box to say we may show your seat.");
          return;
        }
        setSending(true);
        try {
          await api.sendMessage(
            offering
              ? { kind: "offer", shop, start: start!, end: end!, free: true, may_list: true }
              : { kind: "remove", shop },
          );
          setOffered(EMPTY);
          open("sent");
        } catch (error) {
          setProblem(error instanceof ApiFailure ? error.message : "Something went wrong.");
        } finally {
          setSending(false);
        }
      };
      return (
        <Page title="Check your message" key={step}>
          <form onSubmit={(event) => void send(event)} noValidate>
            <Heading>Is this right?</Heading>
            {alert}
            <Summary
              rows={[
                {
                  name: "Your shop",
                  value: shop,
                  change: { to: "/offer?step=shop", what: "your shop’s name" },
                },
                ...(offering
                  ? [
                      {
                        name: "People can sit",
                        value: start && end ? span([start, end]) : "",
                        change: { to: "/offer?step=from", what: "the times" },
                      },
                      { name: "Cost", value: "Free, nothing to buy" },
                    ]
                  : [{ name: "Your message", value: "Please take my seat off the list" }]),
              ]}
            />
            {offering && (
              <label className="tick">
                <input
                  type="checkbox"
                  checked={offered.agree}
                  onChange={(event) => set({ agree: event.target.checked })}
                />
                <span>RestRelay may show my shop and these times to walkers.</span>
              </label>
            )}
            {buttons(offering ? "free" : "shop", sending ? "Sending…" : "Send my message")}
          </form>
        </Page>
      );
    }
    case "sent":
      return (
        <Page title="Message sent" key={step}>
          <section className="verdict good">
            <Icon name="tick" />
            <div>
              <Heading>Thank you. We have your message.</Heading>
              <p className="main-point">Nothing on the site has changed yet.</p>
            </div>
          </section>
          <p className="lead">
            A coordinator reads every message and checks it before walkers see any change.
          </p>
          <div className="buttons">
            <ButtonLink to="/places" tone="main" icon="seat">
              See places to sit
            </ButtonLink>
            <ButtonLink to="/" icon="home">
              Home
            </ButtonLink>
          </div>
        </Page>
      );
    default:
      return <NotFound />;
  }
}
