import { expect, it } from "vitest";
import {
  supportEmailLink,
  supportSummary,
} from "../../src/ui/settings/SupportDiagnostics";

it("reports only coarse allowlisted browser, OS, device, build and environment labels", () => {
  const raw =
    "Mozilla/5.0 (Linux; Android 15; SecretPhone-model-12345) Chrome/135.0.0.0 Mobile Safari/537.36";
  const summary = supportSummary({
    userAgent: raw,
    touchPoints: 10,
    online: true,
    standalone: true,
    locationAvailable: true,
    revision: "0123456789abcdef0123",
    build: "481",
  });
  expect(summary.split("\n")).toEqual([
    "Renfo Web",
    "Build 481",
    "Revision 0123456789",
    "Browser: Chrome",
    "Operating system: Android",
    "Device class: Phone",
    "Connection: Browser reports online",
    "Display mode: Standalone app",
    "Browser location capability: Available (permission not checked)",
  ]);
  expect(summary).not.toContain(raw);
  expect(summary).not.toContain("SecretPhone");
  expect(summary).not.toContain("135.0");
});

it("handles iPad desktop UA, browser mode, offline and unknown build without guessing", () => {
  const summary = supportSummary({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.1 Safari/605.1.15",
    touchPoints: 5,
    online: false,
    standalone: false,
    revision: "https://private.invalid/secret",
    build: "token=secret",
  });
  expect(summary).toContain("Browser: Safari");
  expect(summary).toContain("Operating system: iOS / iPadOS");
  expect(summary).toContain("Device class: Tablet");
  expect(summary).toContain("Build unknown");
  expect(summary).toContain("Connection: Offline");
  expect(summary).toContain("Browser (installation not known)");
  expect(summary).not.toMatch(/private|secret|Location capability/i);
});

it.each([
  ["Windows NT 10.0 Chrome/123.0 Safari/537 Edg/123.0", "Edge", "Windows", "Desktop"],
  ["Android 14 Chrome/120.0", "Chrome", "Android", "Tablet"],
  ["iPhone OS 18_0 FxiOS/120 Mobile Safari/605", "Firefox", "iOS / iPadOS", "Phone"],
  ["X11; CrOS Chrome/100.0", "Chrome", "ChromeOS", "Desktop"],
  ["whatever unknown string", "Unknown", "Unknown", "Unknown"],
])("classifies %s without emitting raw identifiers", (userAgent, browser, os, device) => {
  const summary = supportSummary({ userAgent, touchPoints: 0 });
  expect(summary).toContain(`Browser: ${browser}`);
  expect(summary).toContain(`Operating system: ${os}`);
  expect(summary).toContain(`Device class: ${device}`);
  expect(summary).not.toContain(userAgent);
});

it("omits body by default and encodes the explicitly included summary without header injection", () => {
  const plain = new URL(supportEmailLink());
  expect(plain.pathname).toBe("support@renfo.app");
  expect(plain.searchParams.has("body")).toBe(false);
  const included = new URL(supportEmailLink("Renfo Web\nBrowser: Chrome & Firefox"));
  expect(included.searchParams.get("body")).toBe(
    "\n\nSupport summary:\nRenfo Web\nBrowser: Chrome & Firefox",
  );
  expect([...included.searchParams.keys()]).toEqual(["subject", "body"]);
});
