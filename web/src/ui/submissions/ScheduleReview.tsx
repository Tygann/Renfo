import { AppIcon } from "../shared/AppIcon";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
type Value = string | number | null | undefined;
interface Season {
  label?: string;
  year?: number;
  startDate?: string;
  endDate?: string;
  timezone?: string;
  dateStatus?: string;
  eventStatus?: string;
  scheduleCompleteness?: string;
  ticketUrl?: string;
}
interface Opening {
  id?: string;
  startDate?: string;
  endDate?: string;
  openingTime?: string;
  closingTime?: string;
  eventType?: string;
  status?: string;
  admissionType?: string;
  theme?: string;
  lastEntryTime?: string;
  minimumAge?: number;
  icon?: string;
  themeDescription?: string;
  ticketUrl?: string;
}
interface Evidence {
  url?: string;
  sourceType?: string;
  publishedAt?: string;
  excerpt?: string;
}
export interface Proposal {
  seasonId?: string | null;
  expectedVersion: number;
  season?: Season;
  dates?: Opening[];
  evidence?: Evidence[];
}
export interface PublishedSchedule {
  ready: boolean;
  current: Proposal | null;
  summary: string;
}
export interface SchedulePresentation {
  proposal: Proposal;
  pending: boolean;
  loadPublished: () => Promise<PublishedSchedule>;
  reportReady: (ready: boolean) => void;
}
const readable = (value: Value) => String(value ?? "").replaceAll("_", " ");
const dateLabel = (value?: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value ?? "")
    ? new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : value || "Date TBD";
const timeLabel = (value?: string) => {
  if (!value) return null;
  const [hour, minute] = value.split(":").map(Number);
  return !Number.isInteger(hour) || !Number.isInteger(minute)
    ? value
    : `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
};
const dateRange = (start?: string, end?: string) =>
  start === end || !end ? dateLabel(start) : `${dateLabel(start)} – ${dateLabel(end)}`;
function Row({
  label,
  value,
  link = false,
}: {
  label: string;
  value: Value;
  link?: boolean;
}) {
  if (value === null || value === undefined || value === "") return null;
  let href: URL | undefined;
  if (link)
    try {
      const url = new URL(String(value));
      if (["https:", "http:"].includes(url.protocol)) href = url;
    } catch {
      /* plain text */
    }
  return (
    <div className="reviewField fieldRow fieldRow--static">
      <span className="reviewFieldLabel fieldRowLabel">{label}</span>
      <p className="reviewFieldValue fieldRowValue">
        {href ? (
          <a
            className="reviewResourceLink"
            href={href.href}
            title={String(value)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${label}: ${value} (opens in a new tab)`}
          >
            {href.hostname.replace(/^www\./, "")}
          </a>
        ) : (
          String(value)
        )}
      </p>
    </div>
  );
}
function OpeningRow({ row, linked }: { row: Opening; linked: boolean }) {
  const hours = [timeLabel(row.openingTime), timeLabel(row.closingTime)]
    .filter(Boolean)
    .join(" – ");
  const details = [
    row.eventType && row.eventType !== "general_admission"
      ? readable(row.eventType)
      : null,
    row.status && row.status !== "scheduled" ? readable(row.status) : null,
    row.admissionType && row.admissionType !== "unknown"
      ? readable(row.admissionType)
      : null,
    row.theme,
  ]
    .filter(Boolean)
    .join(" · ");
  const extra = [
    ["Last entry", timeLabel(row.lastEntryTime)],
    ["Minimum age", row.minimumAge],
    ["Icon", row.icon],
    ["Theme details", row.themeDescription],
    ["Tickets", row.ticketUrl],
  ] as [string, Value][];
  const visible = extra.filter(
    ([, value]) => value !== undefined && value !== null && value !== "",
  );
  return (
    <div className="scheduleReviewOpening">
      <div className="scheduleReviewOpeningMain">
        <strong>{dateRange(row.startDate, row.endDate)}</strong>
        <span>{hours || "Hours not provided"}</span>
      </div>
      {details && <p className="scheduleReviewOpeningDetail">{details}</p>}
      {visible.length > 0 && (
        <div className="scheduleReviewOpeningExtra">
          {visible.map(([label, value]) => (
            <Row
              key={label}
              label={label}
              value={value}
              link={linked && label === "Tickets"}
            />
          ))}
        </div>
      )}
    </div>
  );
}
function EvidenceItem({ item }: { item: Evidence }) {
  let url: URL | undefined;
  if (item.url)
    try {
      const parsed = new URL(item.url);
      if (["https:", "http:"].includes(parsed.protocol)) url = parsed;
    } catch {
      /* unavailable */
    }
  const year = url?.pathname.match(/(?:^|\D)(20\d{2})(?:\D|$)/)?.[1];
  const label =
    url && /timezone|coordinate/i.test(url.pathname)
      ? "Timezone lookup"
      : item.sourceType === "ticketing"
        ? `${year ? year + " " : ""}Ticket page`
        : item.sourceType === "festival_website"
          ? "Festival announcement"
          : item.sourceType === "official_social"
            ? "Official social post"
            : item.sourceType === "organizer"
              ? "Organizer source"
              : "Supporting source";
  return (
    <div className="scheduleReviewEvidenceItem">
      <p className="scheduleReviewEvidenceType">
        {readable(item.sourceType || "Source")}
        {item.publishedAt ? ` · ${item.publishedAt}` : ""}
      </p>
      {url ? (
        <>
          <a href={url.href} title={url.href} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
          <span className="scheduleReviewEvidenceHost">{url.hostname}</span>
        </>
      ) : (
        <span>Source URL unavailable</span>
      )}
      <p className="scheduleReviewEvidenceExcerpt">
        {item.excerpt || "No excerpt provided"}
      </p>
    </div>
  );
}
export function ProposalSections({
  proposal,
  published = false,
  linked = false,
}: {
  proposal: Proposal;
  published?: boolean;
  linked?: boolean;
}) {
  const season = proposal.season ?? {},
    dates = proposal.dates ?? [];
  const seasonRows = [
    ["Timezone", season.timezone],
    ["Date status", season.dateStatus && readable(season.dateStatus)],
    ["Event status", season.eventStatus && readable(season.eventStatus)],
    [
      "Opening coverage",
      season.scheduleCompleteness && readable(season.scheduleCompleteness),
    ],
    ["Tickets", season.ticketUrl],
  ] as [string, Value][];
  const visible = seasonRows.filter(
    ([, value]) => value !== undefined && value !== null && value !== "",
  );
  return (
    <>
      <section className="submissionCardSection">
        <p className="panelSectionTitle detailEditSectionTitle">
          {published ? "Published season" : "Proposed season"}
        </p>
        <div className="panelSurface detailCard scheduleReviewSeason">
          <strong>
            {season.label || (season.year ? String(season.year) : "Season")}
          </strong>
          <span>{dateRange(season.startDate, season.endDate)}</span>
          {visible.length > 0 && (
            <div className="scheduleReviewSeasonRows">
              {visible.map(([label, value]) => (
                <Row
                  key={label}
                  label={label}
                  value={value}
                  link={linked && label === "Tickets"}
                />
              ))}
            </div>
          )}
        </div>
      </section>
      <section className="submissionCardSection">
        <p className="panelSectionTitle detailEditSectionTitle">
          Opening days ({dates.length})
        </p>
        <div className="panelSurface detailCard scheduleReviewOpenings">
          {dates.length ? (
            dates.map((row, index) => (
              <OpeningRow key={row.id ?? index} row={row} linked={linked} />
            ))
          ) : (
            <p className="scheduleReviewEmpty">No individual opening days recorded.</p>
          )}
        </div>
      </section>
      {!published && Boolean(proposal.evidence?.length) && (
        <section className="submissionCardSection">
          <p className="panelSectionTitle detailEditSectionTitle">
            Evidence ({proposal.evidence!.length})
          </p>
          <div className="panelSurface detailCard scheduleReviewEvidence">
            {proposal.evidence!.map((item, index) => (
              <EvidenceItem key={index} item={item} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
function Changes({
  proposal,
  current,
}: {
  proposal: Proposal;
  current: Proposal | null;
}) {
  const entries: { label: string; before?: string; after: string }[] = [];
  const season = proposal.season ?? {},
    previous = current?.season;
  if (previous) {
    const fields: [keyof Season, string, (v: Value) => string][] = [
      ["startDate", "First date", (v) => dateLabel(v == null ? undefined : String(v))],
      ["endDate", "Last date", (v) => dateLabel(v == null ? undefined : String(v))],
      ["timezone", "Timezone", (v) => String(v || "Not set")],
      ["scheduleCompleteness", "Opening coverage", readable],
      ["dateStatus", "Date status", readable],
      ["eventStatus", "Event status", readable],
      ["ticketUrl", "Tickets", (v) => String(v || "Not set")],
    ];
    for (const [key, label, format] of fields)
      if ((season[key] ?? null) !== (previous[key] ?? null))
        entries.push({
          label,
          before: format(previous[key]),
          after: format(season[key]),
        });
  } else
    entries.push({
      label: "Season",
      after: proposal.seasonId
        ? "Published season unavailable"
        : `New ${season.label || "season"}`,
    });
  const dates = proposal.dates ?? [],
    added = dates.filter((row) => !row.id).length,
    updated = dates.length - added;
  if (added) entries.push({ label: "Opening days", after: `${added} added` });
  if (updated && current?.dates?.length)
    entries.push({ label: "Opening days", after: `${updated} retained or updated` });
  return entries.length ? (
    <ul className="scheduleReviewChangeList">
      {entries.map((item, index) => (
        <li key={index}>
          <span>{item.label}</span>
          {item.before !== undefined ? (
            <span>
              <s>{item.before}</s>
              <strong>{item.after}</strong>
            </span>
          ) : (
            <strong>{item.after}</strong>
          )}
        </li>
      ))}
    </ul>
  ) : (
    <p className="scheduleReviewEmpty">No visible schedule changes found.</p>
  );
}
type ComparisonState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; data: PublishedSchedule };
export function ScheduleContent({
  schedule,
  linked = true,
  children,
}: {
  schedule: SchedulePresentation;
  linked?: boolean;
  children?: ReactNode;
}) {
  const [state, setState] = useState<ComparisonState>({ kind: "loading" });
  useEffect(() => {
    let alive = true;
    schedule.reportReady(false);
    void schedule.loadPublished().then(
      (data) => {
        if (!alive) return;
        schedule.reportReady(data.ready);
        setState({ kind: "ready", data });
      },
      () => {
        if (!alive) return;
        schedule.reportReady(false);
        setState({ kind: "error" });
      },
    );
    return () => {
      alive = false;
      schedule.reportReady(false);
    };
  }, [schedule]);
  return (
    <>
      <section className="submissionCardSection">
        <p className="panelSectionTitle detailEditSectionTitle">What changes</p>
        <div className="panelSurface detailCard scheduleReviewChanges">
          {state.kind === "loading" ? (
            "Loading published schedule…"
          ) : state.kind === "error" ? (
            "Changes unavailable until the published schedule loads."
          ) : (
            <Changes proposal={schedule.proposal} current={state.data.current} />
          )}
        </div>
      </section>
      <ProposalSections proposal={schedule.proposal} linked={linked} />
      {children}
      <details className="scheduleReviewComparison">
        <summary>Compare with current published schedule</summary>
        <div className="scheduleReviewComparisonBody">
          {state.kind === "loading" ? (
            "Loading current schedule…"
          ) : state.kind === "error" ? (
            "Could not load the current schedule. Refresh before approving."
          ) : state.data.current ? (
            <ProposalSections proposal={state.data.current} published />
          ) : (
            state.data.summary
          )}
        </div>
      </details>
      {state.kind === "ready" && !state.data.ready && schedule.pending && (
        <p className="scheduleReviewWarning">
          This proposal is stale. Reject it and request a new proposal based on the
          current schedule.
        </p>
      )}
    </>
  );
}
export interface ScheduleCardModel {
  kind: "schedule";
  id: string;
  name: string;
  meta: string;
  timestamp: string;
  submitter: string;
  status: string;
  statusVariant: string;
  review: boolean;
  pending: boolean;
  schedule: SchedulePresentation;
  submissionNotes?: string;
  reviewNotes?: string;
  mount: (host: HTMLElement) => void;
  decide: (decision: "approve" | "reject", note: string) => void;
}
function ScheduleNotes({
  title,
  note,
  expanded,
  reviewed = false,
}: {
  title: string;
  note?: string;
  expanded: boolean;
  reviewed?: boolean;
}) {
  if (!note) return null;
  const normalized = note.trim();
  if (reviewed)
    return (
      <section className="submissionCardSection">
        <details className="reviewNotesDisclosure panelSurface detailCard">
          <summary className="fieldRow">
            <span>{title}</span>
            <span className="reviewNotesChevron" aria-hidden="true">
              <AppIcon name="chevron-right" width={16} height={16} />
            </span>
          </summary>
          <div className="sectionContent reviewNotesBody">
            <p className="sectionContentText">{normalized}</p>
          </div>
        </details>
      </section>
    );
  if (title === "Submission notes" && normalized.length > 180) {
    const preview = normalized
      .slice(0, 140)
      .replace(/\s+\S*$/, "")
      .trimEnd();
    return (
      <section className="submissionCardSection">
        <details className="scheduleReviewNotes" open={expanded || undefined}>
          <summary>{title}</summary>
          <p className="scheduleReviewNotesPreview">{preview}…</p>
          <div className="panelSurface detailCard sectionContent">
            <p className="sectionContentText">{normalized}</p>
          </div>
        </details>
      </section>
    );
  }
  return (
    <section className="submissionCardSection">
      <p className="panelSectionTitle detailEditSectionTitle">{title}</p>
      <div className="panelSurface detailCard sectionContent">
        <p className="sectionContentText">{normalized}</p>
      </div>
    </section>
  );
}
export function ScheduleReviewCard({ card }: { card: ScheduleCardModel }) {
  const host = useRef<HTMLElement>(null),
    notes = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (host.current) card.mount(host.current);
  }, [card]);
  return (
    <section className="reviewCard submissionCard glassOutline scheduleReview" ref={host}>
      <div className="reviewCardHeader reviewCardHeader--queue submissionCardHeader">
        {card.review && card.pending && (
          <label className="reviewSelection">
            <input
              type="checkbox"
              aria-label={`Select ${card.name} schedule submission`}
            />
          </label>
        )}
        <div className="submissionCardIntro">
          <p className="reviewCardTitle">{card.name}</p>
          <p className="reviewCardMeta">{card.meta}</p>
        </div>
        <p className="reviewCardTimestamp">{card.timestamp}</p>
      </div>
      <ScheduleContent schedule={card.schedule} linked={card.review}>
        <ScheduleNotes
          title="Submission notes"
          note={card.submissionNotes}
          expanded={card.review && card.pending}
          reviewed={card.review && ["approved", "rejected"].includes(card.status)}
        />
        <ScheduleNotes
          title="Review notes"
          note={card.reviewNotes}
          expanded={false}
          reviewed={card.review && ["approved", "rejected"].includes(card.status)}
        />
      </ScheduleContent>
      {card.review && card.pending && (
        <div className="submissionCardComposer">
          <section className="panelSurface detailCard reviewComposerSurface">
            <textarea
              ref={notes}
              maxLength={2000}
              aria-label="Schedule review notes"
              placeholder="Add a note for the submitter (optional)"
            />
          </section>
        </div>
      )}
      <div className="submissionCardFooter submissionCardFooter--queue">
        <div className="submissionCardFooterGroup">
          <p className="submissionCardMetaNote">Submitted by {card.submitter}</p>
          <span className="badge badge--brand">Schedule</span>
        </div>
        {card.review && card.pending ? (
          <div className="reviewActionRow reviewActionRow--queue">
            <button
              type="button"
              className="reviewRejectBtn"
              onClick={() => card.decide("reject", notes.current?.value ?? "")}
            >
              Reject schedule
            </button>
            <button
              type="button"
              className="reviewApproveBtn"
              onClick={() => card.decide("approve", notes.current?.value ?? "")}
            >
              Approve schedule
            </button>
          </div>
        ) : (
          <span className={`badge ${card.statusVariant}`}>{card.status}</span>
        )}
      </div>
    </section>
  );
}
