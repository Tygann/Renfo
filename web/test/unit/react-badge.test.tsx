import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  BadgeAttendance,
  BadgeGrid,
  MedalInterior,
} from "../../src/ui/badges/BadgeSurfaces";
import { NearbyOptions } from "../../src/ui/badges/NearbyOptions";
it("renders meaningful verified badge labels and distinct loading state", () => {
  expect(
    renderToStaticMarkup(<BadgeGrid cards={[]} loading />).match(
      /accountBadgeButton--loading/g,
    ),
  ).toHaveLength(3);
  expect(
    renderToStaticMarkup(
      <BadgeGrid
        cards={[{ id: 2, name: "Festival", years: 1, logo: null, open: () => {} }]}
      />,
    ),
  ).toContain('aria-label="Open Festival badge, 1 year"');
  expect(
    renderToStaticMarkup(<MedalInterior image={{ logo: null, artwork: "/art.png" }} />),
  ).toContain("festivalBadgeMedallionInner--artwork");
});
it("uses known local date and disables check-in option while busy", () => {
  const markup = renderToStaticMarkup(
    <BadgeAttendance
      badge={{
        attendanceYears: [2026],
        checkIns: [{ attendanceYear: 2026, checkedInLocalDate: "2026-11-14" }],
      }}
    />,
  );
  expect(markup).toContain('aria-pressed="true"');
  expect(markup).toContain("November 14, 2026");
  expect(
    renderToStaticMarkup(
      <NearbyOptions
        busy
        options={[
          {
            id: 1,
            name: "Festival",
            logo: "/logo.png",
            distance: "1 mi",
            select: () => {},
          },
        ]}
        refresh={() => {}}
      />,
    ),
  ).toContain('disabled=""');
});
