import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import trf from "./fixtures/trf-2026-schedule.json";

test("inline schedule and listing changes submit once and retain the draft on retry", async ({
  page,
}, info) => {
  await stubBadgeApp(page, {
    festivals: [
      {
        ...festival,
        dateBegin: trf.season.start_date,
        dateEnd: trf.season.end_date,
        timeBegin: "09:00",
        timeEnd: "20:00",
      },
    ],
  });
  await page.route("**/api/v1/festivals/1/seasons?*", (r) =>
    r.fulfill({ json: { items: [trf.season], scheduleVersion: 1, nextOffset: null } }),
  );
  const days = structuredClone(trf.openings);
  days[0].closing_time = "18:00:00";
  await page.route("**/api/v1/seasons/*/dates?*", (r) =>
    r.fulfill({ json: { items: days, nextOffset: null } }),
  );
  const metadata = [];
  const keys = [];
  await page.route("**/api/festival-edits", (r) => {
    metadata.push(r.request().postDataJSON());
    const key = r.request().headers()["idempotency-key"];
    expect(key).toMatch(/^[0-9a-f-]{36}$/i);
    keys.push(key);
    return r.fulfill({
      status: metadata.length === 1 ? 400 : 200,
      json:
        metadata.length === 1
          ? { error: "invalid_proposed_changes", message: "Please retry metadata" }
          : { id: key, status: "pending" },
    });
  });
  await page.goto("/");
  await page.locator('[data-id="1"]').click();
  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  await page.locator("#detailOptionsEditBtn").click();
  await expect(page.locator("#detailScheduleEditor [data-openings] button")).toHaveCount(
    17,
  );
  // The always-mounted, closed account deletion dialog is part of the app shell.
  await expect(page.locator("dialog:not(#accountDeleteDialog)")).toHaveCount(0);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(page.locator("#detailScheduleEditor #detailEditDateBegin")).toHaveCount(1);
  await expect(
    page.locator("[data-react-schedule-date-section] #detailEditDateBegin"),
  ).toHaveCount(1);
  await expect(
    page.locator("[data-react-schedule-date-section] #detailEditDateEnd"),
  ).toHaveCount(1);
  await page.locator("#detailScheduleEditor [data-openings] button").first().click();
  await page.locator('[data-composer] [data-field="icon"]').selectOption("crown");
  await page.locator("[data-composer] [data-save]").click();
  await page.locator("#detailEditName").fill("Updated name");
  await page.locator("#detailEditTimeEnd").fill("19:00");
  await page
    .locator("#detailScheduleEditor [data-source]")
    .fill("https://www.texrenfest.com/");
  await page
    .locator("#detailScheduleEditor [data-excerpt]")
    .fill("Fixture correction to usual closing hours.");
  await page.locator("#detailEditSubmitBtn").click();
  await expect(page.locator("#detailEditView")).toContainText("Please retry metadata");
  await page.locator("#detailEditSubmitBtn").click();
  await expect(page.locator("#detailEditView")).toBeHidden();
  expect(metadata).toHaveLength(2);
  expect(keys[0]).not.toBe(keys[1]);
  expect(metadata[1]).toEqual(metadata[0]);
  expect(metadata[0].proposedChanges).toEqual({ name: "Updated name" });
  expect(metadata[0].scheduleProposal.dates).toHaveLength(17);
  expect(metadata[0].scheduleProposal.dates.slice(0, 2).map((row) => row.icon)).toEqual([
    "crown",
    "crown",
  ]);
  expect(metadata[0].scheduleProposal.dates[0].id).toBe(1);
  expect(metadata[0].scheduleProposal.dates[0].closingTime).toBe("18:00:00");
  expect(metadata[0].scheduleProposal.dates[1].closingTime).toBe("19:00");
  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  await page.locator("#detailOptionsEditBtn").click();
  await expect(page.locator("#detailScheduleEditor #detailEditDateBegin")).toHaveCount(1);
  await expect(
    page.locator("[data-react-schedule-date-section] #detailEditDateBegin"),
  ).toHaveCount(1);
  await expect(
    page.locator("[data-react-schedule-date-section] #detailEditDateEnd"),
  ).toHaveCount(1);
  await page.locator("#detailScheduleEditor [data-add]").click();
  await page.locator('[data-composer] [data-field="startDate"]').fill("2026-11-27");
  await page.locator('[data-composer] [data-field="endDate"]').fill("2026-11-29");
  await page.locator('[data-weekdays] input[value="5"]').check();
  await page.locator('[data-weekdays] input[value="6"]').check();
  await page.locator('[data-weekdays] input[value="0"]').check();
  await page.locator('[data-composer] [data-field="theme"]').fill("A new draft event");
  await page.locator("[data-composer] [data-save]").click();
  await expect(page.locator("#detailScheduleEditor [data-openings] button")).toHaveCount(
    20,
  );
  expect(metadata).toHaveLength(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator("#detailScheduleEditor .detailEditSectionTitle")
    .first()
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("inline-edit-mobile.png") });
});

const festival = {
  id: 1,
  slug: "tx-mock-festival-one",
  name: "Mock Festival One",
  address: "123 Test Lane",
  city: "Austin",
  state: "TX",
  zip: "78701",
  latitude: 30.2672,
  longitude: -97.7431,
  dateBegin: "2026-05-14",
  dateEnd: "2026-05-16",
  timeBegin: "10:00",
  timeEnd: "18:00",
  description: "A mocked festival for badge testing.",
  logoKey: "festivals/1/logo.webp",
};

const supabaseStubScript = `
  (() => {
    const session = {
      access_token: "test-access-token",
      user: {
        id: "user-1",
        email: "tester@example.com",
        user_metadata: { username: "Tester" },
      },
    };
    const profile = {
      id: "user-1",
      username: "Tester",
      email: "tester@example.com",
      role: "user",
    };
    window.supabase = {
      createClient() {
        return {
          auth: {
            getSession: async () => ({ data: { session }, error: null }),
            onAuthStateChange: () => ({
              data: {
                subscription: {
                  unsubscribe() {},
                },
              },
            }),
            signInWithPassword: async () => ({ data: { session }, error: null }),
            signOut: async () => ({ error: null }),
          },
          from(table) {
            if (table !== "profiles") {
              return {
                upsert: async () => ({ error: null }),
              };
            }
            return {
              upsert: async () => ({ error: null }),
              select() {
                return {
                  eq() {
                    return {
                      maybeSingle: async () => ({ data: profile, error: null }),
                      single: async () => ({ data: profile, error: null }),
                    };
                  },
                };
              },
              update() {
                return {
                  eq() {
                    return {
                      select() {
                        return {
                          single: async () => ({ data: profile, error: null }),
                        };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      },
    };
  })();
`;

const mapkitStubScript = `
  (() => {
    class Coordinate {
      constructor(latitude, longitude) {
        this.latitude = latitude;
        this.longitude = longitude;
      }
    }
    class CoordinateSpan {
      constructor(latitudeDelta, longitudeDelta) {
        this.latitudeDelta = latitudeDelta;
        this.longitudeDelta = longitudeDelta;
      }
    }
    class CoordinateRegion {
      constructor(center, span) {
        this.center = center;
        this.span = span;
      }
    }
    class Padding {
      constructor(top, right, bottom, left) {
        this.top = top;
        this.right = right;
        this.bottom = bottom;
        this.left = left;
      }
    }
    class MarkerAnnotation {
      constructor(coordinate, options = {}) {
        this.coordinate = coordinate;
        Object.assign(this, options);
      }
    }
    class MockMap {
      constructor() {
        this.region = {
          center: { latitude: 39.5, longitude: -98.35 },
          span: { latitudeDelta: 5, longitudeDelta: 5 },
        };
        this.mapType = "standard";
        this.tracksUserLocation = false;
        this.showsUserLocation = false;
      }
      addEventListener() {}
      addAnnotations() {}
      removeAnnotations() {}
      deselectAnnotation() {}
      selectAnnotation() {}
      showItems(items) {
        const firstItem = Array.isArray(items) ? items[0] : null;
        if (firstItem?.coordinate) {
          this.region = {
            center: firstItem.coordinate,
            span: { latitudeDelta: 0.2, longitudeDelta: 0.2 },
          };
        }
      }
      setCenterAnimated(center) {
        this.region = { ...this.region, center };
      }
      setRegionAnimated(region) {
        this.region = region;
      }
    }
    window.mapkit = {
      loadedLibraries: ["map", "full-map"],
      FeatureVisibility: { Visible: "visible" },
      Coordinate,
      CoordinateSpan,
      CoordinateRegion,
      Padding,
      MarkerAnnotation,
      Map: MockMap,
    };
    window.__mapKitReady = true;
    window.initMapKit?.();
  })();
`;

async function stubBadgeApp(page, options = {}) {
  // Production analytics is deliberately outside deterministic UI fixtures.
  await page.route("https://static.cloudflareinsights.com/**", (route) => route.abort());

  await page.route("https://assets.renfo.app/**/badges/*-enamel-v1.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      path: resolve(
        "assets/images/badges",
        new URL(route.request().url()).pathname.split("/").pop(),
      ),
    }),
  );
  await page.route("**/api/profile", (route) =>
    route.fulfill({
      json: {
        id: "user-1",
        username: "Tester",
        email: "tester@example.com",
        role: options.role ?? "user",
      },
    }),
  );
  // Keep availability checks aligned with the fixture's event dates.
  await page.clock.setFixedTime(new Date("2026-05-14T18:00:00Z"));
  const {
    devBadges = false,
    festivals = [festival],
    initialBadges = [],
    location = { latitude: 30.2672, longitude: -97.7431, accuracy: 18 },
  } = options;
  let badgeAwarded = false;
  let badgeAwardedFestivalId = festival.id;
  let checkInRequestCount = 0;
  const checkInPayloads = [];

  await page.addInitScript(
    ({ disableDevBadges, currentLocation, checkInLocationError }) => {
      globalThis.__RENFO_DISABLE_DEV_BADGES = disableDevBadges;

      try {
        Object.defineProperty(globalThis.Navigator.prototype, "serviceWorker", {
          configurable: true,
          get() {
            return {
              register: async () => ({ scope: "/" }),
              getRegistrations: async () => [],
              controller: null,
            };
          },
        });
      } catch (_) {}

      try {
        Object.defineProperty(globalThis.Navigator.prototype, "geolocation", {
          configurable: true,
          get() {
            return {
              getCurrentPosition(success, failure, requestOptions) {
                if (requestOptions?.maximumAge === 0 && checkInLocationError) {
                  failure({ code: checkInLocationError });
                  return;
                }
                success({
                  timestamp: Date.now(),
                  coords: {
                    latitude: currentLocation.latitude,
                    longitude: currentLocation.longitude,
                    accuracy: currentLocation.accuracy,
                  },
                });
              },
              watchPosition(success) {
                success({
                  coords: {
                    latitude: currentLocation.latitude,
                    longitude: currentLocation.longitude,
                    accuracy: currentLocation.accuracy,
                  },
                });
                return 1;
              },
              clearWatch() {},
            };
          },
        });
      } catch (_) {}

      try {
        Object.defineProperty(globalThis.Navigator.prototype, "permissions", {
          configurable: true,
          get() {
            return {
              query: async () => ({ state: "granted" }),
            };
          },
        });
      } catch (_) {}
    },
    {
      disableDevBadges: !devBadges,
      currentLocation: location,
      checkInLocationError: options.checkInLocationError ?? null,
    },
  );

  await page.route("https://cdn.apple-mapkit.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: mapkitStubScript,
    });
  });

  await page.route(
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: options.guest
          ? supabaseStubScript.replace("data: { session }", "data: { session: null }")
          : supabaseStubScript,
      });
    },
  );

  await page.route("https://assets.renfo.app/festivals/1/logo.webp", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
        0x48, 0x44, 0x52,
      ]),
    });
  });

  await page.route("**/api/festivals", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Cache-Control": "no-store",
        "Last-Modified": "Thu, 14 May 2026 12:00:00 GMT",
        "X-Renfo-Data-State": "live",
      },
      body: JSON.stringify(festivals),
    });
  });

  await page.route("**/api/weather**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ forecastDaily: { days: [] } }),
    });
  });

  await page.route("**/api/festival-badges", async (route) => {
    if (options.failBadgeRefresh && badgeAwarded) {
      return route.fulfill({ status: 503, json: { error: "History unavailable" } });
    }
    const awardedFestival =
      festivals.find((item) => String(item.id) === String(badgeAwardedFestivalId)) ??
      festival;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        initialBadges.length
          ? initialBadges
          : badgeAwarded
            ? [
                {
                  festivalId: awardedFestival.id,
                  festival: awardedFestival,
                  attendanceYears: [2026],
                  earnedCount: 1,
                  firstEarnedAt: "2026-05-14T18:00:00.000Z",
                  lastEarnedAt: "2026-05-14T18:00:00.000Z",
                  checkIns: [
                    {
                      attendanceYear: 2026,
                      checkedInAt: "2026-05-14T18:00:00.000Z",
                      distanceMiles: 0,
                      validationMethod: "date_location",
                    },
                  ],
                },
              ]
            : [],
      ),
    });
  });

  await page.route("**/api/festival-check-ins", async (route) => {
    const payload = route.request().postDataJSON();
    checkInRequestCount += 1;
    checkInPayloads.push(payload);
    badgeAwardedFestivalId = payload.festivalId;
    badgeAwarded = true;
    const created = checkInRequestCount === 1;
    await route.fulfill({
      status: created ? 201 : 200,
      contentType: "application/json",
      body: JSON.stringify({
        created,
        checkIn: {
          festivalId: payload.festivalId,
          attendanceYear: 2026,
          checkedInAt: "2026-05-14T18:00:00.000Z",
        },
        badge: {
          festivalId: payload.festivalId,
          festival: festivals.find((item) => item.id === payload.festivalId) ?? festival,
          attendanceYears: [2026],
          earnedCount: 1,
          checkIns: [{ attendanceYear: 2026, checkedInAt: "2026-05-14T18:00:00.000Z" }],
        },
      }),
    });
  });

  return {
    getCheckInRequestCount() {
      return checkInRequestCount;
    },
    getCheckInPayloads() {
      return checkInPayloads;
    },
  };
}

test("checks into a festival and opens the earned badge detail", async ({ page }) => {
  const badgeApp = await stubBadgeApp(page);
  await page.goto("/");

  await expect(page.locator('[data-id="1"]')).toBeVisible();
  await page.locator('[data-id="1"]').click();
  await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");

  await expect(page.locator("#detailActionCheckIn")).toHaveCount(0);
  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  const checkInButton = page.locator("#detailOptionsCheckInBtn");
  await expect(checkInButton).toBeVisible();
  await checkInButton.click();

  await expect(page.locator("#appToast")).toHaveText("Festival badge earned.");
  expect(badgeApp.getCheckInPayloads()[0]).toMatchObject({ accuracyMeters: 18 });
  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  await expect(checkInButton).toContainText("Check In");
  await checkInButton.click();
  await expect(page.locator("#appToast")).toHaveText(
    "Festival badge already earned for this season.",
  );

  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsProfileBtn").click();
  await expect(page.locator("#accountBadgesRefreshBtn")).toHaveCount(0);

  const badgeButton = page.locator('.accountBadgeButton[data-festival-id="1"]');
  await expect(badgeButton).toBeVisible();
  await expect(badgeButton).toContainText("Mock Festival One");
  await expect(badgeButton).toContainText("1 year");
  await expect(badgeButton).not.toContainText("2026");
  await badgeButton.click();

  await expect(page.locator("#settingsBadgeDetailView")).toBeVisible();
  await expect(page.locator("#badgeDetailFestivalName")).toHaveText("Mock Festival One");
  await expect(page.locator("#badgeDetailYears")).toHaveText("1 year attended");
  await expect(
    page.getByRole("button", { name: "View 2026 check-in date" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".badgeDetailCheckInDate")).toContainText("May 14, 2026");
});

test("rapid check-in activations submit only once and preserve the confirmed receipt when history refresh fails", async ({
  page,
}) => {
  const badgeApp = await stubBadgeApp(page, { failBadgeRefresh: true });
  await page.goto("/");
  await page.locator('[data-id="1"]').click();
  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  const checkIn = page.locator("#detailOptionsCheckInBtn");
  await checkIn.evaluate((button) => {
    button.dispatchEvent(new globalThis.MouseEvent("click", { bubbles: true }));
    button.dispatchEvent(new globalThis.MouseEvent("click", { bubbles: true }));
  });
  await expect(page.locator("#appToast")).toContainText("Festival badge earned.");
  await expect(page.locator("#appToast")).toContainText("history");
  expect(badgeApp.getCheckInRequestCount()).toBe(1);
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsProfileBtn").click();
  await expect(page.locator('.accountBadgeButton[data-festival-id="1"]')).toBeVisible();
  await expect(page.locator("#accountBadgesEmpty")).toContainText("History unavailable");
  expect(badgeApp.getCheckInRequestCount()).toBe(1);
});

test("delayed badge history cannot repopulate the signed-out account", async ({
  page,
}) => {
  await stubBadgeApp(page);
  let release;
  let started;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const requested = new Promise((resolve) => {
    started = resolve;
  });
  await page.route("**/api/festival-badges", async (route) => {
    started();
    await gate;
    await route.fulfill({
      json: [{ festivalId: festival.id, festival, attendanceYears: [2026] }],
    });
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsProfileBtn").click();
  await requested;
  await page.locator("#authSignOutBtn").click();
  await expect(page.locator("#authEmail")).toBeVisible();
  const response = page.waitForResponse((item) =>
    item.url().endsWith("/api/festival-badges"),
  );
  release();
  await (await response).finished();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)),
      ),
  );
  await expect(page.locator('.accountBadgeButton[data-festival-id="1"]')).toHaveCount(0);
});

test("earned badge rotation supports dragging, keyboard reset, and reduced motion", async ({
  page,
}) => {
  await stubBadgeApp(page, {
    initialBadges: [
      {
        festivalId: festival.id,
        festival,
        attendanceYears: [2026],
        checkIns: [{ attendanceYear: 2026, checkedInAt: "2026-05-14T18:00:00Z" }],
      },
    ],
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsProfileBtn").click();
  await page.locator('.accountBadgeButton[data-festival-id="1"]').click();
  await expect(page.locator("#settingsBadgeDetailView")).toBeVisible();

  const medallion = page.locator("#badgeDetailMedallion");
  const logo = medallion.locator("img");
  await expect(logo).toHaveAttribute("draggable", "false");
  await expect(logo).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const logoBox = await logo.boundingBox();
  const startX = logoBox.x + logoBox.width / 2;
  const startY = logoBox.y + logoBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 35, startY + 15, { steps: 5 });
  await expect(medallion).not.toHaveCSS("--badge-rotate-y", "0deg");
  await page.mouse.up();
  await expect(medallion).toHaveCSS("--badge-rotate-y", "0deg");
  await medallion.press("ArrowRight");
  await expect(medallion).toHaveCSS("--badge-rotate-y", "5deg");
  await medallion.press("Home");
  await expect(medallion).toHaveCSS("--badge-rotate-y", "0deg");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await medallion.press("ArrowRight");
  await expect(medallion).toHaveCSS("--badge-rotate-y", "0deg");
});

for (const width of [320, 390, 1280]) {
  test(`historical badges expose attendance dates and fit the account at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    const initialBadges = [
      {
        id: 1,
        name: "Texas Renaissance Festival",
        badgeKey: "badges/texas-enamel-v1.png",
        years: [2025, 2024, 2023, 2022, 2021, 2020],
      },
      {
        id: 2,
        name: "Sherwood Forest Faire",
        badgeKey: "badges/sherwood-enamel-v1.png",
        years: [2026, 2025, 2024, 2023, 2022],
      },
      {
        id: 6,
        name: "New Braunfels Renaissance Faire",
        badgeKey: "badges/new-braunfels-enamel-v1.png",
        years: [2024],
      },
      {
        id: 7,
        name: "Maryland Renaissance Festival",
        badgeKey: "badges/maryland-enamel-v1.png",
        years: [2026],
      },
    ].map(({ id, name, badgeKey, years }) => ({
      festivalId: id,
      festival: { id, name, badgeKey, logoKey: `badge-fixture-${id}.svg` },
      attendanceYears: years,
      checkIns: years.map((year) => ({
        attendanceYear: year,
        checkedInAt: `${year}-03-11T01:30:00Z`,
        checkedInLocalDate: `${year}-03-10`,
      })),
    }));
    await stubBadgeApp(page, {
      initialBadges,
      festivals: initialBadges.map((badge) => ({ ...festival, ...badge.festival })),
    });
    await page.route("**/badge-fixture-*.svg", (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500"><path fill="#d9ba65" d="M250 70 390 160 350 360 250 420 150 360 110 160Z"/><text x="250" y="270" text-anchor="middle" font-size="64" fill="#111">Renfo</text></svg>',
      }),
    );
    await page.goto("/");
    await page.locator("#accountOpenBtn").click();
    await page.locator("#settingsProfileBtn").click();
    await expect(page.locator(".accountBadgeButton")).toHaveCount(4);
    const sherwood = page.getByRole("button", {
      name: "Open Sherwood Forest Faire badge, 5 years",
    });
    await expect(sherwood).toContainText("Sherwood Forest");
    const artwork = sherwood.locator("img");
    await expect(artwork).toHaveAttribute(
      "src",
      "https://assets.renfo.app/cdn-cgi/image/width=276,format=auto,onerror=redirect/badges/sherwood-enamel-v1.png",
    );
    await expect
      .poll(() => artwork.evaluate((image) => image.naturalWidth))
      .toBeGreaterThan(0);
    const grid = page.locator("#accountBadgesGrid");
    expect(
      await grid.evaluate((element) => element.scrollWidth <= element.clientWidth),
    ).toBe(true);
    await page
      .locator("#settingsAccountView")
      .screenshot({ path: info.outputPath(`badge-collection-${width}.png`) });
    await sherwood.click();
    await expect(page.locator("#badgeDetailYears")).toHaveText("5 years attended");
    const year = page.getByRole("button", { name: "View 2022 check-in date" });
    await year.focus();
    await year.press("Enter");
    await expect(year).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".badgeDetailCheckInDate")).toHaveText(
      "Checked in March 10, 2022",
    );
    await expect(
      page.getByRole("button", { name: "View 2026 check-in date" }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#badgeDetailMedallion .festivalBadgeLogo")).toHaveCSS(
      "filter",
      "none",
    );
    await page
      .locator("#settingsBadgeDetailView")
      .screenshot({ path: info.outputPath(`badge-detail-${width}.png`) });
    await page.locator("#badgeDetailBackBtn").click();
    await expect(sherwood).toBeVisible();
    const texas = page.locator('#accountBadgesGrid button[data-festival-id="1"]');
    await expect(texas.locator("img")).toHaveAttribute(
      "src",
      "https://assets.renfo.app/cdn-cgi/image/width=276,format=auto,onerror=redirect/badges/texas-enamel-v1.png",
    );
    await expect
      .poll(() => texas.locator("img").evaluate((image) => image.naturalWidth))
      .toBeGreaterThan(0);
    await texas.click();
    await expect(page.locator("#badgeDetailYears")).toHaveText("6 years attended");
    await expect(page.locator("#badgeDetailMedallion img")).toHaveAttribute(
      "src",
      "https://assets.renfo.app/cdn-cgi/image/width=780,format=auto,onerror=redirect/badges/texas-enamel-v1.png",
    );
    await page.locator("#settingsBadgeDetailView").screenshot({
      path: info.outputPath(`texas-badge-detail-${width}.png`),
    });
    await page.locator("#badgeDetailBackBtn").click();
    const newBraunfels = page.locator('#accountBadgesGrid button[data-festival-id="6"]');
    await expect(newBraunfels.locator("img")).toHaveAttribute(
      "src",
      "https://assets.renfo.app/cdn-cgi/image/width=276,format=auto,onerror=redirect/badges/new-braunfels-enamel-v1.png",
    );
    await expect
      .poll(() => newBraunfels.locator("img").evaluate((image) => image.naturalWidth))
      .toBeGreaterThan(0);
    await newBraunfels.click();
    await expect(page.locator("#badgeDetailYears")).toHaveText("1 year attended");
    await expect(page.locator("#badgeDetailMedallion img")).toHaveAttribute(
      "src",
      "https://assets.renfo.app/cdn-cgi/image/width=780,format=auto,onerror=redirect/badges/new-braunfels-enamel-v1.png",
    );
    await page.locator("#settingsBadgeDetailView").screenshot({
      path: info.outputPath(`new-braunfels-badge-detail-${width}.png`),
    });
    await page.locator("#badgeDetailBackBtn").click();
    const maryland = page.locator('#accountBadgesGrid button[data-festival-id="7"]');
    await expect(maryland.locator("img")).toHaveAttribute(
      "src",
      "https://assets.renfo.app/cdn-cgi/image/width=276,format=auto,onerror=redirect/badges/maryland-enamel-v1.png",
    );
    await expect
      .poll(() => maryland.locator("img").evaluate((image) => image.naturalWidth))
      .toBeGreaterThan(0);
    await maryland.click();
    await expect(page.locator("#badgeDetailMedallion img")).toHaveAttribute(
      "src",
      "https://assets.renfo.app/cdn-cgi/image/width=780,format=auto,onerror=redirect/badges/maryland-enamel-v1.png",
    );
    await page.locator("#settingsBadgeDetailView").screenshot({
      path: info.outputPath(`maryland-badge-detail-${width}.png`),
    });
  });
}

test("guest previews artwork without earning a badge and returns to the festival", async ({
  page,
}, info) => {
  await stubBadgeApp(page, {
    guest: true,
    festivals: [{ ...festival, badgeKey: "badges/texas-enamel-v1.png" }],
  });
  let writes = 0;
  page.on("request", (request) => {
    if (request.url().includes("festival-check-ins") && request.method() === "POST")
      writes++;
  });
  await page.goto("/");
  await page.locator('[data-id="1"]').click();
  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  await page.getByRole("menuitem", { name: "View Festival Badge", exact: true }).click();
  await expect(page.locator("#badgeDetailTitle")).toHaveText("Badge Preview");
  await expect(page.locator("#badgeDetailYearsCard")).toBeHidden();
  await expect(page.locator("#badgeDetailYears")).toHaveText(
    "Check in at this festival to earn this badge.",
  );
  await page
    .locator("#settingsBadgeDetailView")
    .screenshot({ path: info.outputPath("public-badge-preview.png") });
  await page.getByRole("button", { name: "Back to festival", exact: true }).click();
  await expect(page.locator("#authModal")).toBeHidden();
  expect(writes).toBe(0);
});

test("web Settings renders native-style row glyphs in light and dark modes", async ({
  page,
}, info) => {
  await stubBadgeApp(page, { role: "admin" });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  const settings = page.locator("#settingsRootView");
  await expect(settings).toBeVisible();
  const theme = settings.getByRole("button", { name: /^App theme:/ });
  await expect(settings.locator("#authUserRole")).toHaveCSS("font-size", "10px");
  await expect(settings.locator("#authUserRole")).toHaveCSS("padding", "4px 8px");
  const rows = [
    settings.locator("#settingsThemeRow"),
    settings.getByRole("button", { name: "Open my submissions" }),
    settings.getByRole("button", { name: "Badge Gallery", exact: true }),
    settings.locator("#settingsNewFestivalOpenBtn"),
    settings.locator("#settingsMonitorOpenBtn"),
  ];

  for (const mode of ["light", "dark"]) {
    await theme.click();
    await page
      .getByRole("menuitemradio", {
        name: mode[0].toUpperCase() + mode.slice(1),
        exact: true,
      })
      .click();
    await expect(page.locator("html")).toHaveAttribute("data-effective-theme", mode);
    for (const [index, row] of rows.entries()) {
      const tile = row.locator(".settingsRowIcon");
      await expect(tile.locator("svg[data-phosphor-icon]")).toHaveAttribute(
        "data-phosphor-icon",
        ["circle-half", "tray-arrow-up", "seal-check", "plus", "pulse"][index],
      );
      await expect(tile.locator("svg[data-phosphor-icon]")).toHaveAttribute(
        "data-phosphor-weight",
        index < 3 ? "fill" : "regular",
      );
      await expect(tile).toHaveAttribute("aria-hidden", "true");
      await expect(tile).toHaveCSS("width", "28px");
      await expect(tile.locator("svg[focusable=false]")).toBeVisible();
      await expect(tile.locator("svg")).toHaveCSS("width", "18px");
      if (index >= 3)
        await row.screenshot({
          path: info.outputPath(
            (index === 3 ? "Add-New-Festival" : "Festival-Monitor") + "-" + mode + ".png",
          ),
        });
    }
    await settings.screenshot({ path: info.outputPath(`settings-glyphs-${mode}.png`) });
  }
});

test("admin gallery previews unearned artwork without adding account badges", async ({
  page,
}, info) => {
  await stubBadgeApp(page, {
    role: "admin",
    festivals: [{ ...festival, badgeKey: "badges/texas-enamel-v1.png" }],
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Badge Gallery", exact: true }).click();
  await expect(page.locator("#badgeGalleryGrid button")).toHaveCount(1);
  await page
    .locator("#settingsBadgeGalleryView")
    .screenshot({ path: info.outputPath("admin-badge-gallery.png") });
  await page
    .getByRole("button", { name: `Preview ${festival.name} badge`, exact: true })
    .click();
  await expect(page.locator("#badgeDetailYearsCard")).toBeHidden();
  await page.getByRole("button", { name: "Back to badge gallery", exact: true }).click();
  await expect(page.locator("#settingsBadgeGalleryView")).toBeVisible();
  await page
    .getByRole("button", { name: `Preview ${festival.name} badge`, exact: true })
    .click();
  await page.locator("#badgeDetailBackBtn").press("Escape");
  await expect(page.locator("#settingsBadgeGalleryView")).toBeVisible();
  await page.getByRole("button", { name: "Back to settings", exact: true }).click();
  await page.locator("#settingsProfileBtn").click();
  await expect(page.locator("#accountBadgesGrid .accountBadgeButton")).toHaveCount(0);
  await expect(page.locator("#accountBadgesEmpty")).toHaveText("No badges yet.");
});

test("normal users cannot open the admin badge gallery", async ({ page }) => {
  await stubBadgeApp(page);
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#settingsBadgeGallerySection")).toBeHidden();
  await page.locator("#authCloseBtn").click();
  await page.locator('[data-id="1"]').click();
  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  await expect(page.locator("#detailOptionsBadgeBtn")).toBeHidden();
});

test("custom medal falls back to the festival logo when artwork is unavailable", async ({
  page,
}) => {
  await stubBadgeApp(page, {
    initialBadges: [
      {
        festivalId: 2,
        festival: {
          id: 2,
          name: "Sherwood Forest Faire",
          logoKey: "sherwood-fallback.svg",
          badgeKey: "badges/sherwood-enamel-v1.png",
        },
        attendanceYears: [2026],
        checkIns: [],
      },
    ],
  });
  await page.route("**/badges/sherwood-enamel-v1.png", (route) => route.abort());
  await page.route("**/sherwood-fallback.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="green"/></svg>',
    }),
  );
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsProfileBtn").click();
  const badge = page.locator('.accountBadgeButton[data-festival-id="2"]');
  await expect(badge.locator("img")).toHaveAttribute(
    "src",
    "https://assets.renfo.app/sherwood-fallback.svg",
  );
  await expect(badge.locator(".festivalBadgeMedallionInner")).not.toHaveClass(
    /--artwork/,
  );
});

test("previews a dev-only festival badge on localhost", async ({ page }) => {
  const badgeApp = await stubBadgeApp(page, { devBadges: true });
  await page.goto("/");

  await expect(page.locator('[data-id="1"]')).toBeVisible();
  await page.locator('[data-id="1"]').click();
  await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");

  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  const checkInButton = page.locator("#detailOptionsCheckInBtn");
  await expect(checkInButton).toContainText("Check In");
  await checkInButton.click();

  await expect(page.locator("#appToast")).toHaveText("Preview badge earned.");
  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  await expect(checkInButton).toContainText("Check In");
  await checkInButton.click();
  await expect(page.locator("#appToast")).toHaveText(
    "Festival badge already earned for this season.",
  );
  expect(badgeApp.getCheckInRequestCount()).toBe(0);

  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsProfileBtn").click();

  const badgeButton = page.locator('.accountBadgeButton[data-festival-id="1"]');
  await expect(badgeButton).toBeVisible();
  await expect(badgeButton).toContainText("Mock Festival One");
  await expect(badgeButton).not.toContainText("2026");
});

test("checks into a nearby festival from the map floating control", async ({ page }) => {
  const badgeApp = await stubBadgeApp(page);
  await page.goto("/");

  await expect(page.locator('[data-id="1"]')).toBeVisible();
  await expect(
    page.locator("#mapCheckInBtn svg[data-phosphor-icon=seal-check]"),
  ).toBeVisible();
  await page.locator("#mapCheckInBtn").click();

  await expect(page.locator("#nearbyCheckInModal")).toBeVisible();
  await expect(
    page.locator(".nearbyCheckInOption svg[data-phosphor-icon=seal-check]").first(),
  ).toBeVisible();
  await expect(page.locator("#nearbyCheckInTitle")).toHaveText("Confirm Festival");
  await expect(page.locator("#nearbyCheckInDescription")).toContainText(
    "Mock Festival One",
  );

  await page.locator('.nearbyCheckInOption[data-festival-id="1"]').focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#nearbyCheckInCloseBtn")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#mapCheckInBtn")).toBeFocused();
  await page.locator("#mapCheckInBtn").click();
  await expect(page.locator("#nearbyCheckInModal")).toBeVisible();

  await page.locator('.nearbyCheckInOption[data-festival-id="1"]').click();
  await expect(page.locator("#appToast")).toHaveText("Festival badge earned.");
  await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");
  expect(badgeApp.getCheckInRequestCount()).toBe(1);
});

test("check-in refuses a denied fresh location even while the map has a valid location", async ({
  page,
}) => {
  const badgeApp = await stubBadgeApp(page, { checkInLocationError: 1 });
  await page.goto("/");
  await page.locator("#mapCheckInBtn").click();
  await expect(page.locator("#appToast")).toContainText("Allow location access");
  await expect(page.locator("#nearbyCheckInModal")).toBeHidden();
  await page.locator('[data-id="1"]').click();
  await page.locator("[data-renfo-control=detailMoreBtn]").click();
  await page.locator("#detailOptionsCheckInBtn").click();
  await expect(page.locator("#appToast")).toContainText("Allow location access");
  expect(badgeApp.getCheckInRequestCount()).toBe(0);
});

test("shows a no nearby message from the map floating check-in", async ({ page }) => {
  const badgeApp = await stubBadgeApp(page, {
    location: { latitude: 40.7128, longitude: -74.006, accuracy: 18 },
  });
  await page.goto("/");

  await expect(page.locator('[data-id="1"]')).toBeVisible();
  await page.locator("#mapCheckInBtn").click();

  await expect(page.locator("#appToast")).toHaveText("No active festivals nearby.");
  await expect(page.locator("#nearbyCheckInModal")).toBeHidden();
  expect(badgeApp.getCheckInRequestCount()).toBe(0);
});
