import { AppIcon } from "../shared/AppIcon";
import { Fragment, useState } from "react";
import { publishSurface } from "../SurfaceRegistry";

export interface FestivalCard {
  id: string | number;
  name?: string;
  logoAssetUrl?: string;
}
export type ListIndicator =
  | { type: "days"; daysUntilStart: number }
  | { type: "status"; variant: string; ariaLabel: string; icon?: string; text?: string }
  | null;

interface CatalogRow<T extends FestivalCard> {
  festival: T;
  indicator: ListIndicator;
  favorite?: boolean;
}
interface Group<T extends FestivalCard> {
  key: string;
  rows: CatalogRow<T>[];
}

type CatalogState<T extends FestivalCard> =
  | { kind: "skeleton"; groupMode: string }
  | { kind: "loading" }
  | { kind: "failure"; message: string; retry: () => void }
  | {
      kind: "results";
      groups: Group<T>[];
      groupMode: string;
      selectedId: string | number | null;
      favoriteEmpty?: boolean;
      hiddenDiscontinuedMatch?: boolean;
      distanceSort?: { message: string; pending: boolean; retry: () => void };
      onSelect: (festival: T) => void;
      addFestival?: { signedIn: boolean; open: () => void };
      refreshIcons: () => void;
    };

const DEFAULT_LOGO = "/assets/images/renfo-logo.png";
function FestivalLogo({ url }: { url?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      className="rowLogo"
      alt=""
      aria-hidden="true"
      src={failed || !url ? DEFAULT_LOGO : url}
      onError={() => {
        if (!failed) setFailed(true);
      }}
    />
  );
}

function IconSlot({ name }: { name: string }) {
  return (
    <span className="rowStatusIndicatorIcon">
      <AppIcon name={name} weight="bold" />
    </span>
  );
}

function Indicator({ indicator }: { indicator: ListIndicator }) {
  if (!indicator) return null;
  if (indicator.type === "days") {
    const label = indicator.daysUntilStart === 1 ? "day" : "days";
    return (
      <div
        className="rowDaysUntil"
        aria-label={`${indicator.daysUntilStart} ${label} until start`}
      >
        <span className="rowDaysUntilValue">{indicator.daysUntilStart}</span>
        <span className="rowDaysUntilLabel">{label}</span>
      </div>
    );
  }
  return (
    <div
      className={`rowStatusIndicator rowStatusIndicator--${indicator.variant}`}
      aria-label={indicator.ariaLabel}
    >
      {indicator.icon ? (
        <IconSlot name={indicator.icon} />
      ) : (
        <span className="rowStatusIndicatorText">{indicator.text}</span>
      )}
    </div>
  );
}

const titleWidths = ["62%", "48%", "71%", "57%", "65%", "53%"];
const pillWidths = ["54px", "46px", "58px", "42px", "50px", "44px"];
function Skeleton({ groupMode }: { groupMode: string }) {
  return (
    <>
      {Array.from({ length: groupMode === "none" ? 1 : 2 }, (_, group) => (
        <Fragment key={group}>
          {groupMode !== "none" && (
            <div
              className="panelSectionTitle sectionHeader loadingSkeletonSectionHeader"
              aria-hidden="true"
            >
              <span
                className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--header"
                style={{ width: titleWidths[group] }}
              />
            </div>
          )}
          <div
            className="panelSurface sectionGroup sectionList loadingSkeletonSurface"
            aria-hidden="true"
          >
            {Array.from({ length: 5 }, (_, row) => {
              const index = (group * 5 + row) % titleWidths.length;
              return (
                <div key={row} className="row panelRow sectionRow loadingSkeletonListRow">
                  <div className="rowMain">
                    <span className="loadingSkeletonBlock rowLogo loadingSkeletonAvatar" />
                    <div className="loadingSkeletonCopy">
                      <span
                        className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--title"
                        style={{ width: titleWidths[index] }}
                      />
                    </div>
                  </div>
                  <span
                    className="loadingSkeletonBlock loadingSkeletonPill"
                    style={{ width: pillWidths[index] }}
                  />
                </div>
              );
            })}
          </div>
        </Fragment>
      ))}
    </>
  );
}

export function Catalog<T extends FestivalCard>({ state }: { state: CatalogState<T> }) {
  if (state.kind === "skeleton") return <Skeleton groupMode={state.groupMode} />;
  if (state.kind === "loading") return <p role="status">Loading festivals…</p>;
  if (state.kind === "failure")
    return (
      <>
        <p className="reviewEmptyState" role="status">
          {state.message}
        </p>
        <button type="button" className="panelRow fieldRow" onClick={state.retry}>
          Retry
        </button>
      </>
    );

  const empty = state.groups.every((group) => !group.rows.length);
  return (
    <>
      {state.distanceSort && (
        <div className="catalogDistanceNotice">
          <span role="status">{state.distanceSort.message}</span>
          <button
            type="button"
            disabled={state.distanceSort.pending}
            onClick={state.distanceSort.retry}
          >
            Refresh location
          </button>
        </div>
      )}
      {state.favoriteEmpty && (
        <p className="reviewEmptyState" role="status">
          No favorites yet. Mark a festival as a favorite from its More menu.
        </p>
      )}
      {empty && (
        <p className="reviewEmptyState" role="status">
          {state.hiddenDiscontinuedMatch
            ? "Matching discontinued festivals are hidden. Change this in Settings."
            : "No festivals match your filters."}
        </p>
      )}
      {state.groups.map((group) => (
        <Fragment key={group.key}>
          {state.groupMode !== "none" ? (
            <div className="panelSectionTitle sectionHeader">{group.key}</div>
          ) : (
            <div
              className="panelSectionTitle sectionHeader sectionHeaderSpacer"
              aria-hidden="true"
            >
              {" "}
            </div>
          )}
          <div className="panelSurface sectionGroup sectionList">
            {group.rows.map(({ festival, indicator, favorite }) => (
              <button
                key={festival.id}
                type="button"
                data-id={String(festival.id)}
                className={`row panelRow panelRow--interactive sectionRow${state.selectedId != null && String(state.selectedId) === String(festival.id) ? " is-selected" : ""}`}
                onClick={() => state.onSelect(festival)}
              >
                <div className="rowMain">
                  <FestivalLogo key={festival.logoAssetUrl} url={festival.logoAssetUrl} />
                  <p className="rowTitle sectionRowTitle">
                    {festival.name ?? "Untitled"}
                  </p>
                  {favorite && (
                    <span className="favoriteIndicator" role="img" aria-label="Favorite">
                      <AppIcon name="star" weight="fill" width={18} height={18} />
                    </span>
                  )}
                </div>
                <Indicator indicator={indicator} />
              </button>
            ))}
          </div>
        </Fragment>
      ))}
      {state.addFestival && (
        <div className="listNewFestivalCta">
          <span className="listNewFestivalCtaText">Don't see a festival?</span>
          <button
            type="button"
            className="listNewFestivalCtaBtn"
            onClick={state.addFestival.open}
          >
            {state.addFestival.signedIn ? "Let's add it!" : "Sign in to add it"}
          </button>
        </div>
      )}
    </>
  );
}

export function renderCatalog<T extends FestivalCard>(
  host: HTMLElement,
  state: CatalogState<T>,
) {
  if (state.kind === "skeleton") host.dataset.loadingState = "skeleton";
  else delete host.dataset.loadingState;
  publishSurface(host, <Catalog state={state} />);
}
