import { Icon, type IconName } from "./art";
import { DestinationsProvider } from "./destinations";
import { Desk } from "./desk/Desk";
import { LookProvider } from "./look";
import { AnswerPage } from "./pages/AnswerPage";
import { Help } from "./pages/Help";
import { Home } from "./pages/Home";
import { NotFound } from "./pages/NotFound";
import { Offer } from "./pages/Offer";
import { Places } from "./pages/Places";
import { Settings } from "./pages/Settings";
import { TripPage } from "./pages/TripPage";
import { Link, Router, useRoute } from "./router";
import { TripProvider } from "./trip";

export function App() {
  return (
    <Router>
      <LookProvider>
        <DestinationsProvider>
          <TripProvider>
            <Frame />
          </TripProvider>
        </DestinationsProvider>
      </LookProvider>
    </Router>
  );
}

const MENU: { to: string; label: string; short: string; icon: IconName }[] = [
  { to: "/", label: "Home", short: "Home", icon: "home" },
  { to: "/trip", label: "Plan a trip", short: "Trip", icon: "walk" },
  { to: "/places", label: "Places to sit", short: "Seats", icon: "seat" },
  { to: "/offer", label: "Offer a seat", short: "Offer", icon: "offer" },
  { to: "/help", label: "Help", short: "Help", icon: "help" },
];

function Frame() {
  const { path } = useRoute();
  const inside = (to: string) => (to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`));
  return (
    <div className="frame">
      <a className="skip-link" href="#main">
        Skip to the main part
      </a>
      <header className="side">
        <Link to="/" className="brand" aria-label="RestRelay, home">
          <img src="/assets/icon.svg" alt="" width="56" height="56" />
          <span>RestRelay</span>
        </Link>
        <nav aria-label="Main menu">
          {MENU.map((item) => (
            <Link key={item.to} to={item.to} aria-current={inside(item.to) ? "page" : undefined}>
              <Icon name={item.icon} />
              <span className="long">{item.label}</span>
              <span className="short" aria-hidden="true">
                {item.short}
              </span>
            </Link>
          ))}
        </nav>
        <Link
          to="/settings"
          className="size-link"
          aria-current={inside("/settings") ? "page" : undefined}
        >
          <Icon name="size" />
          <span>Text size</span>
        </Link>
      </header>
      <div className="content">
        <aside className="practice" aria-label="About this version">
          <strong>Practice version.</strong> The streets, shops and seats are made up.
        </aside>
        <main id="main" tabIndex={-1}>
          <CurrentPage path={path} />
        </main>
        <footer className="foot">
          <p>RestRelay can’t promise that a seat is empty or that a path will suit you on the day.</p>
          <p>
            <Link to="/coordinator">Coordinator sign-in</Link>
          </p>
        </footer>
      </div>
    </div>
  );
}

function CurrentPage({ path }: { path: string }) {
  const [, area = "", step = ""] = path.split("/");
  switch (area) {
    case "":
      return <Home />;
    case "trip":
      return step === "answer" ? <AnswerPage /> : <TripPage key={step} step={step || "where"} />;
    case "places":
      return <Places />;
    case "offer":
      return <Offer />;
    case "help":
      return <Help />;
    case "settings":
      return <Settings />;
    case "coordinator":
      return <Desk path={path} />;
    default:
      return <NotFound />;
  }
}
