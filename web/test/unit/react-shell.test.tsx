import { getSubmissionFormModel } from "../../src/features/submission-form-renderer.js";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AppShell } from "../../src/ui/AppShell";
import expectedIds from "./react-shell-ids.json";

it("renders the real app structure and preserves stable entry-point controls", () => {
  const markup = renderToStaticMarkup(<AppShell />);
  expect(
    [...markup.matchAll(/\bid="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((id) => !/^_[rR]_[a-z0-9]+_-trigger$/.test(id))
      .sort(),
  ).toEqual(
    [
      ...expectedIds,
      ...["basic", "advanced"].flatMap((placement) =>
        getSubmissionFormModel("create", placement as "basic" | "advanced").flatMap(
          (section) => section.fields.map((field) => field.id),
        ),
      ),
      ...getSubmissionFormModel("edit").flatMap((section) =>
        section.fields.map((field) => field.id),
      ),
    ].sort(),
  );
  for (const id of [
    "expandPill",
    "mobileSheetHost",
    "mobileSheetShell",
    "listPanel",
    "list",
    "detailPanel",
    "detailBody",
    "map",
    "mobileMapControls",
    "mapCheckInBtn",
    "mapFriendsBtn",
    "friendsModal",
    "nearbyCheckInModal",
    "authModal",
    "settingsPages",
    "settingsRootView",
    "settingsAccountView",
    "settingsReviewView",
    "settingsSubmissionsView",
    "appFeedNotice",
    "appToast",
  ]) {
    expect(markup.match(new RegExp(`id="${id}"`, "g")), id).toHaveLength(1);
  }
  expect(markup).toMatch(/id="map"[^>]*><\/div>/);
  expect(markup).toMatch(/id="list"[^>]*><\/div>/);
  expect(markup).toContain('aria-live="polite"');
  expect(markup).toContain('aria-label="Check in nearby"');
  expect(markup.match(/data-gk-live-toolbar=""/g)).toHaveLength(3);
  expect(markup.match(/data-gk-live-item=""/g)).toHaveLength(4);
  expect(markup).toContain('data-renfo-control="optionsBtn"');
  expect(markup).toContain('data-renfo-control="detailMoreBtn"');
  expect(markup).toContain('data-renfo-control="reviewMenuBtn"');
  expect(markup).toContain('data-renfo-control="submissionsMenuBtn"');
  expect(markup.match(/id="_[rR]_[a-z0-9]+_-trigger"/g)).toHaveLength(5);
  expect(markup).toContain('aria-label="Friends"');
  expect(markup).toContain('aria-label="Go to Renfo home"');
  // The stock field owns its clear action and input; the input ref supplies the
  // preserved #search controller ID at mount, covered in the real browser.
  expect(markup).toContain('data-lg-field="search"');
  expect(markup).toContain('aria-label="Search festivals"');
  expect(markup).toContain('data-glasskit-inline-picker-trigger=""');
  expect(markup).toContain('aria-label="App theme: System"');
  expect(markup).toContain('id="festivalVisibilityLabel"');
  expect(markup).toContain('aria-labelledby="festivalVisibilityLabel"');
  expect(markup).not.toContain('id="discontinuedToggleRow"');
});
