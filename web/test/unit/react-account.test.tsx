import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  AccountAvatar,
  AccountHeroIdentity,
  SettingsProfileIdentity,
} from "../../src/ui/account/AccountPresentation";
it("server shell displays guest identity and no retained account photo or role", () => {
  const markup = renderToStaticMarkup(
    <>
      <AccountAvatar kind="account" />
      <SettingsProfileIdentity />
      <AccountHeroIdentity />
    </>,
  );
  expect(markup).toContain('data-avatar-host="account"');
  expect(markup).toContain('data-lg-ignore="true"');
  expect(markup).toContain('id="authUserRole" hidden=""');
  expect(markup).toContain(">Guest<");
  expect(markup).not.toContain("avatarPhoto");
});
