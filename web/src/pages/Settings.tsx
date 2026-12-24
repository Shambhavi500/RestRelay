import { type Look, useLook } from "../look";
import { ButtonLink, Heading, Options, Page } from "../ui";

export function Settings() {
  const [look, change] = useLook();
  const sample = (size: Look["size"]) => (
    <span className={`sample ${size}`} aria-hidden="true">
      Aa
    </span>
  );
  return (
    <Page title="Text size">
      <Heading>Make this site easier to read</Heading>
      <p className="lead">Choose a size. The whole site changes straight away.</p>
      <section aria-labelledby="size">
        <h2 id="size">Text size</h2>
        <Options
          name="size"
          legend="Text size"
          options={[
            { value: "large", label: "Large", picture: sample("large") },
            { value: "larger", label: "Larger", picture: sample("larger") },
            { value: "largest", label: "Largest", picture: sample("largest") },
          ]}
          value={look.size}
          onChoose={(size) => change({ size: size as Look["size"] })}
        />
      </section>
      <section aria-labelledby="contrast">
        <h2 id="contrast">Colours</h2>
        <Options
          name="contrast"
          legend="Colours"
          options={[
            { value: "standard", label: "Normal colours" },
            {
              value: "strong",
              label: "Black and white, with thicker lines",
              detail: "Try this if edges or pale colours are hard to see.",
            },
          ]}
          value={look.contrast}
          onChoose={(contrast) => change({ contrast: contrast as Look["contrast"] })}
        />
      </section>
      <p className="hint">Your choice is remembered on this device.</p>
      <ButtonLink to="/" tone="main" icon="home">
        Go to the home page
      </ButtonLink>
    </Page>
  );
}
