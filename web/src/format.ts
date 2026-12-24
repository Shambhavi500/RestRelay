import type { Pair } from "./types";

export function clock(time: string): string {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}:${String(minute).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** 24-hour range, matching the form's own values. */
export const range = ([start, end]: Pair) => `${start}–${end}`;

export function longDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const metres = (value: number) => `${value.toLocaleString("en-GB")}\u00a0m`;

/** Keeps a number and its unit on one line. */
export const unbroken = (text: string) => text.replace(/(\d) (m|am|pm)\b/g, "$1\u00a0$2");

export const list = (items: string[]) =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
