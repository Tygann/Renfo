import { afterEach, describe, expect, it, vi } from "vitest";

import {
  registerServiceWorker,
  shouldBypassServiceWorkerForHost,
} from "../../src/app/bootstrap.js";

const originalNavigator = globalThis.navigator;
const originalWindow = globalThis.window;
const originalCaches = globalThis.caches;

function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
}

function restoreGlobal(name, value) {
  if (typeof value === "undefined") {
    Reflect.deleteProperty(globalThis, name);
    return;
  }

  setGlobal(name, value);
}

afterEach(() => {
  restoreGlobal("navigator", originalNavigator);
  restoreGlobal("window", originalWindow);
  restoreGlobal("caches", originalCaches);
});

describe("bootstrap service worker setup", () => {
  it("bypasses service workers on preview hosts", () => {
    expect(shouldBypassServiceWorkerForHost("dev.renfo.app")).toBe(true);
    expect(shouldBypassServiceWorkerForHost("127.0.0.1")).toBe(true);
    expect(shouldBypassServiceWorkerForHost("localhost")).toBe(true);
    expect(shouldBypassServiceWorkerForHost("app.localhost")).toBe(true);
    expect(shouldBypassServiceWorkerForHost("renfo.app")).toBe(false);
  });

  it("registers the service worker on non-preview hosts", async () => {
    const register = vi.fn().mockResolvedValue({});

    setGlobal("window", {
      location: {
        hostname: "renfo.app",
      },
    });
    setGlobal("navigator", {
      serviceWorker: {
        register,
      },
    });

    await registerServiceWorker();

    expect(register).toHaveBeenCalledWith("/service-worker.js", {
      scope: "/",
      updateViaCache: "none",
    });
  });

  it("unregisters preview service workers instead of registering them", async () => {
    const register = vi.fn();
    const unregister = vi.fn().mockResolvedValue(true);
    const getRegistrations = vi.fn().mockResolvedValue([{ unregister }]);
    const reload = vi.fn();

    setGlobal("window", {
      location: {
        hostname: "dev.renfo.app",
        reload,
      },
      sessionStorage: {
        getItem: vi.fn().mockReturnValue(null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
      },
    });
    setGlobal("navigator", {
      serviceWorker: {
        controller: null,
        getRegistrations,
        register,
      },
    });

    await registerServiceWorker();

    expect(register).not.toHaveBeenCalled();
    expect(getRegistrations).toHaveBeenCalledTimes(1);
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });
});
