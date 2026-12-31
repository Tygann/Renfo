/* global window, document */
import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

for (const width of [390, 1280]) {
  test(`support details are local and explicitly shared at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 760 });
    await stubMobileApp(page);
    await page.addInitScript(() => {
      window.supportCopyCalls = [];
      window.supportLocationCalls = 0;
      window.supportPermissionCalls = 0;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (value) => {
            window.supportCopyCalls.push(value);
          },
        },
      });
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition() {
            window.supportLocationCalls++;
          },
          watchPosition() {
            window.supportLocationCalls++;
          },
        },
      });
      if (navigator.permissions) {
        const query = navigator.permissions.query.bind(navigator.permissions);
        navigator.permissions.query = (descriptor) => {
          if (descriptor.name === "geolocation") window.supportPermissionCalls++;
          return query(descriptor);
        };
      }
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          "Mozilla/5.0 (Linux; Android 15; Private-Device-123) Chrome/123.0 Mobile Safari/537",
      });
    });
    await page.goto("/");
    await page.evaluate(() => {
      for (const [name, content] of [
        ["renfo-build", "0123456789abcdef0123"],
        ["renfo-build-number", "481"],
      ]) {
        const meta = document.createElement("meta");
        meta.name = name;
        meta.content = content;
        document.head.append(meta);
      }
      localStorage.setItem("support-test-secret", "SECRET_ACCOUNT_TOKEN");
      window.history.replaceState(null, "", "/?invite=SECRET_INVITE_TOKEN");
    });
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    const button = page.getByRole("button", { name: "Contact Support", exact: true });
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("link", { name: "Open Email" })).toHaveCount(0);
    const before = await page.evaluate(() => ({
      location: window.supportLocationCalls,
      permission: window.supportPermissionCalls,
    }));
    await button.click();
    const summary = page.getByRole("textbox", { name: "Support summary" });
    const email = page.getByRole("link", { name: "Open Email" });
    const include = page.getByRole("switch", { name: "Include summary in email" });
    await expect(summary).toBeVisible();
    await expect(summary).toHaveValue(/Build 481/);
    await expect(summary).toHaveValue(/Revision 0123456789/);
    await expect(summary).toHaveValue(/Device class: Phone/);
    await expect(summary).not.toHaveValue(/SECRET|Private-Device|Chrome\/123/);
    await expect(include).not.toBeChecked();
    await expect(email).toHaveAttribute(
      "href",
      "mailto:support@renfo.app?subject=Renfo%20Web%20Support",
    );
    await expect(page.locator("#settingsRootView")).toBeVisible();
    const box = await page.getByRole("region", { name: "Support details" }).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    if (process.env.RENFO_SUPPORT_CAPTURE === "1") {
      await page.screenshot({ path: testInfo.outputPath("support-preview.png") });
    }
    await page.getByRole("button", { name: "Copy summary" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Support summary copied." }),
    ).toBeVisible();
    expect(await page.evaluate(() => window.supportCopyCalls)).toEqual([
      await summary.inputValue(),
    ]);
    await include.check();
    const href = await email.getAttribute("href");
    expect(new URL(href).searchParams.get("body")).toContain(await summary.inputValue());
    expect(new URL(href).searchParams.get("body")).not.toContain("SECRET");
    // Intercept the external composer intentionally; do not send or open
    // actual email while verifying the explicit native link.
    await page.evaluate(() => {
      window.supportEmailOpened = [];
      document.addEventListener(
        "click",
        (event) => {
          const link = event.target.closest?.("a[href^='mailto:']");
          if (link) {
            event.preventDefault();
            window.supportEmailOpened.push(link.href);
          }
        },
        true,
      );
    });
    expect(await page.evaluate(() => window.supportEmailOpened)).toEqual([]);
    await email.click();
    expect(await page.evaluate(() => window.supportEmailOpened)).toEqual([href]);
    expect(
      await page.evaluate(() => ({
        location: window.supportLocationCalls,
        permission: window.supportPermissionCalls,
      })),
    ).toEqual(before);
    await page.locator("#authCloseBtn").click();
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    await expect(include).not.toBeChecked();
  });
}

test("clipboard denial leaves selected summary available and offline display is accurate", async ({
  page,
  context,
}) => {
  await stubMobileApp(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Denied");
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings", exact: true }).click();
  await page.getByRole("button", { name: "Contact Support", exact: true }).click();
  await context.setOffline(true);
  const summary = page.getByRole("textbox", { name: "Support summary" });
  await expect(summary).toHaveValue(/Connection: Offline/);
  await page.getByRole("button", { name: "Copy summary" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Couldn’t copy automatically." }),
  ).toBeVisible();
  expect(
    await summary.evaluate((node) => [node.selectionStart, node.selectionEnd]),
  ).toEqual([0, (await summary.inputValue()).length]);
  await expect(
    page.getByRole("switch", { name: "Include summary in email" }),
  ).not.toBeChecked();
  await context.setOffline(false);
});
