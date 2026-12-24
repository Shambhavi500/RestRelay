import { AxeBuilder } from "@axe-core/playwright";
import { type Browser, type Page, expect, test as base } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const binary = join(root, "target/debug", process.platform === "win32" ? "restrelay.exe" : "restrelay");

export type Demo = {
  origin: string;
  secret: string;
  reset: () => void;
  signIn: (page: Page) => Promise<void>;
  /** A separate browser context whose tabs get no BroadcastChannel hints. */
  isolated: (browser: Browser) => Promise<Page>;
};

export const test = base.extend<{ fresh: void }, { demo: Demo }>({
  demo: [
    async ({}, use, info) => {
      if (!existsSync(binary)) throw new Error("Run cargo build first.");
      const dir = mkdtempSync(join(tmpdir(), "restrelay-e2e-"));
      mkdirSync(join(dir, "var"));
      const port = 8190 + info.parallelIndex;
      const origin = `http://127.0.0.1:${port}`;
      const secret = randomBytes(12).toString("hex");
      const env = {
        ...process.env,
        RESTRELAY_BIND: `127.0.0.1:${port}`,
        RESTRELAY_ORIGIN: origin,
        RESTRELAY_MODE: "simulation",
        RESTRELAY_DB: "var/test.sqlite3",
        RESTRELAY_WEB: join(root, "web/dist"),
        RESTRELAY_REVIEWER_SECRET: secret,
        RESTRELAY_DRAFT_MODE: "local",
        RUST_LOG: "off",
      };
      const server = spawn(binary, ["serve"], { cwd: dir, env, stdio: "ignore" });
      const ready = async () => {
        try {
          return (await fetch(`${origin}/health`)).ok;
        } catch {
          return false;
        }
      };
      await expect.poll(ready, { timeout: 10_000 }).toBe(true);
      await use({
        origin,
        secret,
        reset: () => {
          execFileSync(binary, ["reset-demo", "--confirm", "simulation"], { cwd: dir, env });
        },
        signIn: async (page) => {
          await page.goto(`${origin}/coordinator`);
          await page.getByLabel("Reviewer secret").fill(secret);
          await page.getByRole("button", { name: "Sign in" }).click();
          await expect(page.getByRole("heading", { name: "Messages from shops" })).toBeVisible();
        },
        isolated: async (browser) => {
          const page = await (await browser.newContext()).newPage();
          await page.addInitScript(() => Reflect.deleteProperty(window, "BroadcastChannel"));
          return page;
        },
      });
      const closed = new Promise((done) => server.once("exit", done));
      server.kill();
      await closed;
      rmSync(dir, { recursive: true, force: true });
    },
    { scope: "worker" },
  ],
  fresh: [
    async ({ demo }, use) => {
      demo.reset();
      await use();
    },
    { auto: true },
  ],
});

export const verdict = (page: Page) => page.locator("#verdict");
export const WARNING = "The walk home has a long stretch with no seat.";
export const FITS = "Yes, you can sit down often enough on both walks.";

export const press = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" }).click();

/** Picks an answer and moves on. */
export async function choose(page: Page, label: string | RegExp, next = "Next") {
  await page.getByRole("radio", { name: label }).check();
  await press(page, next);
}

export async function showExample(page: Page, origin: string) {
  await page.goto(origin);
  await press(page, "Show me an example");
  await expect(verdict(page)).toBeVisible();
}

export async function openSeat(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Coordinator" }).getByText("Seats").click();
  await page.getByRole("link", { name: `Open ${name}` }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

export async function fillTerms(page: Page) {
  await page.getByLabel("People can sit from").fill("11:00");
  await page.getByLabel("Until", { exact: true }).fill("12:00");
  await page.getByLabel("This check lasts until").fill("12:00");
  await page.getByLabel("Cost to sit").selectOption("free");
}

export async function tickRecords(page: Page) {
  await page.getByLabel("The times above match this record").check();
  await page.getByLabel("The host agreed to be shown").check();
}

export async function approveTailor(page: Page) {
  await openSeat(page, "Tailor");
  await fillTerms(page);
  await tickRecords(page);
  await press(page, "Approve Tailor");
}

export async function withdraw(page: Page, name: string) {
  await openSeat(page, name);
  await press(page, `Take off the list (${name})`);
  await press(page, "Yes, take off the list");
}

export async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
}

/** Controls smaller than 48 by 48 CSS pixels, clipped text and any sideways scroll. */
export async function layoutProblems(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => {
    const problems: string[] = [];
    const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (over > 0) problems.push(`page is ${over}px too wide`);
    for (const node of document.querySelectorAll<HTMLElement>(
      "button, select, textarea, input, summary, a:not(.skip-link)",
    )) {
      const target = node.matches('[type="checkbox"], [type="radio"]') ? node.closest("label")! : node;
      const box = target.getBoundingClientRect();
      const name = target.textContent || target.id;
      if (box.width && (box.height < 47.5 || box.width < 47.5)) {
        problems.push(`${name}: ${box.width}x${box.height}`);
      }
      if (box.width && (box.left < -1 || box.right > window.innerWidth + 1)) {
        problems.push(`${name} runs off the screen`);
      }
      if (target.scrollWidth > target.clientWidth + 2 && target.clientWidth) {
        problems.push(`${name} is wider than its box`);
      }
    }
    return problems;
  });
}
