import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SettingsPage } from "../../src/ui/settings/SettingsRoute";
import { CatalogOptions } from "../../src/ui/catalog/CatalogOptions";
it("initially displays only Settings root and keeps other routes mounted", () => {
  const markup = renderToStaticMarkup(
    <>
      <SettingsPage route="settings" id="root">
        Settings
      </SettingsPage>
      <SettingsPage route="account" id="account">
        Account
      </SettingsPage>
    </>,
  );
  expect(markup).toContain('<section id="root">Settings');
  expect(markup).toContain('<section id="account" hidden="">Account');
});
it("uses actual current selection labels and collapsed choices", () => {
  const markup = renderToStaticMarkup(<CatalogOptions />);
  expect(markup).toContain('id="groupChoices" class="optionsChoices" hidden=""');
  expect(markup).toContain('id="groupSummary" class="optionsValue">None');
  expect(markup).toContain('id="sortSummary" class="optionsValue">Name');
});
