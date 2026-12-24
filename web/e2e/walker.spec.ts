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

test("skips a place, explains it and undoes it", async ({ page, demo }) => {
  await page.goto(demo.origin);
  const details = page.getByRole("button", { name: "Bakery seat details" });
  await details.press("Enter");
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Simulated host confirmation")).toBeVisible();
  await page.getByRole("button", { name: "Skip this place Bakery" }).click();
  await expect(page.getByText("After skipping Bakery:")).toBeVisible();
  await expectVerdict(page, "Both walks are 80 m over your preference.");
  await expect(page.getByText("You chose to skip the bakery.")).toBeVisible();
  await page.getByRole("button", { name: "Use this place again Bakery" }).click();
  await expectVerdict(page, WARNING);
});

test("shows linked errors, keeps input and never turns bad input into no limit", async ({
  page,
  demo,
}) => {
  await page.goto(demo.origin);
  await expectVerdict(page, WARNING);
  await page.getByLabel("Total walking limit (optional)").fill("0");
  await page.getByLabel("From walk home").fill("10:05");
  await page.keyboard.press("Enter");
  const alert = page.getByRole("alert");
  await expect(alert).toBeFocused();
  await expect(alert).toContainText("Start your return at or after 10:15 am.");
  await accessible(page);
  await alert.getByRole("link", { name: /whole number of metres/ }).click();
  await expect(page.getByLabel("Total walking limit (optional)")).toBeFocused();
  await expect(page.getByLabel("Total walking limit (optional)")).toHaveValue("0");
  await expect(verdict(page)).toContainText("Previous answer:");
  await page.getByLabel("Total walking limit (optional)").fill("lots");
  await page.getByLabel("From walk home").fill("11:30");
  await page.getByRole("button", { name: "Check both walks" }).click();
  await expect(alert).toContainText("Enter a whole number of metres");
});

test("U03 goes stale offline and recovers", async ({ page, demo, context }) => {
  await page.goto(demo.origin);
  await page.getByRole("button", { name: "Try 10:30–10:45" }).click();
  await expectVerdict(page, FITS);
  await context.setOffline(true);
  await expect(page.getByText("These seats haven’t been rechecked.")).toBeVisible();
  await expect(verdict(page)).toContainText("Previous answer:");
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(verdict(page)).toBeFocused();
  await expect(verdict(page)).toContainText("Previous answer:");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText("This answer is out of date.")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await context.setOffline(false);
  await expectVerdict(page, FITS);
});

for (const [name, width] of [
  ["small phone and 400% zoom", 320],
  ["200% zoom", 640],
  ["tablet", 768],
  ["desktop", 1440],
] as const) {
  test(`U04 layout holds at ${width}px, ${name}`, async ({ page, demo }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(demo.origin);
    await expectVerdict(page, WARNING);
    await page.getByRole("button", { name: "Bakery seat details" }).click();
    expect(await layoutProblems(page)).toEqual([]);
    await demo.signIn(page);
    await page.getByRole("button", { name: "Review Tailor" }).click();
    expect(await layoutProblems(page)).toEqual([]);
    await accessible(page);
  });
}

test("U04 prints the whole answer without controls", async ({ page, demo }) => {
  await page.goto(demo.origin);
  await expectVerdict(page, WARNING);
  await page.emulateMedia({ media: "print" });
  for (const text of [
    "Simulated pharmacy trip",
    "Walk there 10:00–10:15",
    "Confirmation valid until",
    "80 m over your preference",
    "Check again before you leave",
    "None set",
  ]) {
    await expect(page.locator("body").getByText(text).locator("visible=true").first()).toBeVisible();
  }
  await expect(page.locator("form, nav, .button").locator("visible=true")).toHaveCount(0);
});
