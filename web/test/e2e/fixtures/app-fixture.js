const festivalsPayload = [
  {
    id: 1,
    slug: "wi-mock-festival-one",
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
    facebook: "mockfestivalone",
    instagram: "mockfestivalone",
  },
  {
    id: 2,
    slug: "mn-mock-festival-two",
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
      constructor(elementId, options = {}) {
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
        Object.assign(this, options);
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
          animate: options.animate,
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

      setCenterAnimated(center, animate) {
        this.lastCameraAnimation = animate;
        this.region = {
          ...this.region,
          center,
        };
      }

      setRegionAnimated(region, animate) {
        this.lastCameraAnimation = animate;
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

export async function stubMobileApp(page, options = {}) {
  const { festivalResponseDelayMs = 0, standaloneApp = false } = options;

  await page.addInitScript(
    ({ standaloneApp: isStandalone }) => {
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

      if (isStandalone) {
        try {
          Object.defineProperty(globalThis.Navigator.prototype, "standalone", {
            configurable: true,
            get() {
              return true;
            },
          });
        } catch (_) {}
      }
    },
    { standaloneApp },
  );

  await page.route("https://cdn.apple-mapkit.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: mapkitStubScript,
    });
  });

  await page.route(
    "https://unpkg.com/lucide@1.49.0/dist/umd/lucide.min.js",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: lucideStubScript,
      });
    },
  );

  await page.route("**/api/festivals", async (route) => {
    if (festivalResponseDelayMs > 0) {
      await new Promise((resolve) => {
        setTimeout(resolve, festivalResponseDelayMs);
      });
    }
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
