import { expect, it, vi } from "vitest";
import { createMapLifecycle } from "../../src/ui/map/MapLifecycle";
it("waits for one React map host, reuses the same SDK instance and disposes once", () => {
  const destroy = vi.fn(),
    created = vi.fn();
  class FakeMap {
    destroy = destroy;
    constructor(id: string) {
      created(id);
    }
  }
  const options = {
    showsCompass: false,
    showsZoomControl: false,
    showsUserLocationControl: false,
  };
  const lifecycle = createMapLifecycle();
  expect(() => lifecycle.mount(FakeMap, options)).toThrow(/wait/);
  const host = { id: "map" } as HTMLElement;
  const dispose = lifecycle.install(host);
  expect(lifecycle.mount(FakeMap, options)).toBe(lifecycle.mount(FakeMap, options));
  expect(created).toHaveBeenCalledExactlyOnceWith("map");
  dispose();
  dispose();
  expect(destroy).toHaveBeenCalledTimes(1);
});
