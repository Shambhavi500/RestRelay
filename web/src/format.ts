import type { Pair } from "./types";

const NBSP = "\u00a0";

export const toMinutes = (time: string) => {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return hour * 60 + minute;
};

export const fromMinutes = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

export const later = (time: string, minutes: number) => fromMinutes(toMinutes(time) + minutes);

/** "10 am", "10:30 am" or "12 noon", never the 24-hour form. */
export function clock(time: string): string {
  const total = toMinutes(time);
  const hour = Math.floor(total / 60);
  if (total === 12 * 60) return `12${NBSP}noon`;
  const minute = total % 60 ? `:${String(total % 60).padStart(2, "0")}` : "";
  return `${hour % 12 || 12}${minute}${NBSP}${hour < 12 ? "am" : "pm"}`;
}

/** The device's own time, for "Checked at". */
export const timeOf = (date: Date) => clock(fromMinutes(date.getHours() * 60 + date.getMinutes()));

export const span = ([start, end]: Pair) => `${clock(start)} to ${clock(end)}`;

export function longDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const metres = (value: number) =>
  `${value.toLocaleString("en-GB")}${NBSP}metre${value === 1 ? "" : "s"}`;

/** A city bus is about 12 metres long, which is easier to picture. */
export const buses = (value: number) => {
  const count = Math.max(1, Math.round(value / 12));
  return `about ${count} bus${count === 1 ? "" : "es"} in a row`;
};

/** Spells out units in sentences that come from the server. */
export const plain = (text: string) =>
  text
    .replace(/(\d) m\b/g, `$1${NBSP}metres`)
    .replace(/(\d) (am|pm)\b/g, `$1${NBSP}$2`);

export const list = (items: string[]) =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
