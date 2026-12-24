import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  ProposalSections,
  ScheduleContent,
} from "../../src/ui/submissions/ScheduleReview";
it("renders actual season, opening and validated source links without executing untrusted markup", () => {
  const proposal = {
    expectedVersion: 1,
    season: { label: "<Festival>", startDate: "2026-01-01" },
    dates: [{ startDate: "2026-01-01", openingTime: "12:00", closingTime: "18:00" }],
    evidence: [{ url: "javascript:alert(1)", excerpt: "<script>" }],
  };
  const markup = renderToStaticMarkup(<ProposalSections proposal={proposal} />);
  expect(markup).toContain("&lt;Festival&gt;");
  expect(markup).toContain("12:00 PM");
  expect(markup).toContain("Source URL unavailable");
  expect(markup).not.toContain('href="javascript:');
  const pending = renderToStaticMarkup(
    <ScheduleContent
      schedule={{
        proposal,
        pending: true,
        loadPublished: async () => ({ ready: false, current: null, summary: "None" }),
        reportReady: () => {},
      }}
    />,
  );
  expect(pending).toContain("Loading published schedule");
  expect(pending).toContain("Loading current schedule");
});
