import { expect } from "@playwright/test";
import {
  FITS,
  WARNING,
  accessible,
  choose,
  expectVerdict,
  layoutProblems,
  press,
  showExample,
  test,
  verdict,
} from "./helpers";

test("plans a trip one question at a time, then takes a time that works", async ({
  page,
  demo,
}) => {
  const plans: string[] = [];
  page.on("request", (r) => r.url().endsWith("/plan") && plans.push(r.postData() ?? ""));
  await page.goto(demo.origin);
  await accessible(page);
  await page.getByRole("main").getByRole("link", { name: "Plan my trip" }).click();

  // Nothing is chosen for you, and leaving a question empty says so.
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await press(page, "Next");
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(page.getByRole("alert")).toContainText("Choose where you are going.");
  await accessible(page);
  await choose(page, "Pharmacy");
  await expect(page.getByText("Question 2 of 6")).toBeVisible();
  await accessible(page);
  await choose(page, /140/);
  await accessible(page);
  await choose(page, /No, avoid stairs/);
  await choose(page, /10\sam/);
  await choose(page, "15 minutes");
  await accessible(page);
  await choose(page, /11:30\sam/);

  await expect(page.getByRole("heading", { name: "Is this right?" })).toBeVisible();
  await accessible(page);
  expect(plans).toHaveLength(0);
  await page.getByRole("link", { name: "Check my walks" }).click();
  await expectVerdict(page, WARNING);
  await expect(page.getByText("The bakery stops offering a seat at 11 am.")).toBeVisible();
  await expect(page.getByText("Both walks together: 460 metres")).toBeVisible();
  await accessible(page);

  await press(page, /Walk home at 10:30/);
  await expectVerdict(page, FITS);
  await expect(verdict(page)).toBeFocused();
  const last = JSON.parse(plans.at(-1)!).trip;
  expect([last.max_gap_m, last.out, last.back]).toEqual([
    140,
    ["10:00", "10:15"],
    ["10:30", "10:45"],
  ]);
  await accessible(page);
  await press(page, /Go back to walking home at 11:30/);
  await expectVerdict(page, WARNING);
});

test("changes one answer from the check page and comes straight back", async ({ page, demo }) => {
  await showExample(page, demo.origin);
  await page.getByRole("link", { name: "Change my answers" }).click();
  await page.getByRole("link", { name: "Change how far you can walk" }).click();
  await expect(page.getByRole("radio", { name: /140/ })).toBeChecked();
  await choose(page, /240/);
  await expect(page.getByRole("heading", { name: "Is this right?" })).toBeVisible();
  await page.getByRole("link", { name: "Change the limit for both walks" }).click();
  await choose(page, /No more than 440/, "Save");
  await page.getByRole("link", { name: "Check my walks" }).click();
  await expect(verdict(page)).toContainText(/total limit|often enough/);

  // A later start makes the old walk home impossible, so it is asked again.
  await page.goto(`${demo.origin}/trip/leave`);
  await choose(page, /12\snoon/);
  await expect(page.getByRole("heading", { name: /walk home\?/ })).toBeVisible();

  // The browser's own Back button walks back through the questions.
  await page.goBack();
  await expect(page.getByRole("heading", { name: "When will you set off?" })).toBeVisible();
});

test("an address in the middle of the questions starts where it can", async ({ page, demo }) => {
  await page.goto(`${demo.origin}/trip/answer`);
  await expect(page).toHaveURL(`${demo.origin}/trip/where`);
  await page.goto(`${demo.origin}/trip/home`);
  await expect(page).toHaveURL(`${demo.origin}/trip/leave`);
  await page.goto(`${demo.origin}/trip/nonsense`);
  await expect(page.getByRole("heading", { name: "We can’t find that page." })).toBeVisible();
});

for (const place of ["Pharmacy", "Market", "Health centre"]) {
  test(`the ${place} can be reached from its list of seats`, async ({ page, demo }) => {
    await page.goto(`${demo.origin}/places`);
    await accessible(page);
    await press(page, `Plan a trip to the ${place.toLowerCase()}`);
    await choose(page, /180/);
    await choose(page, /No, avoid stairs/);
    await choose(page, /10:30\sam/);
    await choose(page, "20 minutes");
    await choose(page, /2\spm/);
    await page.getByRole("link", { name: "Check my walks" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      `Your trip to the ${place.toLowerCase()}`,
    );
    await expect(verdict(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Walking home" })).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
  });
}

test("leaves out a seat and puts it back", async ({ page, demo }) => {
  await showExample(page, demo.origin);
  await press(page, "Don’t use the seat at the bakery");
  await expectVerdict(page, "Both walks have a long stretch with no seat.");
  await expect(page.getByText("You asked us not to use this seat.")).toBeVisible();
  await accessible(page);
  await press(page, /Use it again/);
  await expectVerdict(page, WARNING);
});

test("U03 goes stale offline and recovers", async ({ page, demo, context }) => {
  await showExample(page, demo.origin);
  await press(page, /Walk home at 10:30/);
  await expectVerdict(page, FITS);
  await context.setOffline(true);
  await expect(page.getByText("We couldn’t check these seats again just now.")).toBeVisible();
  await expect(verdict(page)).toHaveText(`Earlier answer: ${FITS}`);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText("This answer is out of date.")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await context.setOffline(false);
  await expectVerdict(page, FITS);
});

test("text size and contrast apply everywhere and are remembered", async ({ page, demo }) => {
  await page.goto(`${demo.origin}/settings`);
  await accessible(page);
  const size = () =>
    page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const before = await size();
  await page.getByRole("radio", { name: "Largest" }).check();
  await page.getByRole("radio", { name: /Black and white/ }).check();
  expect(await size()).toBeGreaterThan(before * 1.3);
  await accessible(page);
  await showExample(page, demo.origin);
  expect(await size()).toBeGreaterThan(before * 1.3);
  await accessible(page);
});

test("help and unknown pages lead somewhere useful", async ({ page, demo }) => {
  await page.goto(`${demo.origin}/help`);
  await page.getByText("Who checks the seats?").click();
  await expect(page.getByText(/A coordinator, who is a real person/)).toBeVisible();
  await accessible(page);
  await page.getByRole("navigation", { name: "Main menu" }).getByText("Places").first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Places to sit" })).toBeFocused();
});

for (const [name, width] of [
  ["small phone and 400% zoom", 320],
  ["200% zoom", 640],
  ["tablet", 768],
  ["small laptop", 1024],
  ["desktop", 1440],
] as const) {
  for (const size of ["large", "largest"]) {
    test(`U04 layout holds at ${width}px, ${name}, ${size} text`, async ({ page, demo }) => {
      await page.addInitScript(
        (value) => localStorage.setItem("restrelay-look", JSON.stringify({ size: value, contrast: "standard" })),
        size,
      );
      await page.setViewportSize({ width, height: 800 });
      await showExample(page, demo.origin);
      const problems: Record<string, string[]> = { answer: await layoutProblems(page) };
      for (const path of [
        "",
        "trip/where",
        "trip/distance",
        "trip/leave",
        "trip/check",
        "places",
        "offer",
        "help",
        "settings",
      ]) {
        await page.goto(`${demo.origin}/${path}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        problems[path] = await layoutProblems(page);
      }
      await demo.signIn(page);
      for (const path of ["", "/seats", "/seats/pharmacy/T", "/history"]) {
        await page.goto(`${demo.origin}/coordinator${path}`);
        await expect(page.getByRole("navigation", { name: "Coordinator" })).toBeVisible();
        problems[`coordinator${path}`] = await layoutProblems(page);
        await accessible(page);
      }
      expect(Object.fromEntries(Object.entries(problems).filter(([, list]) => list.length))).toEqual({});
    });
  }
}

test("U04 prints the whole answer without controls", async ({ page, demo }) => {
  await showExample(page, demo.origin);
  await page.emulateMedia({ media: "print" });
  for (const text of [
    "Your trip to the pharmacy",
    "Walking home",
    "No seat on this part",
    "You can sit here from 9 am to 11 am",
    "check again before you leave",
  ]) {
    await expect(page.locator("main").getByText(text).locator("visible=true").first()).toBeVisible();
  }
  await expect(page.locator("nav, .button").locator("visible=true")).toHaveCount(0);
  const pdf = (await page.pdf({ format: "A4" })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});
