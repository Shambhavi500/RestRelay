import { expect } from "@playwright/test";
import {
  FITS,
  WARNING,
  accessible,
  approveTailor,
  choose,
  expectVerdict,
  fillTerms,
  openSeat,
  press,
  showExample,
  test,
  tickRecords,
  withdraw,
} from "./helpers";

const APPROVED = "Tailor: shown to walkers.";

test("F7 the whole demonstration replays twice from a reset", async ({ browser, page, demo }) => {
  const walker = await demo.isolated(browser);
  for (let run = 0; run < 2; run++) {
    demo.reset();
    await walker.goto(`${demo.origin}/`);
    await walker.evaluate(() => sessionStorage.clear());
    await showExample(walker, demo.origin);
    await expectVerdict(walker, WARNING);

    // The reset ended the previous reviewer session.
    await page.goto(`${demo.origin}/coordinator`);
    await expect(page.getByLabel("Reviewer secret")).toBeVisible();
    await demo.signIn(page);

    // An unclear message is only ever a suggestion.
    await openSeat(page, "Tailor");
    await page.getByText("Read a written message with AI").click();
    await press(page, "Unclear example");
    await press(page, "Read this message");
    await expect(page.getByText("A person needs to decide.")).toBeVisible();
    await expect(page.getByText("Local trained model, intent only")).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve Tailor" })).toBeDisabled();
    await accessible(page);

    // Changing the message drops the old suggestion and both ticks.
    await page.getByLabel("The host agreed to be shown").check();
    await press(page, "Clear example");
    await expect(page.getByText("A person needs to decide.")).toHaveCount(0);
    await expect(page.getByLabel("The host agreed to be shown")).not.toBeChecked();

    await approveTailor(page);
    await expect(page.getByText(APPROVED)).toBeVisible();
    await accessible(page);
    await press(walker, "Check again");
    await expectVerdict(walker, FITS);
    await expect(walker.getByText("Both walks together: 500 metres")).toBeVisible();
    await expect(walker.getByText("You need the seats at the bakery and the tailor.")).toBeVisible();

    await withdraw(page, "Tailor");
    await expect(page.getByText("Tailor: taken off the list.")).toBeVisible();
    await press(walker, "Check again");
    await expectVerdict(walker, WARNING);
    await expect(walker.locator("body")).not.toContainText("Tailor");

    await page.getByRole("link", { name: "History" }).click();
    await expect(page.getByText(/From “waiting for a check” to “shown to walkers”/)).toBeVisible();
    await accessible(page);
  }
});

test("a shop’s offer goes from its own words to a walker’s trip, and off again", async ({
  browser,
  page,
  demo,
}) => {
  const walker = await demo.isolated(browser);
  await showExample(walker, demo.origin);
  await expectVerdict(walker, WARNING);

  const shop = await demo.isolated(browser);
  await shop.goto(`${demo.origin}/offer`);
  await choose(shop, /Offer a seat at my shop/);
  await press(shop, "Next");
  await expect(shop.getByRole("alert")).toContainText("Enter the name of your shop.");
  await shop.getByLabel("Shop name").fill("Tailor");
  await press(shop, "Next");
  await choose(shop, /11\sam/);
  await choose(shop, /12\snoon/);
  await accessible(shop);
  await choose(shop, /No, they need to buy/);
  await expect(shop.getByRole("alert")).toContainText("only list seats that are free");
  await choose(shop, /Yes, anyone can sit/);
  await press(shop, "Send my message");
  await expect(shop.getByRole("alert")).toContainText("Tick the box");
  await shop.getByLabel(/RestRelay may show my shop/).check();
  await accessible(shop);
  await press(shop, "Send my message");
  await expect(shop.getByText("Nothing on the site has changed yet.")).toBeVisible();
  await expect(walker.locator("body")).not.toContainText("Tailor");

  await demo.signIn(page);
  await expect(page.getByText(/Offers a free seat from 11\sam to 12\snoon/)).toBeVisible();
  await accessible(page);
  await page.getByRole("link", { name: "Deal with this message from Tailor" }).click();
  await expect(page.getByLabel("People can sit from")).toHaveValue("11:00");
  await expect(page.getByLabel("The host agreed to be shown")).not.toBeChecked();
  await tickRecords(page);
  await press(page, "Approve Tailor");
  await expect(page.getByText(APPROVED)).toBeVisible();
  await expect(page.getByRole("link", { name: "Messages (0)" })).toBeVisible();
  await press(walker, "Check again");
  await expectVerdict(walker, FITS);

  await shop.goto(`${demo.origin}/offer`);
  await choose(shop, /Take my seat off the list/);
  await shop.getByLabel("Shop name").fill("tailor");
  await press(shop, "Next");
  await press(shop, "Send my message");
  await expect(shop.getByText("Thank you. We have your message.")).toBeVisible();
  await page.goto(`${demo.origin}/coordinator`);
  await page.getByRole("link", { name: /Deal with this/ }).click();
  await expect(page.getByText("This shop asked to be taken off the list.")).toBeVisible();
  await press(page, "Take off the list (Tailor)");
  await press(page, "Yes, take off the list");
  await expect(page.getByText("Tailor: taken off the list.")).toBeVisible();
  await press(walker, "Check again");
  await expectVerdict(walker, WARNING);
});

test("an unknown shop’s message can only be put away", async ({ browser, page, demo }) => {
  const shop = await demo.isolated(browser);
  await shop.goto(`${demo.origin}/offer`);
  await choose(shop, /Take my seat off the list/);
  await shop.getByLabel("Shop name").fill("Hat maker");
  await press(shop, "Next");
  await press(shop, "Send my message");
  await expect(shop.getByText("Thank you. We have your message.")).toBeVisible();
  await demo.signIn(page);
  await expect(page.getByText("This shop isn’t on a checked walk yet,")).toBeVisible();
  await press(page, "Put away the message from Hat maker");
  await expect(page.getByText("No messages are waiting.", { exact: false })).toBeVisible();
});

test("U02 a separate walker notices changes on focus without tab events", async ({
  browser,
  page,
  demo,
}) => {
  const walker = await demo.isolated(browser);
  await showExample(walker, demo.origin);
  await expectVerdict(walker, WARNING);
  await demo.signIn(page);
  await approveTailor(page);
  await expect(page.getByText(APPROVED)).toBeVisible();
  await walker.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expectVerdict(walker, FITS);
  await expect(
    walker.getByRole("status").filter({ hasText: "Your answer has changed." }),
  ).toHaveCount(1);
});

test("U06 a seat left out and then withdrawn stays out without its name", async ({
  browser,
  page,
  demo,
}) => {
  await demo.signIn(page);
  await approveTailor(page);
  await expect(page.getByText(APPROVED)).toBeVisible();
  const walker = await demo.isolated(browser);
  await showExample(walker, demo.origin);
  await expectVerdict(walker, FITS);
  await press(walker, "Don’t use the seat at the tailor");
  await expectVerdict(walker, WARNING);
  await withdraw(page, "Tailor");
  await expect(page.getByText("Tailor: taken off the list.")).toBeVisible();
  await walker.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(walker.getByText("A place you left out", { exact: true })).toBeVisible();
  await expect(walker.locator("body")).not.toContainText(/tailor/i);
  await press(walker, /Use it again/);
  await expect(walker.getByText("A place you left out", { exact: true })).toHaveCount(0);
  await expectVerdict(walker, WARNING);
});

test("E7 a stale approval is compared, not repeated", async ({ browser, page, demo }) => {
  const other = await demo.isolated(browser);
  await demo.signIn(page);
  await demo.signIn(other);
  await openSeat(page, "Tailor");
  await fillTerms(page);
  await tickRecords(page);

  await openSeat(other, "Bakery");
  await press(other, "Put on hold (Bakery)");
  await press(other, "Yes, put on hold");
  await expect(other.getByText("Bakery: on hold.")).toBeVisible();

  await press(page, "Approve Tailor");
  await expect(page.getByRole("alert")).toContainText("Another decision was recorded first.");
  await expect(page.getByRole("alert")).toContainText("Tailor is “waiting for a check”");
  await expect(page.getByLabel("People can sit from")).toHaveValue("11:00");
  await expect(page.getByLabel("The times above match this record")).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Approve Tailor" })).toBeDisabled();
  await tickRecords(page);
  await press(page, "Approve Tailor");
  await expect(page.getByText("This is change number 3.")).toBeVisible();
});

test("U04 the coordinator can work by keyboard and cancel a removal", async ({ page, demo }) => {
  await demo.signIn(page);
  await openSeat(page, "Bakery");
  const remove = page.getByRole("button", { name: "Take off the list (Bakery)" });
  await remove.press("Enter");
  await expect(page.getByLabel("Why? Take off the list: Bakery")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(remove).toBeFocused();
  await expect(page.locator(".state")).toHaveText("Shown to walkers");
});

test("a removed seat can be checked again from the same page", async ({ page, demo }) => {
  await demo.signIn(page);
  await withdraw(page, "Bakery");
  await expect(page.getByText("Bakery: taken off the list.")).toBeVisible();
  await openSeat(page, "Bakery");
  await press(page, "Start a new check (Bakery)");
  await expect(page.locator(".state")).toHaveText("Waiting for a check");
  await expect(page.getByRole("heading", { name: "1. What the shop says" })).toBeVisible();
});

test("U05 nothing private reaches storage, addresses or the public bundle", async ({
  page,
  demo,
}) => {
  await showExample(page, demo.origin);
  await demo.signIn(page);
  await approveTailor(page);
  await expect(page.getByText(APPROVED)).toBeVisible();
  const kept = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    trip: sessionStorage.getItem("restrelay-trip"),
    cookie: document.cookie,
    url: location.href,
  }));
  expect(kept).toMatchObject({
    session: ["restrelay-trip"],
    cookie: "",
    url: `${demo.origin}/coordinator/seats`,
  });
  expect(kept.local.filter((key) => key !== "restrelay-look")).toEqual([]);
  expect(kept.trip).not.toMatch(/tailor|csrf/i);
  const script = await page.locator("script[src]").getAttribute("src");
  const bundle = await (await page.request.get(demo.origin + script)).text();
  expect(bundle).not.toContain(demo.secret);
  expect(bundle).not.toMatch(/GEMINI_API_KEY|sim-tailor|sim-bakery/);
  await press(page, "Sign out");
  await expect(page.getByText("You are signed out.")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Tailor");
  await page.goBack();
  await expect(page.getByLabel("Reviewer secret")).toBeVisible();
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
  await openSeat(page, "Tailor");
  await page.getByText("Read a written message with AI").click();
  await press(page, "Unclear example");
  await press(page, "Read this message");
  await expect(page.getByRole("button", { name: "Reading…" })).toBeDisabled();
  await press(page, "Take off the list (Tailor)");
  await page.getByRole("button", { name: "Yes, take off the list" }).dblclick();
  await expect(page.getByText("Tailor: taken off the list.")).toBeVisible();
  release();
  await openSeat(page, "Tailor");
  await expect(page.getByText("This is only a suggestion.")).toHaveCount(0);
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
  await withdraw(page, "Bakery");
  await expect(page.getByRole("alert")).toContainText("We didn’t get an answer.");
  await expect(page.locator(".state")).toHaveText("Taken off the list");
  await expect(page.getByRole("button", { name: "Start a new check (Bakery)" })).toBeVisible();
  expect(reviews).toBe(1);
});

test("E7 an ended session clears private data and says so", async ({ page, demo }) => {
  await demo.signIn(page);
  await openSeat(page, "Tailor");
  demo.reset();
  await press(page, "Take off the list (Tailor)");
  await press(page, "Yes, take off the list");
  await expect(page.getByRole("alert")).toContainText("Your session has ended.");
  await expect(page.locator("body")).not.toContainText("Tailor");
});
