import { AppIcon } from "../shared/AppIcon";
import { GlassSurface } from "@tygann/glasskit/react";
import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { flushSync } from "react-dom";
interface Summary {
  title: string;
  favorite: boolean;
  logo: string | null;
  status: string;
  established: string;
  attendance: string;
  distance: string;
  date: string;
  time: string;
  address: string;
  location: string;
  country: string;
  description: string;
  updated: string;
  directions: string | null;
  call: string | null;
  email: string | null;
  website: string | null;
}
const empty: Summary = {
  title: "",
  favorite: false,
  logo: null,
  status: "",
  established: "",
  attendance: "",
  distance: "",
  date: "",
  time: "",
  address: "",
  location: "",
  country: "",
  description: "",
  updated: "",
  directions: null,
  call: null,
  email: null,
  website: null,
};
let current = empty;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const useSummary = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => empty,
  );
export function updateDetailSummary(patch: Partial<Summary>) {
  if (
    Object.entries(patch).every(([key, value]) => current[key as keyof Summary] === value)
  )
    return;
  flushSync(() => {
    current = { ...current, ...patch };
    for (const listener of listeners) listener();
  });
}
export function clearDetailSummary() {
  updateDetailSummary(empty);
}
const fallback = "/assets/images/renfo-logo.png";
export function DetailLogo({ header = false }: { header?: boolean }) {
  const { logo } = useSummary();
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <img
      id={header ? "detailHeaderLogo" : "detailHeroLogo"}
      src={!logo || failed === logo ? fallback : logo}
      alt=""
      aria-hidden="true"
      onError={() => setFailed(logo)}
    />
  );
}
export function DetailTitle({ header = false }: { header?: boolean }) {
  const { title, favorite } = useSummary();
  return (
    <p
      id={header ? "detailHeaderTitle" : "detailTitle"}
      aria-hidden={header ? true : undefined}
    >
      {title}
      {favorite && (
        <span
          className="detailFavoriteIndicator favoriteIndicator"
          role="img"
          aria-label="Favorite"
        >
          <AppIcon name="star" weight="fill" width={18} height={18} />
        </span>
      )}
    </p>
  );
}
export function DetailMetadata() {
  const { status, attendance, established, distance } = useSummary();
  const items = [
    ["Status", status],
    ["Attendance", attendance],
    ["Established", established],
    ["Distance", distance],
  ];
  const count = items.filter(([, value]) => value.trim()).length;
  let prior = false;
  const normalized = status.toLowerCase();
  return (
    <section
      id="detailMetaRow"
      className="panelSurface detailCard"
      data-columns={count}
      hidden={!count}
      style={
        count ? ({ "--detail-meta-columns": String(count) } as CSSProperties) : undefined
      }
    >
      {items.map(([label, value]) => {
        const hasValue = Boolean(value.trim());
        const predecessor = hasValue && prior;
        if (hasValue) prior = true;
        const statusClass =
          label === "Status" && (normalized === "active" || normalized === "discontinued")
            ? ` is-${normalized}`
            : "";
        return (
          <div
            key={label}
            id={`detailMeta${label}Item`}
            className={"detailMetaItem" + (predecessor ? " has-visible-predecessor" : "")}
            hidden={!hasValue}
          >
            <p className="detailMetaLabel">{label}</p>
            <p
              id={`detailMeta${label}Value`}
              className={"detailMetaValue" + statusClass}
              aria-label={
                label === "Distance"
                  ? value === "—"
                    ? "Distance unavailable"
                    : `Straight-line distance: ${value}`
                  : undefined
              }
            >
              {value}
            </p>
          </div>
        );
      })}
    </section>
  );
}
export function DetailScheduleValue({ kind }: { kind: "date" | "time" }) {
  const summary = useSummary();
  return (
    <span
      id={kind === "date" ? "detailDateValue" : "detailTimeValue"}
      className="detailInfoValue sectionRowTitle"
    >
      {summary[kind]}
    </span>
  );
}
function Glyph({ name, className }: { name: string; className: string }) {
  return (
    <span className={className} aria-hidden="true">
      <AppIcon name={name} />
    </span>
  );
}
// Native-inspired regular detail actions use the same pinned local icon family.
function DetailActionGlyph({
  name,
}: {
  name: "navigation" | "phone" | "mail" | "globe";
}) {
  return (
    <span className="detailActionIcon" aria-hidden="true">
      <AppIcon name={name} weight="regular" />
    </span>
  );
}
export function DetailActions() {
  const state = useSummary();
  const items = [
    {
      key: "Directions",
      label: "Get directions",
      href: state.directions,
      icon: "navigation",
      external: true,
    },
    {
      key: "Call",
      label: "Call festival",
      href: state.call,
      icon: "phone",
      external: false,
    },
    {
      key: "Email",
      label: "Email festival",
      href: state.email,
      icon: "mail",
      external: false,
    },
    {
      key: "Website",
      label: "Open website",
      href: state.website,
      icon: "globe",
      external: true,
    },
  ] as const;
  const count = items.filter((item) => Boolean(item.href)).length;
  return (
    <section
      id="detailActions"
      hidden={!count}
      style={
        count
          ? ({ "--detail-action-columns": String(count) } as CSSProperties)
          : undefined
      }
    >
      {items.map((item) => (
        <GlassSurface
          data-renfo-live-native-face=""
          as="a"
          radius="capsule"
          key={item.key}
          id={"detailAction" + item.key}
          className={"detailAction" + (!item.href ? " is-disabled" : "")}
          href={item.href ?? undefined}
          aria-label={item.label}
          title={item.label}
          aria-disabled={!item.href ? "true" : undefined}
          hidden={!item.href}
          target={item.href && item.external ? "_blank" : undefined}
          rel={item.href && item.external ? "noopener noreferrer" : undefined}
        >
          <DetailActionGlyph name={item.icon} />
        </GlassSurface>
      ))}
    </section>
  );
}
export function DetailAddress() {
  const { directions, address, location, country } = useSummary();
  return (
    <div id="detailAddressCard">
      <section className="panelSurface detailCard detailAddressPanel sectionList">
        <a
          id="detailAddressOpenBtn"
          className={
            "detailAddressRow panelRow panelRow--interactive sectionRow sectionRowMultiline" +
            (!directions ? " is-disabled" : "")
          }
          href={directions ?? undefined}
          aria-disabled={!directions ? "true" : undefined}
          aria-label="Open address in maps"
          title="Open in maps"
          target={directions ? "_blank" : undefined}
          rel={directions ? "noopener noreferrer" : undefined}
        >
          <span className="detailAddressText panelRowCopy sectionRowBody">
            <span id="detailAddressLine1" className="detailAddressLine sectionRowTitle">
              {address}
            </span>
            <span id="detailAddressLine2" className="detailAddressLine sectionRowMeta">
              {location}
            </span>
            <span id="detailAddressLine3" className="detailAddressLine sectionRowMeta">
              {country}
            </span>
          </span>
          <span
            className="detailAddressChevron panelRowTrailing sectionRowTrailing"
            aria-hidden="true"
          >
            <Glyph name="corner-up-right" className="icon" />
          </span>
        </a>
      </section>
    </div>
  );
}
export function DetailDescription() {
  const { description } = useSummary();
  return (
    <div id="detailDescriptionCard" hidden={!description}>
      <p className="panelSectionTitle sectionHeader detailSectionHeader">About</p>
      <section className="panelSurface detailCard detailDescriptionPanel sectionContent">
        <p id="detailDesc" className="sectionContentText">
          {description}
        </p>
      </section>
    </div>
  );
}
export function DetailUpdated() {
  const { updated } = useSummary();
  return (
    <p id="detailLastUpdated" hidden={!updated}>
      {updated}
    </p>
  );
}
