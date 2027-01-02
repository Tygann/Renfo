import { expect, test } from "@playwright/test";
import { enterGuild, gid } from "./fixtures/guild-activity.js";
test("Guild events choose a faire and timezone, confirm one RSVP, and open event from feed", async ({
  page,
}) => {
  test.setTimeout(45000);
  const year = new Date().getUTCFullYear() + 1;
  let event = null,
    writes = 0;
  await page.route("**/api/guild-feed", (r) =>
    r.fulfill({
      json: {
        items: event
          ? [
              {
                id: event.id,
                kind: "event",
                authorId: "owner",
                username: "Fixture",
                body: event.title,
                createdAt: "2026-12-29T16:00:00Z",
                revision: 1,
                pinned: false,
                canEdit: true,
                canDelete: true,
                canPin: true,
              },
            ]
          : [],
      },
    }),
  );
  await page.route("**/api/guild-events", (r) => {
    const b = r.request().postDataJSON();
    expect(b.guildId).toBe(gid);
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    if (b.op === "list") return r.fulfill({ json: { items: event ? [event] : [] } });
    if (b.op === "detail") return r.fulfill({ json: { event } });
    if (b.op === "create") {
      expect(b.festivalId).toBe(2);
      expect(b.timezone).toBe("America/Chicago");
      expect(b.meetingPoint).toEqual({ latitude: 30, longitude: -97 });
      expect(b.startsAt).toBe(`${year}-04-02T04:00:00.000Z`);
      expect(b.endsAt).toBe(`${year}-04-02T07:00:00.000Z`);
      writes++;
      event = {
        id: b.itemId,
        title: b.title,
        festivalId: 2,
        festivalName: "Mock Festival Two",
        timezone: b.timezone,
        startsAt: b.startsAt,
        endsAt: b.endsAt,
        meetingSpot: b.meetingSpot,
        meetingPoint: b.meetingPoint,
        shareResponse: false,
        attendees: [],
        moreAttendees: false,
        cancelled: false,
        revision: 1,
        canManage: true,
        canReport: false,
        response: null,
        counts: { going: 0, maybe: 0, notGoing: 0 },
      };
      return r.fulfill({ json: { ok: true, id: b.itemId } });
    }
    if (b.op === "rsvp") {
      writes++;
      expect(b.response).toBe("going");
      expect(b.shareResponse).toBe(true);
      event = {
        ...event,
        response: "going",
        shareResponse: true,
        attendees: [{ id: "owner", username: "Fixture User", response: "going" }],
        counts: { going: 1, maybe: 0, notGoing: 0 },
      };
      return r.fulfill({ json: { ok: true, id: b.itemId } });
    }
    return r.fulfill({ status: 599, json: {} });
  });
  await enterGuild(page);
  await page.getByRole("tab", { name: "Events", exact: true }).click();
  const events = page.getByRole("region", { name: "Guild events" });
  await expect(events.getByText("No upcoming guild events.")).toBeVisible();
  await events.getByRole("button", { name: "Create Event", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Create Event", exact: true });
  await expect(editor).toBeVisible();
  await editor.getByLabel("Event title").fill("Campfire");
  await editor.getByRole("combobox", { name: "Faire", exact: true }).selectOption("2");
  await editor
    .getByRole("combobox", { name: "Timezone", exact: true })
    .selectOption("America/Chicago");
  await editor.getByLabel("Starts").fill(`${year}-04-01T23:00`);
  await editor.getByLabel("Ends").fill(`${year}-04-02T02:00`);
  await editor.getByLabel("Meeting spot").fill("Camp pavilion");
  await editor.getByLabel("Latitude").fill("30");
  await editor.getByLabel("Longitude").fill("-97");
  await page.evaluate(() => {
    Object.defineProperty(globalThis.document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(editor).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(globalThis.document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(editor.getByLabel("Event title")).toHaveValue("Campfire");
  await expect(editor.getByLabel("Meeting spot")).toHaveValue("Camp pavilion");
  await expect(editor.getByLabel("Latitude")).toHaveValue("30");
  await expect(editor.getByLabel("Longitude")).toHaveValue("-97");
  await expect(editor.getByRole("combobox", { name: "Faire", exact: true })).toHaveValue(
    "2",
  );
  expect(writes).toBe(0);
  await editor.getByRole("button", { name: "Create Event", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await events.getByRole("button", { name: "Campfire", exact: true }).click();
  await expect(events.getByText("Camp pavilion")).toBeVisible();
  await expect(events.getByRole("link", { name: "View Meeting Point" })).toHaveAttribute(
    "href",
    /https:\/\/maps.apple.com/,
  );
  await expect(
    events.getByLabel("Share my response with Guild members"),
  ).not.toBeChecked();
  await events.getByLabel("Share my response with Guild members").check();
  await events.getByRole("button", { name: "Going", exact: true }).click();
  await expect(
    events.getByRole("button", { name: "Going", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(writes).toBe(2);
  await expect(events.getByRole("region", { name: "Shared Responses" })).toContainText(
    "Fixture User",
  );
  await events.getByLabel("Include a reminder one hour before").check();
  const download = page.waitForEvent("download");
  await events.getByRole("button", { name: "Add to Calendar" }).click();
  expect((await download).suggestedFilename()).toBe("renfo-event.ics");
  await page.getByRole("tab", { name: "Feed", exact: true }).click();
  await page.getByRole("button", { name: "View Event", exact: true }).click();
  await expect(events.getByText("Camp pavilion")).toBeVisible();
  await expect(
    events.getByRole("button", { name: "Going", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});
