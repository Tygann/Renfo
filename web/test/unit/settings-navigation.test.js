import { afterEach, expect, it, vi } from "vitest";
import { createSettingsNavigation } from "../../src/features/settings-navigation.js";

afterEach(() => vi.unstubAllGlobals());
function setup() {
  const frames = [];
  vi.stubGlobal("requestAnimationFrame", (callback) => frames.push(callback));
  const views = {
    settings: { hidden: false },
    account: { hidden: true },
    about: { hidden: true },
  };
  const pages = { dataset: {}, ownerDocument: { activeElement: {} } };
  const focus = vi.fn();
  const onChange = vi.fn();
  let open = true;
  const controller = createSettingsNavigation({
    pages,
    views,
    isOpen: () => open,
    onChange,
    focusTarget: () => ({ focus }),
  });
  return {
    controller,
    views,
    pages,
    focus,
    onChange,
    flush: () => frames.splice(0).forEach((frame) => frame()),
    close: () => {
      open = false;
    },
  };
}
it("switches one page and reports the current route before focusing", () => {
  const state = setup();
  state.controller.setRoute("account");
  expect(state.views.account.hidden).toBe(false);
  expect(state.views.settings.hidden).toBe(true);
  expect(state.pages.dataset.route).toBe("account");
  expect(state.onChange).toHaveBeenCalledWith("account");
  expect(state.focus).not.toHaveBeenCalled();
  state.flush();
  expect(state.focus).toHaveBeenCalledOnce();
});
it("falls back to Settings for unknown routes", () => {
  const state = setup();
  state.controller.setRoute("unknown", { focus: false });
  expect(state.controller.route).toBe("settings");
  state.flush();
  expect(state.focus).not.toHaveBeenCalled();
});
it("preserves focus moved by the user before the navigation frame runs", () => {
  const state = setup();
  state.controller.setRoute("account");
  state.pages.ownerDocument.activeElement = {};
  state.flush();
  expect(state.focus).not.toHaveBeenCalled();
});
it("cancels stale focus when routes change rapidly or the modal closes", () => {
  const state = setup();
  state.controller.setRoute("account");
  state.controller.setRoute("about", { focus: false });
  state.flush();
  expect(state.focus).not.toHaveBeenCalled();
  state.controller.setRoute("account");
  state.close();
  state.flush();
  expect(state.focus).not.toHaveBeenCalled();
});
