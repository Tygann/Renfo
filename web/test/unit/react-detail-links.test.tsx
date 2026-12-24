import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DetailLinks } from "../../src/ui/detail/DetailLinks";
it("keeps external links labeled and isolated from their opener", () => {
  const output = renderToStaticMarkup(
    <DetailLinks
      links={[
        {
          label: "Tickets",
          href: "https://example.com/tickets",
          iconMarkup: "",
          external: true,
        },
      ]}
      variant="resource"
      refresh={() => {}}
    />,
  );
  expect(output).toContain('aria-label="Tickets"');
  expect(output).toContain('rel="noopener noreferrer"');
  expect(output).toContain("detailResourceLabel");
});
