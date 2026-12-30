import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PublicScheduleCard, PublicSchedule } from "../../src/ui/detail/PublicSchedule";
it("shows no disclosure before a useful verified schedule, and preserves past and exception labels", () => {
  const header = renderToStaticMarkup(<PublicSchedule />);
  expect(header).not.toContain('aria-expanded="false"');
  expect(header).toContain('data-phosphor-icon="calendar-dots"');
  const markup = renderToStaticMarkup(
    <PublicScheduleCard
      model={{
        pastLabel: "2025 opening days",
        incomplete: true,
        groups: [
          {
            icon: "calendar-days",
            title: "Opening day",
            dates: "Dec 1",
            hours: null,
            exception: "Cancelled",
            notes: [],
            ticket: null,
          },
        ],
      }}
    />,
  );
  expect(markup).toContain('data-phosphor-icon="calendar-dots"');
  expect(markup).toContain("Past season");
  expect(markup).toContain("Cancelled");
  expect(markup).toContain("More opening days may be announced.");
});
