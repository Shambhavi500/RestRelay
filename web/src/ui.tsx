import {
  type ButtonHTMLAttributes,
  type ReactNode,
  useEffect,
  useRef,
} from "react";
import { Icon, type IconName } from "./art";
import { Link } from "./router";

/** One page: names the tab, and moves focus to its heading when it opens. */
export function Page(props: { title: string; children: ReactNode; className?: string }) {
  const { title, children, className } = props;
  useEffect(() => {
    document.title = `${title} | RestRelay`;
  }, [title]);
  return <div className={`page ${className ?? ""}`}>{children}</div>;
}

let opened = false;

export function Heading({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The first page keeps the browser's own starting point.
    if (opened) heading.current?.focus({ preventScroll: true });
    opened = true;
  }, []);
  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  );
}

type Tone = "main" | "plain" | "danger";
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; icon?: IconName };

export function Button({ tone = "plain", icon, children, className, ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} className={`button ${tone} ${className ?? ""}`}>
      {icon && <Icon name={icon} />}
      <span>{children}</span>
    </button>
  );
}

export function ButtonLink(props: {
  to: string;
  tone?: Tone;
  icon?: IconName;
  children: ReactNode;
}) {
  const { to, tone = "plain", icon, children } = props;
  return (
    <Link to={to} className={`button ${tone}`}>
      {icon && <Icon name={icon} />}
      <span>{children}</span>
    </Link>
  );
}

export type Option<T> = {
  value: T;
  label: string;
  detail?: string;
  picture?: ReactNode;
};

/** Large picture buttons that choose one answer. Built on radio buttons. */
export function Options<T extends string | number>(props: {
  name: string;
  legend: string;
  options: Option<T>[];
  value: T | null;
  onChoose: (value: T) => void;
  layout?: "rows" | "grid" | "times";
  describedBy?: string;
}) {
  const { name, legend, options, value, onChoose, layout = "rows", describedBy } = props;
  return (
    <fieldset className={`options ${layout}`} aria-describedby={describedBy}>
      <legend className="visually-hidden">{legend}</legend>
      {options.map((option) => (
        <label className="option" key={option.value}>
          <input
            type="radio"
            name={name}
            checked={value === option.value}
            onChange={() => onChoose(option.value)}
          />
          {option.picture}
          <span className="option-text">
            <span className="option-label">{option.label}</span>
            {option.detail && <span className="option-detail">{option.detail}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Takes focus when it follows something you did. `quiet` only announces it. */
export function Problem({ quiet, children }: { quiet?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!quiet) box.current?.focus();
  }, [quiet]);
  return (
    <div className="problem" ref={box} tabIndex={-1} role="alert">
      <Icon name="warning" />
      <div>{children}</div>
    </div>
  );
}

/** Tells you how far through a set of questions you are. */
export function Progress({ step, of }: { step: number; of: number }) {
  return (
    <div className="progress">
      <p>
        Question {step} of {of}
      </p>
      <div aria-hidden="true">
        {Array.from({ length: of }, (_, i) => (
          <span key={i} className={i < step ? "done" : undefined} />
        ))}
      </div>
    </div>
  );
}

/** Questions and answers with a way to change each one. */
export function Summary(props: {
  rows: { name: string; value: ReactNode; change?: { to: string; what: string } }[];
}) {
  return (
    <dl className="summary">
      {props.rows.map((row) => (
        <div key={row.name}>
          <dt>{row.name}</dt>
          <dd>{row.value}</dd>
          {row.change && (
            <dd className="change">
              <Link to={row.change.to}>
                Change<span className="visually-hidden"> {row.change.what}</span>
              </Link>
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

/** A roadside milestone carrying a distance. */
export function Milestone(props: { metres: number; cap?: string; tone?: "far" }) {
  return (
    <span className={`milestone ${props.tone ?? ""}`}>
      <span className="cap">{props.cap ?? ""}</span>
      <strong>{props.metres}</strong>
      <span>metres</span>
    </span>
  );
}
