import { ButtonLink, Heading, Page } from "../ui";

export function NotFound() {
  return (
    <Page title="Page not found">
      <Heading>We can’t find that page.</Heading>
      <p className="lead">The address may be old or mistyped. Nothing is wrong with your device.</p>
      <ButtonLink to="/" tone="main" icon="home">
        Go to the home page
      </ButtonLink>
    </Page>
  );
}
