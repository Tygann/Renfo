import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  DetailActions,
  DetailMetadata,
  DetailLogo,
} from "../../src/ui/detail/DetailSummary";
it("initially hides unavailable actions and metadata without fabricating values", () => {
  const output = renderToStaticMarkup(
    <>
      <DetailActions />
      <DetailMetadata />
      <DetailLogo />
    </>,
  );
  expect(output).toContain('id="detailActions" hidden=""');
  expect(output).toContain(
    'id="detailMetaRow" class="panelSurface detailCard" data-columns="0" hidden=""',
  );
  expect(output).toContain("/assets/images/renfo-logo.png");
  expect(output).not.toContain('href="#"');
});
