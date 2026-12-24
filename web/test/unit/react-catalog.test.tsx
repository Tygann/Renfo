import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Catalog } from "../../src/ui/catalog/Catalog";

it("renders catalog retry, loading and skeleton without contradictory results", () => {
  const failure = renderToStaticMarkup(
    <Catalog state={{ kind: "failure", message: "Offline. Retry.", retry: () => {} }} />,
  );
  expect(failure).toContain('role="status"');
  expect(failure).toContain("Retry</button>");
  expect(failure).not.toContain("loadingSkeleton");
  const skeleton = renderToStaticMarkup(
    <Catalog state={{ kind: "skeleton", groupMode: "state" }} />,
  );
  expect(skeleton.match(/loadingSkeletonListRow/g)).toHaveLength(10);
  expect(skeleton).not.toContain("<button");
});

it("renders grouped selected festivals and account-aware add action", () => {
  const markup = renderToStaticMarkup(
    <Catalog
      state={{
        kind: "results",
        groups: [
          {
            key: "Texas",
            rows: [
              {
                festival: { id: 7, name: "Festival" },
                indicator: { type: "days", daysUntilStart: 1 },
              },
            ],
          },
        ],
        groupMode: "state",
        selectedId: 7,
        onSelect: () => {},
        refreshIcons: () => {},
        addFestival: { signedIn: false, open: () => {} },
      }}
    />,
  );
  expect(markup).toContain("Texas");
  expect(markup).toContain("is-selected");
  expect(markup).toContain('aria-label="1 day until start"');
  expect(markup).toContain("Sign in to add it");
});
