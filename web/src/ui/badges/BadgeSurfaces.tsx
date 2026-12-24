import { useState } from "react";
import { publishSurface } from "../SurfaceRegistry";

export interface MedalImage {
  logo: string | null;
  artwork?: string;
}
export interface BadgeCard extends MedalImage {
  id: string | number;
  name: string;
  years?: number;
  shortName?: string;
  open: () => void;
}
const fallbackLogo = "/assets/images/renfo-logo.png";

export function MedalInterior({ image }: { image: MedalImage }) {
  const [failure, setFailure] = useState<"artwork" | "logo" | null>(null);
  const artwork = Boolean(image.artwork && failure === null);
  const source = artwork
    ? image.artwork
    : failure === "logo"
      ? fallbackLogo
      : image.logo || fallbackLogo;
  return (
    <span
      className={`festivalBadgeMedallionInner${artwork ? " festivalBadgeMedallionInner--artwork" : ""}`}
      aria-hidden="true"
    >
      <span className="festivalBadgeBevel" />
      <span className="festivalBadgeEnamel" />
      <img
        className="festivalBadgeLogo"
        alt=""
        decoding="async"
        draggable={false}
        src={source}
        onError={() => setFailure(artwork ? "artwork" : "logo")}
      />
    </span>
  );
}
function Medal({ image }: { image: MedalImage }) {
  return (
    <span className="festivalBadgeMedallion festivalBadgeMedallion--mini">
      <MedalInterior key={JSON.stringify(image)} image={image} />
    </span>
  );
}

export function BadgeGrid({
  cards,
  loading = false,
}: {
  cards: BadgeCard[];
  loading?: boolean;
}) {
  if (loading)
    return (
      <>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="accountBadgeButton accountBadgeButton--loading"
            aria-hidden="true"
          >
            <span className="festivalBadgeMedallion festivalBadgeMedallion--mini">
              <span className="festivalBadgeMedallionInner">
                <span className="festivalBadgeBevel" />
                <span className="festivalBadgeEnamel" />
              </span>
            </span>
          </div>
        ))}
      </>
    );
  return (
    <>
      {cards.map((card) => {
        const count =
          card.years === undefined
            ? undefined
            : `${card.years} ${card.years === 1 ? "year" : "years"}`;
        return (
          <button
            key={card.id}
            className="accountBadgeButton"
            type="button"
            data-festival-id={count === undefined ? undefined : String(card.id)}
            title={count === undefined ? undefined : card.name}
            aria-label={
              count === undefined
                ? `Preview ${card.name} badge`
                : `Open ${card.name} badge, ${count}`
            }
            onClick={card.open}
          >
            <Medal image={{ logo: card.logo, artwork: card.artwork }} />
            <span className="accountBadgeName">{card.shortName ?? card.name}</span>
            {count !== undefined && <span className="accountBadgeYears">{count}</span>}
          </button>
        );
      })}
    </>
  );
}
export function renderBadgeGrid(host: HTMLElement, cards: BadgeCard[], loading = false) {
  publishSurface(host, <BadgeGrid cards={cards} loading={loading} />);
}
export function renderMedalInterior(host: HTMLElement, image: MedalImage) {
  publishSurface(host, <MedalInterior key={JSON.stringify(image)} image={image} />);
}

interface CheckInRecord {
  attendanceYear: number | string;
  checkedInLocalDate?: string;
  checkedInAt?: string;
}
export interface Attendance {
  attendanceYears: number[];
  checkIns?: CheckInRecord[];
}
export function BadgeAttendance({ badge }: { badge: Attendance }) {
  const [selected, setSelected] = useState(badge.attendanceYears[0]);
  const checkIn = badge.checkIns?.find(
    (item) => Number(item.attendanceYear) === Number(selected),
  );
  const localDate = checkIn?.checkedInLocalDate;
  const date = new Date(
    localDate ? `${localDate}T12:00:00Z` : (checkIn?.checkedInAt ?? ""),
  );
  const description =
    selected === undefined
      ? ""
      : Number.isNaN(date.getTime())
        ? `${selected}: Check-in date unavailable.`
        : `Checked in ${new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date)}${localDate ? "" : " (UTC)"}`;
  return (
    <>
      {badge.attendanceYears.map((year) => (
        <button
          key={year}
          className="badgeDetailYearChip"
          type="button"
          aria-label={`View ${year} check-in date`}
          aria-pressed={year === selected}
          onClick={() => setSelected(year)}
        >
          {year}
        </button>
      ))}
      <p className="badgeDetailCheckInDate" aria-live="polite">
        {description}
      </p>
    </>
  );
}
export function renderAttendance(host: HTMLElement, badge: Attendance | null) {
  publishSurface(
    host,
    badge ? <BadgeAttendance key={JSON.stringify(badge)} badge={badge} /> : null,
  );
}
