import { expect } from "@playwright/test";
import {
  FITS,
  WARNING,
  accessible,
  approveTailor,
  expectVerdict,
  test,
  verdict,
  withdrawTailor,
} from "./helpers";

test("F7 the whole demonstration replays twice from a reset", async ({ browser, page, demo }) => {
  const walker = await demo.isolated(browser);
  for (let run = 0; run < 2; run++) {
    demo.reset();
    await walker.goto(demo.origin);
    await expectVerdict(walker, WARNING);

    // The reset ended the previous reviewer session.
    await page.goto(`${demo.origin}/coordinator`);
    await expect(page.getByLabel("Reviewer secret")).toBeVisible();
    await demo.signIn(page);
    await expect(page.getByText("Revision 1", { exact: true })).toBeVisible();

    // A conditional message is only ever a suggestion.
    await page.getByRole("button", { name: "Review Tailor" }).click();
    await page.getByRole("button", { name: "Conditional example" }).click();
    await page.getByRole("button", { name: "Extract terms" }).click();
    await expect(page.getByText("Needs a person to decide")).toBeVisible();
    await expect(page.getByText("Local trained model, intent only").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve Tailor" })).toBeDisabled();
    await expect(page.getByText("Revision 1", { exact: true })).toBeVisible();
    await accessible(page);

    // Changing the message drops the old suggestion and confirmations.
    await page.getByLabel("The host separately agreed to be listed").check();
    await page.getByRole("button", { name: "Clear example" }).click();
    await expect(page.getByText("Needs a person to decide")).toHaveCount(0);
    await expect(page.getByLabel("The host separately agreed to be listed")).not.toBeChecked();
    await page.getByRole("button", { name: "Close Tailor" }).click();

    await approveTailor(page);
    await expect(page.getByText("Tailor is now approved.")).toBeVisible();
    await expect(page.getByText("Revision 2", { exact: true }).first()).toBeVisible();
    await walker.getByRole("button", { name: "Check again" }).click();
    await expectVerdict(walker, FITS);
    await expect(walker.getByText("500 m")).toBeVisible();
    await expect(walker.getByText("The return is 40 m longer than the direct walk.")).toBeVisible();
    await expect(walker.getByText("relies on the seats at Bakery and Tailor")).toBeVisible();

    await withdrawTailor(page);
    await expect(page.getByText("Tailor is now withdrawn.")).toBeVisible();
    await expect(page.getByText("Revision 3", { exact: true }).first()).toBeVisible();
    await walker.getByRole("button", { name: "Check again" }).click();
    await expectVerdict(walker, WARNING);
    await expect(walker.locator("body")).not.toContainText("Tailor");
  }
});

test("U02 a separate walker notices changes on focus without tab events", async ({
  browser,
  page,
  demo,
}) => {
  const walker = await demo.isolated(browser);
  await walker.goto(demo.origin);
  await expectVerdict(walker, WARNING);
  await walker.getByLabel("Longest walk between seats").fill("150");
  await demo.signIn(page);
  await approveTailor(page);
  await expect(page.getByText("Tailor is now approved.")).toBeVisible();
  await walker.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(verdict(walker)).toContainText(FITS);
  await expect(walker.getByRole("status").filter({ hasText: "This plan changed." })).toHaveCount(1);
  // The unsent edit survives the background refresh.
  await expect(walker.getByLabel("Longest walk between seats")).toHaveValue("150");
});

test("U06 a skipped seat that is withdrawn stays skipped without its name", async ({
  browser,
  page,
  demo,
}) => {
  await demo.signIn(page);
  await approveTailor(page);
  await expect(page.getByText("Tailor is now approved.")).toBeVisible();
  const walker = await demo.isolated(browser);
  await walker.goto(demo.origin);
  await walker.getByRole("button", { name: "Tailor seat details" }).click();
  await walker.getByRole("button", { name: "Skip this place Tailor" }).click();
  await expectVerdict(walker, WARNING);
  await withdrawTailor(page);
  await expect(page.getByText("Tailor is now withdrawn.")).toBeVisible();
  await walker.getByRole("button", { name: "Check again" }).click();
  await expect(walker.getByText("Previously skipped place is skipped")).toBeVisible();
  await expect(walker.locator("body")).not.toContainText(/tailor/i);
  await walker.getByRole("button", { name: /Use this place again/ }).click();
  await expect(walker.getByText("Previously skipped place")).toHaveCount(0);
  await expectVerdict(walker, WARNING);
});

test("E7 a stale approval is compared, not repeated", async ({ browser, page, demo }) => {
  const other = await demo.isolated(browser);
  await demo.signIn(page);
  await demo.signIn(other);
  await other.getByRole("button", { name: "Review Bakery" }).click();
  await other.getByRole("button", { name: "Put on hold Bakery" }).click();
  await other.getByRole("button", { name: "Confirm: put on hold" }).click();
  await expect(other.getByText("Bakery is now on hold.")).toBeVisible();

  await approveTailor(page);
  await expect(page.getByRole("alert")).toContainText("Another decision was recorded first.");
  await expect(page.getByRole("alert")).toContainText("Tailor is pending");
  await expect(page.getByLabel("Available from")).toHaveValue("11:00");
  await expect(page.getByLabel("The terms above match this record")).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Approve Tailor" })).toBeDisabled();
  await page.getByLabel("The terms above match this record").check();
  await page.getByLabel("The host separately agreed to be listed").check();
  await page.getByRole("button", { name: "Approve Tailor" }).click();
  await expect(page.getByText("Recorded as revision 3.")).toBeVisible();
});

test("U04 the coordinator can work by keyboard and cancel a withdrawal", async ({ page, demo }) => {
  await demo.signIn(page);
  await page.getByRole("button", { name: "Review Bakery" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Bakery", exact: true })).toBeFocused();
  const withdraw = page.getByRole("button", { name: "Withdraw Bakery" });
  await withdraw.press("Enter");
  await expect(page.getByLabel("Reason to withdraw Bakery")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(withdraw).toBeFocused();
  await expect(page.getByText("Revision 1", { exact: true })).toBeVisible();
});

test("U05 nothing private reaches storage, addresses or the public bundle", async ({
  page,
  demo,
}) => {
  await demo.signIn(page);
  await approveTailor(page);
  await expect(page.getByText("Tailor is now approved.")).toBeVisible();
  const kept = await page.evaluate(() => ({
    local: { ...localStorage },
    session: { ...sessionStorage },
    cookie: document.cookie,
    url: location.href,
  }));
  expect(kept).toEqual({ local: {}, session: {}, cookie: "", url: `${demo.origin}/coordinator` });
  const script = await page.locator("script[src]").getAttribute("src");
  const bundle = await (await page.request.get(demo.origin + script)).text();
  expect(bundle).not.toContain(demo.secret);
  expect(bundle).not.toMatch(/GEMINI_API_KEY|sim-tailor|sim-bakery/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("You’re signed out.")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Tailor");
});

test("E7 slow reading never blocks a decision, and late suggestions are dropped", async ({
  page,
  demo,
}) => {
  await demo.signIn(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/draft", async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  let reviews = 0;
  page.on("request", (r) => r.url().endsWith("/review") && reviews++);
  await page.getByRole("button", { name: "Review Tailor" }).click();
  await page.getByRole("button", { name: "Conditional example" }).click();
  await page.getByRole("button", { name: "Extract terms" }).click();
  await expect(page.getByRole("button", { name: "Reading the message…" })).toBeDisabled();
  await page.getByRole("button", { name: "Withdraw Tailor" }).click();
  await page.getByRole("button", { name: "Confirm: withdraw" }).dblclick();
  await expect(page.getByText("Tailor is now withdrawn.")).toBeVisible();
  release();
  await page.getByRole("button", { name: "Review Tailor" }).click();
  await expect(page.getByText("Suggestion only")).toHaveCount(0);
  expect(reviews).toBe(1);
});

test("E7 a lost answer shows the latest record instead of sending again", async ({
  page,
  demo,
}) => {
  await demo.signIn(page);
  let reviews = 0;
  // The server records the decision, but its answer never arrives.
  await page.route("**/review", async (route) => {
    reviews++;
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: "Review Bakery" }).click();
  await page.getByRole("button", { name: "Withdraw Bakery" }).click();
  await page.getByRole("button", { name: "Confirm: withdraw" }).click();
  await expect(page.getByRole("alert")).toContainText("We didn’t get an answer.");
  await expect(page.getByText("Revision 2", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Reopen Bakery" })).toBeVisible();
  expect(reviews).toBe(1);
});

test("E7 an ended session clears private data and says so", async ({ page, demo }) => {
  await demo.signIn(page);
  await page.getByRole("button", { name: "Review Tailor" }).click();
  demo.reset();
  await page.getByRole("button", { name: "Withdraw Tailor" }).click();
  await page.getByRole("button", { name: "Confirm: withdraw" }).click();
  await expect(page.getByRole("alert")).toContainText("Your session has ended.");
  await expect(page.locator("body")).not.toContainText("Tailor");
});
