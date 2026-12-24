import { Icon, type IconName } from "../art";
import { ButtonLink, Heading, Page } from "../ui";

const STEPS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "walk",
    title: "You answer six short questions",
    text: "Where you are going, how far you can walk before a rest, and what time you will go.",
  },
  {
    icon: "seat",
    title: "We check both walks",
    text: "A seat that is there in the morning may be gone by the time you walk home. We look at each walk by itself.",
  },
  {
    icon: "tick",
    title: "You get a plain answer",
    text: "Yes, or not yet. If the answer is not yet, we look for another time that works.",
  },
];

const QUESTIONS = [
  {
    ask: "Who checks the seats?",
    answer:
      "A shop tells us about its seat. A coordinator, who is a real person, checks the times and asks for permission before you see it here.",
  },
  {
    ask: "Do I have to buy something to sit down?",
    answer: "No. We only show seats that are free to use.",
  },
  {
    ask: "Will the seat be empty when I get there?",
    answer: "We can’t promise that. Someone else may be using it when you arrive.",
  },
  {
    ask: "What if a shop takes its seat away?",
    answer:
      "It disappears from RestRelay. If your trip is open on the screen, the answer changes too. Check again just before you leave.",
  },
  {
    ask: "Do you keep my details?",
    answer:
      "No. We don’t ask for your name, your health or where you are. Your answers stay in this browser tab and go when you close it.",
  },
  {
    ask: "Is this a medical service?",
    answer: "No. Only you know how far you can walk. If you are unsure, ask your doctor.",
  },
];

export function Help() {
  return (
    <Page title="Help" className="help">
      <Heading>How RestRelay works</Heading>
      <ol className="steps">
        {STEPS.map((step) => (
          <li key={step.title}>
            <Icon name={step.icon} />
            <div>
              <h2>{step.title}</h2>
              <p>{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <ButtonLink to="/trip/where" tone="main" icon="walk">
        Plan my trip
      </ButtonLink>
      <h2 id="questions">Questions people ask</h2>
      <div className="questions">
        {QUESTIONS.map((item) => (
          <details key={item.ask}>
            <summary>{item.ask}</summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </div>
    </Page>
  );
}
