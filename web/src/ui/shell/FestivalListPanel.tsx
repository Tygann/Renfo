import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { FestivalSearchField } from "../catalog/FestivalSearchField";
import { useShellControlsReady } from "./ControlReadiness";
import { CatalogMenu, useCatalogFolded } from "../catalog/CatalogOptions";
import { AccountAvatar } from "../account/AccountPresentation";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function FestivalListPanel() {
  const controlsReady = useShellControlsReady();
  const folded = useCatalogFolded();
  return (
    <div id="listPanel" className="glassOutline">
      <div id="listHeader">
        <div id="listGrabber" aria-hidden="true" />
        <div id="brandRow">
          <a id="brandHomeLink" href="/" aria-label="Go to Renfo home">
            <img
              id="brandLogo"
              src="/assets/images/renfo-logo.png"
              alt=""
              aria-hidden="true"
            />
            <div id="brandTitle">
              <h1>{"Renfo"}</h1>
            </div>
          </a>
          <div id="headerActions">
            {!folded && <CatalogMenu key="catalog" disabled={!controlsReady} />}
            <IconToolbarButton
              key="account"
              id="accountOpenBtn"
              type="button"
              aria-label="Open settings"
              title="Settings"
              disabled={!controlsReady}
            >
              <AccountAvatar kind="account" />
            </IconToolbarButton>
            {folded && <CatalogMenu key="catalog" disabled={!controlsReady} />}
            <IconToolbarButton
              id="collapseBtn"
              toolbarClassName="collapseToolbar"
              aria-label="Collapse list panel"
              title="Collapse"
              disabled={!controlsReady}
            >
              <StockToolbarGlyph name="panel-left-close" weight="fill" />
            </IconToolbarButton>
          </div>
        </div>
        <FestivalSearchField />
        <div id="controlsRow" hidden>
          <div className="selectWrap">
            <div className="label">{"Group"}</div>
            <select id="groupSelect" defaultValue="none">
              <option value="none">{"None"}</option>
              <option value="state">{"State"}</option>
              <option value="status">{"Status"}</option>
              <option value="favorite">Favorite</option>
            </select>
          </div>
          <div className="selectWrap">
            <div className="label">{"Sort"}</div>
            <select id="sortSelect" defaultValue="name">
              <option value="name">{"Name"}</option>
              <option value="startDate">{"Start Date"}</option>
              <option value="distance">Distance</option>
            </select>
          </div>
        </div>
      </div>
      <div id="list" />
    </div>
  );
}
