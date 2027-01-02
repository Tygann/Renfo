import {
  AccountFriendsButton,
  AccountGuildsButton,
  AccountSocialProfileButton,
} from "../account/Friends";
import { SettingsPage } from "../settings/SettingsRoute";
import {
  AccountAvatar,
  AccountHeroIdentity,
  AccountTitle,
} from "../account/AccountPresentation";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function AccountPanel() {
  return (
    <SettingsPage
      route="account"
      id="settingsAccountView"
      className="settingsPage"
      data-route="account"
      aria-labelledby="settingsAccountTitle"
    >
      <header className="settingsPageHeader">
        <button
          id="settingsAccountBackBtn"
          type="button"
          className="settingsHeaderBackBtn toolbarButton toolbarButton--icon"
          aria-label="Back to settings"
          title="Back"
        >
          <i data-lucide="chevron-left" aria-hidden="true" />
        </button>
        <p id="settingsAccountTitle" className="settingsPageTitle">
          <AccountTitle />
        </p>
        <button
          id="settingsAccountEditBtn"
          type="button"
          className="settingsHeaderActionBtn toolbarButton"
          hidden
        >
          {"\n                Edit\n              "}
        </button>
      </header>
      <div className="settingsPageBody">
        <div id="authAccountHero">
          <div id="avatarEditor">
            <div className="avatarEditTarget">
              <AccountAvatar kind="hero" />
              <button
                type="button"
                className="avatarEditOverlay"
                data-avatar-edit=""
                aria-label="Edit profile photo"
                hidden
              >
                <i data-lucide="camera" aria-hidden="true" />
              </button>
            </div>
            <input
              id="avatarFile"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Choose profile photo"
              hidden
            />
            <button
              type="button"
              className="toolbarButton avatarRemovePhoto"
              data-avatar-remove=""
              hidden
            >
              {"\n                    Remove photo\n                  "}
            </button>
          </div>
          <AccountHeroIdentity />
        </div>
        <div id="authSignedOutView">
          <div
            id="authModeTabs"
            className="segmentedControl"
            role="tablist"
            aria-label="Account form mode"
          >
            <button
              id="authModeSignInBtn"
              type="button"
              className="segmentedControlOption is-active"
              role="tab"
              aria-selected="true"
            >
              {"\n                    Sign In\n                  "}
            </button>
            <button
              id="authModeSignUpBtn"
              type="button"
              className="segmentedControlOption"
              role="tab"
              aria-selected="false"
            >
              {"\n                    Create Account\n                  "}
            </button>
          </div>
          <form id="authForm">
            <div id="authDisplayNameRow" className="authField" hidden>
              <label htmlFor="authDisplayName">{"Username"}</label>
              <input
                id="authDisplayName"
                name="displayName"
                type="text"
                autoComplete="nickname"
                maxLength={60}
              />
            </div>
            <div className="authField">
              <label htmlFor="authEmail">{"Email"}</label>
              <input
                id="authEmail"
                name="email"
                type="email"
                autoComplete="email"
                required
              />
            </div>
            <div className="authField">
              <label htmlFor="authPassword">{"Password"}</label>
              <input
                id="authPassword"
                name="password"
                type="password"
                autoComplete="current-password"
                minLength={8}
                required
              />
            </div>
            <button id="authSubmitBtn" type="submit">
              {"Sign In"}
            </button>
          </form>
          <p id="authHelperText" hidden />
        </div>
        <div id="authSignedInView" hidden>
          <section id="accountBadgesSection" className="settingsSection" hidden>
            <div className="panelSectionHeader accountBadgesHeader">
              <p className="panelSectionHeading">{"Festival Badges"}</p>
            </div>
            <div id="accountBadgesGrid" className="accountBadgesGrid" />
            <p
              id="accountBadgesEmpty"
              className="accountBadgesEmpty"
              role="status"
              hidden
            />
          </section>
          <AccountSocialProfileButton />
          <AccountFriendsButton />
          <AccountGuildsButton />
          <form id="authAccountEditForm" hidden>
            <section className="panelSurface detailCard detailEditSectionCard sectionList">
              <label className="detailEditRow" htmlFor="authAccountUsername">
                <span className="detailEditRowLabel">{"Username"}</span>
                <input
                  id="authAccountUsername"
                  name="username"
                  type="text"
                  autoComplete="nickname"
                  maxLength={60}
                  required
                />
              </label>
              <label className="detailEditRow" htmlFor="accountEmail">
                <span className="detailEditRowLabel">{"Email"}</span>
                <input
                  id="accountEmail"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  aria-describedby="accountEmailHelp"
                />
              </label>
            </section>
            <p id="accountEmailHelp" className="detailEditHelpText">
              {
                "\n                    Confirm email changes in both inboxes.\n                  "
              }
            </p>
            <p className="accountEditSectionTitle">{"Password"}</p>
            <section className="panelSurface detailCard detailEditSectionCard sectionList">
              <label className="detailEditRow" htmlFor="accountNewPassword">
                <span className="detailEditRowLabel">{"New password"}</span>
                <input
                  id="accountNewPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  aria-describedby="accountPasswordHelp"
                />
              </label>
              <label className="detailEditRow" htmlFor="accountConfirmPassword">
                <span className="detailEditRowLabel">{"Confirm password"}</span>
                <input
                  id="accountConfirmPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  aria-describedby="accountPasswordHelp"
                />
              </label>
            </section>
            <p id="accountPasswordHelp" className="detailEditHelpText">
              {
                "\n                    Leave both password fields blank to keep your current password.\n                  "
              }
            </p>
          </form>
          <div id="authAccountActions" className="accountActionGroup">
            <button id="authSignOutBtn" type="button">
              {"Sign Out"}
            </button>
          </div>
        </div>
        <p id="authStatus" role="status" aria-live="polite" aria-atomic="true" hidden />
      </div>
    </SettingsPage>
  );
}
