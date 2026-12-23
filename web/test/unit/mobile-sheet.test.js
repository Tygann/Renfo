import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMobileSheetController } from "../../src/features/mobile-sheet.js";

function createStyle() {
  const values = new Map();
  return {
    setProperty(name, value) {
      values.set(name, String(value));
    },
    removeProperty(name) {
      values.delete(name);
    },
    getPropertyValue(name) {
      return values.get(name) ?? "";
    },
  };
}

function createClassList() {
  const values = new Set();
  return {
    add(...tokens) {
      for (const token of tokens) {
        values.add(token);
      }
    },
    remove(...tokens) {
      for (const token of tokens) {
        values.delete(token);
      }
    },
    contains(token) {
      return values.has(token);
    },
  };
}

function createElement(height = 0) {
  const attributes = new Map();
  const listeners = new Map();
  return {
    style: createStyle(),
    classList: createClassList(),
    getBoundingClientRect() {
      return { height };
    },
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    removeAttribute(name) {
      attributes.delete(name);
    },
    getAttribute(name) {
      return attributes.get(name) ?? null;
    },
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    setPointerCapture() {},
  };
}

function createWindowStub() {
  return {
    matchMedia() {
      return { matches: false };
    },
    addEventListener() {},
    removeEventListener() {},
  };
}

function createController(options = {}) {
  const host = createElement();
  const shell = createElement();
  const listHeader = createElement(112);
  const listGrabber = createElement();
  const detailHeader = createElement(104);
  const detailGrabber = createElement();

  const controller = createMobileSheetController({
    host,
    shell,
    listHeader,
    listGrabber,
    detailHeader,
    detailGrabber,
    isMobileViewport: () => true,
    getViewportHeight: () => 800,
    getTopGap: () => 0,
    getBottomGap: () => 0,
    ...options,
  });

  controller.syncViewport();
  return { controller, host, shell };
}

const originalWindow = globalThis.window;

beforeEach(() => {
  globalThis.window = createWindowStub();
});

afterEach(() => {
  if (typeof originalWindow === "undefined") {
    delete globalThis.window;
    return;
  }
  globalThis.window = originalWindow;
});

describe("mobile sheet controller mode transitions", () => {
  it("reserves enough peek height for the folded rail's two buttons without changing the default", () => {
    const { controller: regular } = createController();
    expect(regular.getMetrics().peekVisible).toBe(112);
    let minimum = 134;
    const { controller } = createController({
      getMinimumPeekHeight: () => minimum,
      getMidViewportFraction: () => (minimum === 134 ? 0.47 : 0.46),
    });
    expect(controller.getMetrics().peekVisible).toBe(134);
    expect(controller.getVisibleHeight()).toBe(134);
    expect(controller.getMetrics().midVisible).toBe(376);
    minimum = 96;
    controller.syncViewport();
    expect(controller.getMetrics().peekVisible).toBe(112);
    expect(controller.getMetrics().midVisible).toBe(368);
  });

  it("keeps the floating shell width stable between peek and mid", () => {
    const { controller, shell } = createController();

    expect(shell.style.getPropertyValue("--mobile-sheet-edge-expansion")).toBe("0.0000");
    expect(shell.style.getPropertyValue("--mobile-sheet-edge-floatingness")).toBe(
      "1.0000",
    );

    controller.setSnap("mid", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "list", snap: "mid" });
    expect(shell.style.getPropertyValue("--mobile-sheet-edge-expansion")).toBe("0.0000");
    expect(shell.style.getPropertyValue("--mobile-sheet-edge-floatingness")).toBe(
      "1.0000",
    );

    controller.setSnap("full", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "list", snap: "full" });
    expect(shell.style.getPropertyValue("--mobile-sheet-edge-expansion")).toBe("1.0000");
    expect(shell.style.getPropertyValue("--mobile-sheet-edge-floatingness")).toBe(
      "0.0000",
    );
  });

  it("keeps the mid snap below half the mobile viewport height", () => {
    const { controller, shell } = createController();

    controller.setSnap("mid", { animate: false });

    const midVisibleHeight = Number.parseFloat(
      shell.style.getPropertyValue("--mobile-sheet-visible-height") || "0",
    );
    expect(midVisibleHeight).toBeGreaterThan(0);
    expect(midVisibleHeight).toBeLessThan(400);
    expect(shell.style.height).toBe(
      shell.style.getPropertyValue("--mobile-sheet-visible-height"),
    );
  });

  it("opens detail at the current shared height instead of stale detail memory", () => {
    const { controller } = createController();

    controller.setSnap("mid", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "list", snap: "mid" });

    controller.setMode("detail", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "detail", snap: "mid" });

    controller.setSnap("full", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "detail", snap: "full" });

    controller.setMode("list", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "list", snap: "mid" });

    controller.setMode("detail", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "detail", snap: "mid" });
  });

  it("clamps peek list height to mid when entering detail", () => {
    const { controller } = createController();

    expect(controller.getState()).toMatchObject({ mode: "list", snap: "peek" });

    controller.setMode("detail", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "detail", snap: "mid" });
  });

  it("does not reuse stale detail full when reopening from peek", () => {
    const { controller } = createController();

    controller.setMode("detail", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "detail", snap: "mid" });

    controller.setSnap("full", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "detail", snap: "full" });

    controller.setMode("list", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "list", snap: "peek" });

    controller.setMode("detail", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "detail", snap: "mid" });
  });

  it("restores the prior detail snap after a temporary lock", () => {
    const { controller } = createController();

    controller.setSnap("mid", { animate: false });
    controller.setMode("detail", { animate: false });
    expect(controller.getState()).toMatchObject({ mode: "detail", snap: "mid" });

    controller.setLockReason("input-focus", { animate: false });
    expect(controller.getState()).toMatchObject({
      mode: "detail",
      snap: "full",
      lockReason: "input-focus",
    });

    controller.setLockReason(null, { animate: false });
    expect(controller.getState()).toMatchObject({
      mode: "detail",
      snap: "mid",
      lockReason: null,
    });
  });
});
