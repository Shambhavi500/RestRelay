import { FITS, WARNING, accessible, expectVerdict, layoutProblems, test, verdict } from "./helpers";
import { expect } from "@playwright/test";

test("warns first, then an earlier return fits and can be restored", async ({ page, demo }) => {
  const plans: string[] = [];
  page.on("request", (r) => r.url().endsWith("/plan") && plans.push(r.postData() ?? ""));
  await page.goto(demo.origin);
  await expectVerdict(page, WARNING);
  expect(plans).toHaveLength(1);
  await expect(page.getByText("The bakery stops offering a seat at 11 am.")).toBeVisible();
  await expect(page.getByText("460 m")).toBeVisible();
  await accessible(page);

  await page.getByLabel("Total walking limit (optional)").fill("600");
  await page.getByRole("button", { name: "Check both walks" }).click();
  await page.getByRole("button", { name: "Try 10:30–10:45" }).click();
  await expectVerdict(page, FITS);
  await expect(verdict(page)).toBeFocused();
  await expect(page.getByText("480 m")).toBeVisible();
  await expect(page.getByLabel("From walk home")).toHaveValue("10:30");
  const last = JSON.parse(plans.at(-1)!).trip;
  expect([last.budget_m, last.max_gap_m, last.out]).toEqual([600, 140, ["10:00", "10:15"]]);
  await accessible(page);

  await page.getByRole("button", { name: "Restore 11:30–11:45" }).click();
  await expectVerdict(page, WARNING);
});
