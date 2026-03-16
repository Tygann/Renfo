import { expect, test } from "@playwright/test";

test.use({
  viewport: { width: 412, height: 915 },
  isMobile: true,
  hasTouch: true,
});

const festivalsPayload = [
  {
    id: 1,
    name: "Mock Festival One",
    address: "123 Test Lane",
    city: "Bristol",
    state: "WI",
    zip: "53104",
    latitude: 42.5101,
    longitude: -88.0499,
    dateBegin: "2026-06-06",
    dateEnd: "2026-06-07",
    timeBegin: "10:00",
    timeEnd: "18:00",
    description: "A mocked detail sheet for mobile testing.",
    website: "https://example.com/festival-one",
  },
  {
    id: 2,
    name: "Mock Festival Two",
    address: "77 Sample Road",
    city: "Anoka",
    state: "MN",
    zip: "55303",
    latitude: 45.1977,
    longitude: -93.3872,
    dateBegin: "2026-09-11",
    dateEnd: "2026-09-13",
    timeBegin: "09:00",
    timeEnd: "17:00",
    description: "A second mocked festival for list rendering.",
    website: "https://example.com/festival-two",
  },
];

const weatherPayload = {
  forecastDaily: {
    metadata: { units: "f" },
    days: [
      {
        forecastStart: "2026-03-16",
        temperatureMax: 66,
        temperatureMin: 49,
        conditionCode: "Clear",
      },
    ],
  },
};

const lucideStubScript = `
  window.lucide = {
    createIcons() {},
  };
`;

const mapkitStubScript = `
  (() => {
    const listenerStore = new WeakMap();

    class Padding {
      constructor(top, right, bottom, left) {
        this.top = top;
        this.right = right;
        this.bottom = bottom;
        this.left = left;
      }
    }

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

    class MarkerAnnotation {
      constructor(coordinate, options = {}) {
        this.coordinate = coordinate;
        Object.assign(this, options);
      }
    }

    class MockMap {
      constructor(elementId) {
        this.element = document.getElementById(elementId);
        this.region = {
          center: { latitude: 39.5, longitude: -98.35 },
          span: { latitudeDelta: 5, longitudeDelta: 5 },
        };
        this.mapType = "standard";
        this.showsMapTypeControl = false;
        this.showsUserLocationControl = false;
        this.tracksUserLocation = false;
        this.showsUserLocation = false;
        listenerStore.set(this, new globalThis.Map());
        globalThis.__mockMapInstances = globalThis.__mockMapInstances || [];
        globalThis.__mockMapInstances.push(this);
      }

      addEventListener(type, handler) {
        const listeners = listenerStore.get(this);
        if (!listeners.has(type)) {
          listeners.set(type, []);
        }
        listeners.get(type).push(handler);
      }

      addAnnotations() {}

      removeAnnotations() {}

      deselectAnnotation() {}

      showItems(items, options = {}) {
        this.lastShowItems = {
          count: Array.isArray(items) ? items.length : 0,
          padding: options.padding || null,
        };
        const firstItem = Array.isArray(items) ? items[0] : null;
        if (firstItem && firstItem.coordinate) {
          this.region = {
            center: {
              latitude: firstItem.coordinate.latitude,
              longitude: firstItem.coordinate.longitude,
            },
            span: {
              latitudeDelta: 0.2,
              longitudeDelta: 0.2,
            },
          };
        }
      }

      setCenterAnimated(center) {
        this.region = {
          ...this.region,
          center,
        };
      }

      setRegionAnimated(region) {
        this.region = region;
      }
    }

    window.mapkit = {
      loadedLibraries: ["map", "full-map"],
      FeatureVisibility: { Visible: "visible" },
      Padding,
      Coordinate,
      CoordinateSpan,
      CoordinateRegion,
      MarkerAnnotation,
      Map: MockMap,
    };

    window.__mapKitReady = true;
    window.initMapKit?.();
  })();
`;

async function stubMobileApp(page) {
  await page.addInitScript(() => {
    try {
      Object.defineProperty(globalThis.Navigator.prototype, "serviceWorker", {
        configurable: true,
        get() {
          return {
            register: async () => ({ scope: "/" }),
          };
        },
      });
    } catch (_) {}
  });

  await page.route("https://cdn.apple-mapkit.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: mapkitStubScript,
    });
  });

  await page.route(
    "https://unpkg.com/lucide@latest/dist/umd/lucide.min.js",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: lucideStubScript,
      });
    },
  );

  await page.route("**/api/festivals", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Cache-Control": "no-store",
        "Last-Modified": "Mon, 16 Mar 2026 12:00:00 GMT",
        "X-Renfo-Data-State": "live",
      },
      body: JSON.stringify(festivalsPayload),
    });
  });

  await page.route("**/api/weather**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(weatherPayload),
    });
  });
}

async function gotoMobileApp(page) {
  await stubMobileApp(page);
  await page.goto("/");
  await expect(page.locator("#mobileSheetShell")).toHaveAttribute("data-mode", "list");
  await expect(page.locator('[data-id="1"]')).toBeVisible();
}

async function dragSheet(page, deltaY, options = {}) {
  const { steps = 12 } = options;
  const header = page.locator("#sidebarHeader");
  const box = await header.boundingBox();
  if (!box) throw new Error("Sidebar header is not visible.");
  const startX = box.x + box.width / 2;
  const startY = box.y + Math.min(40, box.height / 2);
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX, startY + deltaY, { steps });
  await page.mouse.up();
}

async function dragDetailSheet(page, deltaY) {
  const header = page.locator("#detailHeader");
  const box = await header.boundingBox();
  if (!box) throw new Error("Detail header is not visible.");
  const startX = box.x + box.width / 2;
  const startY = box.y + Math.min(40, box.height / 2);
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX, startY + deltaY, { steps: 12 });
  await page.mouse.up();
}

test("drags and snaps the mobile sheet between peek and full", async ({ page }) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await expect(shell).toHaveAttribute("data-snap", "peek");
  await expect(shell).toHaveAttribute("data-lock", "none");

  await dragSheet(page, -420);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.waitForTimeout(350);

  await dragSheet(page, 760);
  await page.locator("#search").blur();
  await expect(shell).toHaveAttribute("data-snap", "peek");
});

test("locks full while search is focused and restores the prior snap on blur", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  const search = page.locator("#search");

  await expect(shell).toHaveAttribute("data-snap", "peek");
  await search.focus();
  await expect(shell).toHaveAttribute("data-lock", "search");
  await expect(shell).toHaveAttribute("data-snap", "full");

  await search.blur();
  await expect(shell).toHaveAttribute("data-lock", "none");
  await expect(shell).toHaveAttribute("data-snap", "peek");
});

test("opens detail mode in the shared shell without forcing modal semantics", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await dragSheet(page, -420);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.locator('[data-id="1"]').click();

  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "full");
  await expect(page.locator("#detailSidebar")).toBeVisible();
  await expect(page.locator("#sidebar")).toBeHidden();
  await expect(page.locator("#map")).not.toHaveAttribute("inert", "");
  await expect(page.locator("#detailSidebar")).not.toHaveAttribute("role", "dialog");
  await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");

  await page.locator("#detailCloseBtn").click();

  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(page.locator("#detailSidebar")).toBeHidden();
  await expect(page.locator("#sidebar")).toBeVisible();
  await expect(page.locator("#map")).not.toHaveAttribute("inert", "");
});

test("drags the detail sheet between full and mid, then dismisses it downward", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await dragSheet(page, -420);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.locator('[data-id="1"]').click();

  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "full");

  await dragDetailSheet(page, 280);
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await page.waitForTimeout(350);

  await dragDetailSheet(page, -280);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.waitForTimeout(350);

  await dragDetailSheet(page, 280);
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await page.waitForTimeout(350);

  await dragDetailSheet(page, 260);
  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(page.locator("#detailSidebar")).toBeHidden();
  await expect(page.locator("#sidebar")).toBeVisible();
});

test("reopens detail at the current shared height instead of stale detail height", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await dragSheet(page, -420);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.waitForTimeout(350);

  await dragSheet(page, 140, { steps: 24 });
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await page.waitForTimeout(350);

  await page.locator('[data-id="1"]').click();
  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "mid");

  await dragDetailSheet(page, -280);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.waitForTimeout(350);

  await page.locator("#detailCloseBtn").click();
  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(shell).toHaveAttribute("data-snap", "mid");

  await page.locator('[data-id="1"]').click();
  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "mid");
});

test("browser back closes mobile detail before leaving the page", async ({ page }) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await dragSheet(page, -420);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.locator('[data-id="1"]').click();
  await expect(shell).toHaveAttribute("data-mode", "detail");

  await page.evaluate(() => {
    globalThis.history.back();
  });

  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(page.locator("#detailSidebar")).toBeHidden();
  await expect(page.locator("#sidebar")).toBeVisible();
});
