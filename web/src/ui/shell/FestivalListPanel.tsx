import { useShellControlsReady } from "./ControlReadiness";
import { PanelGlassLayer } from "../glass/PanelGlassLayer";
import { CatalogOptions } from "../catalog/CatalogOptions";
import { AccountAvatar } from "../account/AccountPresentation";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function FestivalListPanel() {
  const controlsReady = useShellControlsReady();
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
            <button
              id="optionsBtn"
              type="button"
              className="toolbarButton toolbarButton--icon"
              aria-label="Display grouping and sorting options"
              title="Options"
              data-glass-host
              disabled={!controlsReady}
            >
              <PanelGlassLayer />
              <span className="icon" aria-hidden="true">
                <i data-lucide="more-horizontal" />
              </span>
            </button>
            <button
              id="accountOpenBtn"
              type="button"
              className="toolbarButton toolbarButton--icon"
              aria-label="Open settings"
              title="Settings"
              data-glass-host
              disabled={!controlsReady}
            >
              <PanelGlassLayer />
              <AccountAvatar kind="account" />
            </button>
            <button
              id="collapseBtn"
              className="toolbarButton toolbarButton--icon"
              aria-label="Collapse list panel"
              title="Collapse"
              data-glass-host
              disabled={!controlsReady}
            >
              <PanelGlassLayer />
              <span className="icon" aria-hidden="true">
                <i data-lucide="panel-left-close" />
              </span>
            </button>
          </div>
        </div>
        <div id="optionsMenu" className="glassOutline" hidden>
          <CatalogOptions />
        </div>
        <div id="searchWrap">
          <span id="searchIcon" aria-hidden="true">
            <i data-lucide="search" />
          </span>
          <input
            id="search"
            aria-label="Search festivals"
            type="search"
            placeholder="Search"
            autoComplete="off"
          />
          <button
            id="searchClearBtn"
            type="button"
            aria-label="Clear search"
            title="Clear search"
            hidden
          >
            <i data-lucide="x" aria-hidden="true" />
          </button>
        </div>
        <div id="controlsRow" hidden>
          <div className="selectWrap">
            <div className="label">{"Group"}</div>
            <select id="groupSelect" defaultValue="none">
              <option value="none">{"None"}</option>
              <option value="state">{"State"}</option>
              <option value="status">{"Status"}</option>
            </select>
          </div>
          <div className="selectWrap">
            <div className="label">{"Sort"}</div>
            <select id="sortSelect" defaultValue="name">
              <option value="name">{"Name"}</option>
              <option value="startDate">{"Start Date"}</option>
            </select>
          </div>
        </div>
      </div>
      <div id="list" />
    </div>
  );
}
