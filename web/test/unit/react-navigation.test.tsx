import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SettingsPage } from "../../src/ui/settings/SettingsRoute";
import { CatalogMenu } from "../../src/ui/catalog/CatalogOptions";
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
it("uses actual stock menu trigger and initially unmounted choices", () => {
  const markup = renderToStaticMarkup(<CatalogMenu disabled={false} />);
  expect(markup).toContain('data-renfo-control="optionsBtn"');
  expect(markup).toContain('aria-haspopup="menu"');
  expect(markup).toContain('aria-expanded="false"');
  expect(markup).not.toContain('data-renfo-menu="groupChoices"');
  expect(markup).not.toContain('data-renfo-menu="sortChoices"');
});
