import { test, expect } from "@playwright/test";
import { Miniflare } from "miniflare";
import { execFileSync } from "node:child_process";
import { mkdir, copyFile, readFile } from "node:fs/promises";

let runtime, origin;
test.beforeAll(async () => {
  const directory = "build/contact-browser-fixture";
  await mkdir(directory + "/assets", { recursive: true });
  for (const asset of [
    "site.css",
    "site.js",
    "contact-header.txt",
    "icon.png",
    "contact.js",
    "contact.css",
    "contact-form.schema.json",
  ]) {
    await copyFile("site-dist/assets/" + asset, directory + "/assets/" + asset);
  }
  execFileSync("bun", [
    "build",
    "feedback/worker/src/index.ts",
    "--target=browser",
    "--outfile=build/contact-browser-worker.mjs",
  ]);
  runtime = new Miniflare({
    modules: [
      {
        type: "ESModule",
        path: "index.mjs",
        contents: `import worker from './worker.mjs'; export default {fetch(req,env){return worker.fetch(req,{...env,CONTACT_EMAIL:{async send(){return {messageId:'test'}}}})}}`,
      },
      {
        type: "ESModule",
        path: "worker.mjs",
        contents: await readFile("build/contact-browser-worker.mjs", "utf8"),
      },
    ],
    compatibilityDate: "2026-07-30",
    assets: {
      directory,
      binding: "ASSETS",
      routerConfig: {
        has_user_worker: true,
        static_routing: { user_worker: ["/*", "!/assets/*"] },
      },
    },
    bindings: {
      ENVIRONMENT: "local",
      TURNSTILE_SITE_KEY: "test",
      TURNSTILE_SECRET_KEY: "test",
      CONTACT_FROM_EMAIL: "contact@example.test",
      CONTACT_TO_EMAIL: "owner@example.test",
    },
    outboundService: async (req) =>
      Response.json({
        success: (await req.formData()).get("response") === "valid",
      }),
  });
  origin = (await runtime.ready).origin;
});
test.afterAll(async () => {
  await runtime?.dispose();
});

test("contact form fits a phone and preserves the draft across failed verification", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.route("https://challenges.cloudflare.com/**", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `window.turnstile={render(el,options){window.options=options;options.callback('expired');return 'widget'},reset(){window.options.callback('valid')}}`,
    }),
  );
  await page.goto(origin + "/contact/");
  await expect(
    page.getByRole("heading", { name: "Contact the developer" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator('.mobile-navigation button').click();
  await expect(page.locator('a.navigation-item[aria-current="page"]')).toHaveText('Contact');
  await page.keyboard.press('Escape');
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.getByLabel('Your email', {exact:true}).fill('bad@localhost');
  await page.locator('textarea').focus();
  await expect(page.locator('#email-error')).toContainText('complete email');
  await page.getByLabel("Suggestion", { exact: true }).check();
  await page
    .getByLabel("Your email", { exact: true })
    .fill("visitor@example.test");
  const message = page.getByLabel("Your message", { exact: true });
  await message.fill("one ".repeat(2001));
  await expect(message).toHaveAttribute("aria-invalid", "true");
  await message.fill("Please add a setting.");
  await expect(page.locator("#screen-note, #contact-terms")).toHaveCount(0);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator('input[name="acceptedTerms"]')).toBeFocused();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("status")).toContainText("verify again");
  await expect(message).toHaveValue("Please add a setting.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page).toHaveURL(origin + "/#support");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(origin + "/contact/");
  await expect(page.locator(".contact-header[aria-current=page]")).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: "build/contact-page-preview.png",
    fullPage: true,
  });
});
