import { type FormEvent, type ReactNode, useState } from "react";
import { Icon, PlacePicture } from "../art";
import { useDestinations } from "../destinations";
import { buses, clock, longDate, metres } from "../format";
import { Redirect, useRoute } from "../router";
import {
  type Answers,
  QUESTIONS,
  type Question,
  firstUnanswered,
  homeTimes,
  leaveTimes,
  useTrip,
} from "../trip";
import type { Destination } from "../types";
import {
  Button,
  ButtonLink,
  Heading,
  Milestone,
  Options,
  Page,
  Problem,
  Progress,
  Summary,
} from "../ui";
import { NotFound } from "./NotFound";

const DISTANCES = [100, 140, 180, 240];
const LENGTHS = [15, 20, 30, 45];
const LIMITS = [440, 480, 520, 600];

/** Every trip address except the answer: one question each, then a check. */
export function TripPage({ step }: { step: string }) {
  const { destinations, error, refresh } = useDestinations();
  const { answers } = useTrip();

  if (!destinations) {
    return (
      <Page title="Plan a trip">
        <Heading>Plan a trip</Heading>
        {error ? (
          <>
            <Problem>
              <p>{error}</p>
            </Problem>
            <Button tone="main" icon="again" onClick={() => void refresh()}>
              Try again
            </Button>
          </>
        ) : (
          <p role="status">Getting the list of places…</p>
        )}
      </Page>
    );
  }

  const destination = destinations.find((d) => d.graph_id === answers.where) ?? null;
  if (step === "check" || step === "limit") {
    const missing = destination ? firstUnanswered(answers) : "where";
    if (missing) return <Redirect to={`/trip/${missing}`} />;
    return step === "check" ? <Check destination={destination!} /> : <LimitQuestion />;
  }
  const index = QUESTIONS.indexOf(step as Question);
  if (index < 0) return <NotFound />;
  // The walk home can't be asked about before the walk there is known.
  if (step === "home" && !(answers.leave && answers.length)) return <Redirect to="/trip/leave" />;
  return <QuestionPage question={step as Question} destinations={destinations} />;
}

type Content = {
  title: string;
  hint?: string;
  missing: string;
  body: (value: Answers, set: (part: Partial<Answers>) => void) => ReactNode;
};

function QuestionPage(props: { question: Question; destinations: Destination[] }) {
  const { question, destinations } = props;
  const { answers, change } = useTrip();
  const { go } = useRoute();
  // Nothing changes until Next is pressed, so a mis-tap is easy to put right.
  const [draft, setDraft] = useState<Answers>(answers);
  const [attempts, setAttempts] = useState(0);
  const wasComplete = firstUnanswered(answers) === null;
  const index = QUESTIONS.indexOf(question);
  const place = destinations.find((d) => d.graph_id === draft.where)?.to.label.toLowerCase();

  const content: Record<Question, Content> = {
    where: {
      title: "Where are you going?",
      hint: `Every walk starts at the Gate, on ${longDate(destinations[0]?.date ?? "")}.`,
      missing: "Choose where you are going.",
      body: (value, set) => (
        <Options
          name="where"
          legend="Where are you going?"
          layout="grid"
          options={destinations.map((d) => ({
            value: d.graph_id,
            label: d.to.label,
            picture: <PlacePicture label={d.to.label} />,
          }))}
          value={value.where}
          onChoose={(where) => set({ where, skip: [] })}
        />
      ),
    },
    distance: {
      title: "How far can you walk before you need to sit down?",
      hint: "Choose the most you are happy with. A city bus is about 12 metres long.",
      missing: "Choose how far you can walk before a rest.",
      body: (value, set) => (
        <Options
          name="distance"
          legend="How far can you walk before you need to sit down?"
          layout="grid"
          options={withCurrent(DISTANCES, value.distance).map((distance) => ({
            value: distance,
            label: metres(distance),
            detail: buses(distance),
            picture: <Milestone metres={distance} />,
          }))}
          value={value.distance}
          onChoose={(distance) => set({ distance })}
        />
      ),
    },
    stairs: {
      title: "Can you use stairs?",
      missing: "Choose yes or no.",
      body: (value, set) => (
        <Options
          name="stairs"
          legend="Can you use stairs?"
          options={[
            {
              value: "no",
              label: "No, avoid stairs",
              detail: "We will only show paths without steps.",
              picture: <Icon name="ramp" />,
            },
            {
              value: "yes",
              label: "Yes, stairs are fine",
              detail: "We may show a shorter path with steps.",
              picture: <Icon name="stairs" />,
            },
          ]}
          value={value.stairs}
          onChoose={(stairs) => set({ stairs: stairs as "yes" | "no" })}
        />
      ),
    },
    leave: {
      title: "When will you set off?",
      missing: "Choose when you will set off.",
      body: (value, set) => (
        <Times
          name="leave"
          legend="When will you set off?"
          times={leaveTimes(value)}
          value={value.leave}
          onChoose={(leave) => set({ leave })}
        />
      ),
    },
    length: {
      title: "How long do you like to take for each walk?",
      hint: "Include the time you spend sitting down on the way.",
      missing: "Choose how long you like to take.",
      body: (value, set) => (
        <Options
          name="length"
          legend="How long do you like to take for each walk?"
          layout="grid"
          options={withCurrent(LENGTHS, value.length).map((length) => ({
            value: length,
            label: `${length} minutes`,
          }))}
          value={value.length}
          onChoose={(length) => set({ length })}
        />
      ),
    },
    home: {
      title: `When will you leave the ${place ?? "place"} to walk home?`,
      hint: "Seats can close during the day, so this time matters.",
      missing: "Choose when you will walk home.",
      body: (value, set) => (
        <Times
          name="home"
          legend="When will you walk home?"
          times={homeTimes(value)}
          value={value.home}
          onChoose={(home) => set({ home })}
        />
      ),
    },
  };
  const { title, hint, missing, body } = content[question];

  const next = (event: FormEvent) => {
    event.preventDefault();
    if (draft[question] === null) {
      setAttempts(attempts + 1);
      return;
    }
    const saved = change({
      ...draft,
      before: draft[question] === answers[question] ? answers.before : null,
    });
    const following = QUESTIONS[index + 1];
    const unanswered = firstUnanswered(saved);
    go(`/trip/${wasComplete || !following ? (unanswered ?? "check") : following}`);
  };

  return (
    <Page title={title}>
      <form onSubmit={next} noValidate>
        <Progress step={index + 1} of={QUESTIONS.length} />
        <Heading>{title}</Heading>
        {hint && (
          <p className="hint" id="hint">
            {hint}
          </p>
        )}
        {attempts > 0 && draft[question] === null && (
          <Problem key={attempts}>
            <p>{missing}</p>
          </Problem>
        )}
        {body(draft, (part) => setDraft({ ...draft, ...part }))}
        <div className="buttons">
          <Button type="submit" tone="main">
            Next
          </Button>
          <ButtonLink
            to={
              wasComplete ? "/trip/check" : index === 0 ? "/" : `/trip/${QUESTIONS[index - 1]}`
            }
            icon="back"
          >
            Back
          </ButtonLink>
        </div>
      </form>
    </Page>
  );
}

const withCurrent = (choices: number[], current: number | null) =>
  current && !choices.includes(current)
    ? [...choices, current].sort((a, b) => a - b)
    : choices;

function Times(props: {
  name: string;
  legend: string;
  times: string[];
  value: string | null;
  onChoose: (time: string) => void;
}) {
  const groups = [
    { label: "Morning", times: props.times.filter((time) => time < "12:00") },
    { label: "Afternoon", times: props.times.filter((time) => time >= "12:00") },
  ].filter((group) => group.times.length);
  return groups.map((group) => (
    <section key={group.label} className="time-group">
      <h2>{group.label}</h2>
      <Options
        name={props.name}
        legend={`${props.legend} ${group.label}`}
        layout="times"
        options={group.times.map((time) => ({ value: time, label: clock(time) }))}
        value={props.value}
        onChoose={props.onChoose}
      />
    </section>
  ));
}

function Check({ destination }: { destination: Destination }) {
  const { answers, startAgain } = useTrip();
  const { go } = useRoute();
  const at = (question: string, what: string) => ({ to: `/trip/${question}`, what });
  return (
    <Page title="Check your answers">
      <Heading>Is this right?</Heading>
      <p className="lead">Change anything that is wrong. Then we will check both walks.</p>
      <Summary
        rows={[
          {
            name: "Going to",
            value: destination.to.label,
            change: at("where", "where you are going"),
          },
          {
            name: "Most you can walk before a seat",
            value: metres(answers.distance!),
            change: at("distance", "how far you can walk"),
          },
          {
            name: "Stairs",
            value: answers.stairs === "yes" ? "Stairs are fine" : "Avoid stairs",
            change: at("stairs", "your choice about stairs"),
          },
          { name: "Set off at", value: clock(answers.leave!), change: at("leave", "when you set off") },
          {
            name: "Time for each walk",
            value: `${answers.length} minutes`,
            change: at("length", "how long each walk takes"),
          },
          {
            name: "Walk home at",
            value: clock(answers.home!),
            change: at("home", "when you walk home"),
          },
          {
            name: "Limit for both walks together",
            value: answers.limit ? metres(answers.limit) : "No limit",
            change: at("limit", "the limit for both walks"),
          },
        ]}
      />
      <div className="buttons">
        <ButtonLink to="/trip/answer" tone="main" icon="tick">
          Check my walks
        </ButtonLink>
        <Button
          onClick={() => {
            startAgain();
            go("/trip/where");
          }}
        >
          Start again
        </Button>
      </div>
    </Page>
  );
}

function LimitQuestion() {
  const { answers, change } = useTrip();
  const { go } = useRoute();
  const [limit, setLimit] = useState(answers.limit ?? 0);
  const title = "Do you want a limit for both walks together?";
  return (
    <Page title={title}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          change({ limit: limit || null });
          go("/trip/check");
        }}
      >
        <Heading>{title}</Heading>
        <p className="hint" id="hint">
          Most people don’t need this. Use it if you only want to walk so far in one day.
        </p>
        <Options
          name="limit"
          legend={title}
          options={[0, ...withCurrent(LIMITS, answers.limit)].map((value) => ({
            value,
            label: value ? `No more than ${metres(value)}` : "No limit",
            detail: value ? buses(value) : undefined,
          }))}
          value={limit}
          onChoose={setLimit}
        />
        <div className="buttons">
          <Button type="submit" tone="main">
            Save
          </Button>
          <ButtonLink to="/trip/check" icon="back">
            Back
          </ButtonLink>
        </div>
      </form>
    </Page>
  );
}
