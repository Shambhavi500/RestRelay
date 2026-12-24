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
