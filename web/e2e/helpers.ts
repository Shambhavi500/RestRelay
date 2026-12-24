import { type Page, expect } from "@playwright/test";
import { verdict } from "./demo";

export * from "./demo";

/** The current, fresh answer: not marked as previous. */
export const expectVerdict = (page: Page, text: string) =>
  expect(verdict(page)).toHaveText(text);
