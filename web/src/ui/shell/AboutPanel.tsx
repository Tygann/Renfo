import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { AboutBuildIdentifier, AboutBuildRevision } from "../about/BuildIdentifier";
import { SettingsPage } from "../settings/SettingsRoute";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function AboutPanel() {
  return (
    <SettingsPage
      route="about"
      id="settingsAboutView"
      className="settingsPage"
      data-route="about"
      aria-labelledby="settingsAboutTitle"
    >
      <header className="settingsPageHeader">
        <IconToolbarButton
          id="settingsAboutBackBtn"
          type="button"
          toolbarClassName="settingsHeaderBackBtn"
          aria-label="Back to settings"
          title="Back"
        >
          <StockToolbarGlyph name="chevron-left" />
        </IconToolbarButton>
        <p id="settingsAboutTitle" className="settingsPageTitle">
          {"About"}
        </p>
        <span className="settingsHeaderSpacer" aria-hidden="true" />
      </header>
      <div className="settingsPageBody">
        <div id="aboutBrand">
          <img
            id="aboutBrandLogo"
            src="/assets/images/renfo-logo.png"
            alt=""
            aria-hidden="true"
          />
          <p id="aboutBrandName">{"Renfo"}</p>
          <AboutBuildIdentifier />
        </div>
        <p id="aboutDescription">
          {
            "\n                Renfo is your ultimate companion for exploring the enchanting world of\n                Renaissance Festivals, designed by a passionate fair goer just like\n                yourself.\n              "
          }
        </p>
        <p id="aboutWeather">
          {"\n                Weather powered by:\n                "}
          <a
            href="https://weatherkit.apple.com/legal-attribution.html"
            target="_blank"
            rel="noopener noreferrer"
          >
            {"Apple Weather"}
          </a>
        </p>
        <p id="aboutLegal">
          {"\n                © "}
          <span className="siteYear" />
          {" Renfo. All rights reserved.\n              "}
        </p>
        <AboutBuildRevision />
      </div>
    </SettingsPage>
  );
}
