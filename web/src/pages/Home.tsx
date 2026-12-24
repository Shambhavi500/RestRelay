import { Icon, type IconName, StreetScene } from "../art";
import { useDestinations } from "../destinations";
import { Link, useRoute } from "../router";
import { exampleAnswers, firstUnanswered, useTrip } from "../trip";
import { Button, ButtonLink, Heading, Page } from "../ui";

const CHOICES: { to: string; icon: IconName; title: string; text: string }[] = [
  { to: "/places", icon: "seat", title: "Places to sit", text: "See which shops have a seat, and when." },
  { to: "/offer", icon: "offer", title: "Offer a seat", text: "Do you have a shop? Tell us about your chair." },
  { to: "/help", icon: "help", title: "How it works", text: "A short guide with answers to questions." },
];

export function Home() {
  const { answers, change } = useTrip();
  const { destinations } = useDestinations();
  const { go } = useRoute();
  const example = destinations?.[0];
  const ready = answers.where !== null && firstUnanswered(answers) === null;

  return (
    <Page title="Home" className="home">
      <div className="hero">
        <StreetScene />
        <div className="hero-words">
          <Heading>Know where you can sit down, on the way there and back.</Heading>
          <p className="lead">
            Tell us where you are going. We check both walks for places to rest, before you leave
            home.
          </p>
          <div className="buttons">
            <ButtonLink to="/trip/where" tone="main" icon="walk">
              Plan my trip
            </ButtonLink>
            {ready ? (
              <ButtonLink to="/trip/answer" icon="clock">
                See my last trip
              </ButtonLink>
            ) : (
              example && (
                <Button
                  icon="tick"
                  onClick={() => {
                    change(exampleAnswers(example));
                    go("/trip/answer");
                  }}
                >
                  Show me an example
                </Button>
              )
            )}
          </div>
        </div>
      </div>
      <section aria-labelledby="more">
        <h2 id="more">What else can I do here?</h2>
        <ul className="choices">
          {CHOICES.map((choice) => (
            <li key={choice.to}>
              <Link to={choice.to}>
                <Icon name={choice.icon} />
                <span>
                  <strong>{choice.title}</strong>
                  <span>{choice.text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}
