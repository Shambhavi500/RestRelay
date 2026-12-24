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
          await expect(page.getByRole("heading", { name: "Review seat offers" })).toBeVisible();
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

export const verdict = (page: Page) => page.locator("#result-title");
export const WARNING = "The walk home is 80 m over your preference.";
export const FITS = "Both walks fit your 140 m preference.";

export async function approveTailor(page: Page) {
  await page.getByRole("button", { name: "Review Tailor" }).click();
  await page.getByRole("button", { name: "Clear example" }).click();
  await page.getByLabel("Date", { exact: true }).fill("2026-12-24");
  await page.getByLabel("Available from").fill("11:00");
  await page.getByLabel("Available until").fill("12:00");
  await page.getByLabel("Confirmation valid until").fill("12:00");
  await page.getByLabel("Cost to sit").selectOption("free");
  await page.getByLabel("The terms above match this record").check();
  await page.getByLabel("The host separately agreed to be listed").check();
  await page.getByRole("button", { name: "Approve Tailor" }).click();
}

export async function withdrawTailor(page: Page) {
  await page.getByRole("button", { name: "Review Tailor" }).click();
  await page.getByRole("button", { name: "Withdraw Tailor" }).click();
  await page.getByRole("button", { name: "Confirm: withdraw" }).click();
}

export async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
}

/** Visible controls smaller than 48 by 48 CSS pixels, and any sideways scroll. */
export async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const over = document.documentElement.scrollWidth - window.innerWidth;
    if (over > 0) problems.push(`page is ${over}px too wide`);
    for (const node of document.querySelectorAll<HTMLElement>(
      "button, select, textarea, input, nav a, .jump a, .to-form a, .notice li a",
    )) {
      const target = node.matches('[type="checkbox"]') ? node.closest("label")! : node;
      const box = target.getBoundingClientRect();
      if (box.width && (box.height < 47.5 || box.width < 47.5)) {
        problems.push(`${target.textContent || target.id}: ${box.width}x${box.height}`);
      }
    }
    return problems;
  });
}
