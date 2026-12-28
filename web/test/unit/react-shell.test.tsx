import { getSubmissionFormModel } from "../../src/features/submission-form-renderer.js";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AppShell } from "../../src/ui/AppShell";
import expectedIds from "./react-shell-ids.json";

it("renders the real app structure and preserves stable entry-point controls", () => {
  const markup = renderToStaticMarkup(<AppShell />);
  expect([...markup.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]).sort()).toEqual(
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
  expect(markup).toContain('aria-label="Friends"');
  expect(markup).toContain('aria-label="Go to Renfo home"');
});
