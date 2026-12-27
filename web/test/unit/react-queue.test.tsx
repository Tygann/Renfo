import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  QueueSkeleton,
  SubmissionCard,
  type StandardCard,
} from "../../src/ui/submissions/Queue";
const card: StandardCard = {
  kind: "standard",
  id: "1",
  type: "edit",
  typeLabel: "Festival Edit",
  name: "Festival",
  timestamp: "Today",
  statusLabel: "Pending",
  statusVariant: "badge--warning",
  sections: [
    {
      kind: "fields",
      title: "General",
      fields: [{ label: "Name", value: "<Festival>" }],
    },
  ],
  assets: [],
  notes: [],
  review: true,
  pending: true,
  submitter: "Tester",
  mount: () => {},
};
it("renders review choices and escapes untrusted proposed values", () => {
  const markup = renderToStaticMarkup(<SubmissionCard card={card} />);
  expect(markup).toContain("Select Festival edit submission");
  expect(markup).toContain("Approve");
  expect(markup).toContain("&lt;Festival&gt;");
  expect(markup).not.toContain("<Festival>");
});
it("has no live controls in the loading skeleton", () =>
  expect(renderToStaticMarkup(<QueueSkeleton includeActions />)).not.toContain(
    "<button",
  ));
