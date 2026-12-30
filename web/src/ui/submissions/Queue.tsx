import { AppIcon } from "../shared/AppIcon";
import {
  ScheduleContent,
  ScheduleReviewCard,
  type SchedulePresentation,
  type ScheduleCardModel,
} from "./ScheduleReview";
import { useLayoutEffect, useRef } from "react";
import { publishSurface } from "../SurfaceRegistry";

export interface Field {
  label: string;
  value: string;
}
export type Section =
  | { kind: "fields"; title: string; fields: Field[] }
  | {
      kind: "content";
      title: string;
      text: string;
      extraClass?: string;
      disclosure?: boolean;
    };
export interface Asset {
  label: string;
  meta: string;
  open: (event: React.MouseEvent) => void;
}
export interface StandardCard {
  kind: "standard";
  id: string;
  type: string;
  typeLabel: string;
  name: string;
  timestamp: string;
  submitter?: string;
  reviewedAt?: string;
  statusLabel: string;
  statusVariant: string;
  sections: Section[];
  assets: Asset[];
  schedule?: SchedulePresentation;
  notes: Section[];
  review: boolean;
  pending: boolean;
  mount: (host: HTMLElement) => void;
  decide?: (decision: "approve" | "reject", notes: string) => void;
}
type Card = StandardCard | ScheduleCardModel;

function FieldValue({ field }: { field: Field }) {
  let href: URL | undefined;
  if (["Website", "Tickets", "Lost & Found"].includes(field.label))
    try {
      const url = new URL(field.value);
      if (["https:", "http:"].includes(url.protocol)) href = url;
    } catch {
      /* plain value */
    }
  return (
    <p className="reviewFieldValue fieldRowValue">
      {href ? (
        <a
          className="reviewResourceLink"
          href={href.href}
          target="_blank"
          rel="noopener noreferrer"
          title={field.value}
          aria-label={`${field.label}: ${field.value} (opens in a new tab)`}
        >
          {href.hostname.replace(/^www\./, "")}
        </a>
      ) : (
        field.value
      )}
    </p>
  );
}
function CardSection({ section }: { section: Section }) {
  if (section.kind === "fields") {
    if (!section.fields.length) return null;
    return (
      <section className="detailEditSection submissionCardSection">
        <p className="panelSectionTitle detailEditSectionTitle">{section.title}</p>
        <section className="panelSurface detailCard detailEditSectionCard sectionList">
          {section.fields.map((field, index) => (
            <div key={index} className="reviewField fieldRow fieldRow--static">
              <span className="reviewFieldLabel fieldRowLabel">{field.label}</span>
              <FieldValue field={field} />
            </div>
          ))}
        </section>
      </section>
    );
  }
  const text = section.text.trim();
  if (!text) return null;
  return (
    <section
      className={["detailEditSection", "submissionCardSection", section.extraClass]
        .filter(Boolean)
        .join(" ")}
    >
      {section.disclosure ? (
        <details className="reviewNotesDisclosure panelSurface detailCard">
          <summary className="fieldRow">
            <span>{section.title}</span>
            <span className="reviewNotesChevron" aria-hidden="true">
              <AppIcon name="chevron-right" width={16} height={16} />
            </span>
          </summary>
          <section className="sectionContent reviewNotesBody">
            <p className="sectionContentText submissionCardTextBody">{text}</p>
          </section>
        </details>
      ) : (
        <>
          <p className="panelSectionTitle detailEditSectionTitle">{section.title}</p>
          <section className="panelSurface detailCard sectionContent">
            <p className="sectionContentText submissionCardTextBody">{text}</p>
          </section>
        </>
      )}
    </section>
  );
}
function Assets({ assets }: { assets: Asset[] }) {
  if (!assets.length) return null;
  return (
    <section className="detailEditSection submissionCardSection">
      <p className="panelSectionTitle detailEditSectionTitle">Assets</p>
      <section className="panelSurface detailCard detailEditSectionCard sectionList">
        {assets.map((asset, index) => (
          <button
            key={index}
            type="button"
            className="submissionAssetRow fieldRow fieldRow--static fieldRowButton"
            data-asset-index={index}
            aria-label={`Open ${asset.label}`}
            onClick={asset.open}
          >
            <span className="fieldRowLabel">{asset.label}</span>
            <span className="submissionAssetRowMeta fieldRowValue">{asset.meta}</span>
          </button>
        ))}
      </section>
    </section>
  );
}
export function SubmissionCard({ card }: { card: StandardCard }) {
  const host = useRef<HTMLElement>(null),
    notes = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (host.current) card.mount(host.current);
  }, [card]);
  const status = (
    <span className={`badge ${card.statusVariant}`}>{card.statusLabel}</span>
  );
  return (
    <section
      ref={host}
      className={
        "reviewCard " +
        (card.review ? "reviewCard--queue " : "") +
        "submissionCard glassOutline"
      }
      data-submission-id={card.id}
      data-submission-type={card.review ? card.type : undefined}
    >
      <div className="reviewCardHeader reviewCardHeader--queue submissionCardHeader">
        {card.review && card.pending && (
          <label className="reviewSelection">
            <input
              type="checkbox"
              aria-label={`Select ${card.name} ${card.type} submission`}
            />
          </label>
        )}
        <div className="submissionCardIntro">
          <p className="reviewCardTitle">{card.name}</p>
        </div>
        <div className="submissionCardHeaderMeta">
          <p className={card.review ? "reviewCardTimestamp" : "submissionCardMetaNote"}>
            {card.timestamp}
          </p>
        </div>
      </div>
      {card.sections.map((section, index) => (
        <CardSection key={index} section={section} />
      ))}
      {card.schedule && <ScheduleContent schedule={card.schedule} />}
      <Assets assets={card.assets} />
      {card.notes.map((section, index) => (
        <CardSection key={index} section={section} />
      ))}
      {card.review && card.pending && (
        <div className="submissionCardComposer">
          <section className="panelSurface detailCard reviewComposerSurface">
            <textarea
              ref={notes}
              aria-label={`Note to submitter for ${card.name}`}
              maxLength={2000}
              placeholder="Add a note for the submitter (optional)"
            />
          </section>
        </div>
      )}
      {card.review ? (
        <div
          className={
            "submissionCardFooter" + (card.pending ? " submissionCardFooter--queue" : "")
          }
        >
          <div className="submissionCardFooterGroup">
            <p className="submissionCardMetaNote">Submitted by {card.submitter}</p>
            <span className="badge badge--brand">{card.typeLabel}</span>
          </div>
          <div
            className={
              "submissionCardFooterGroup submissionCardFooterGroup--end" +
              (card.pending ? " submissionCardFooterGroup--actions" : "")
            }
          >
            {card.pending ? (
              <div className="reviewActionRow reviewActionRow--queue">
                <button
                  type="button"
                  className="reviewRejectBtn"
                  onClick={() => card.decide?.("reject", notes.current?.value ?? "")}
                >
                  Reject
                </button>
                <button
                  type="button"
                  className="reviewApproveBtn"
                  onClick={() => card.decide?.("approve", notes.current?.value ?? "")}
                >
                  Approve
                </button>
              </div>
            ) : (
              <>
                {card.reviewedAt && (
                  <p className="submissionCardMetaNote">Reviewed {card.reviewedAt}</p>
                )}
                {status}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="submissionCardFooter">
          <span className="badge badge--brand">{card.typeLabel}</span>
          {status}
        </div>
      )}
    </section>
  );
}
let revision = 0;
export function renderQueue(host: HTMLElement, cards: Card[]) {
  delete host.dataset.loadingState;
  const key = ++revision;
  publishSurface(
    host,
    <>
      {cards.map((card, index) =>
        card.kind === "standard" ? (
          <SubmissionCard key={`${key}-${index}`} card={card} />
        ) : (
          <ScheduleReviewCard key={`${key}-${index}`} card={card} />
        ),
      )}
    </>,
  );
}
export function QueueSkeleton({ includeActions }: { includeActions: boolean }) {
  return (
    <>
      {["56%", "64%", "48%"].map((width) => (
        <section
          key={width}
          className="reviewCard submissionCard glassOutline loadingSkeletonCard"
          aria-hidden="true"
        >
          <div className="reviewCardHeader reviewCardHeader--queue submissionCardHeader">
            <div className="submissionCardIntro loadingSkeletonCardIntro">
              <span
                className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--cardTitle"
                style={{ width }}
              />
              <span
                className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--meta"
                style={{ width: "34%" }}
              />
            </div>
            <div className="submissionCardHeaderMeta loadingSkeletonCardMeta">
              <span
                className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--meta"
                style={{ width: "88px" }}
              />
            </div>
          </div>
          <section className="detailEditSection submissionCardSection">
            <p className="panelSectionTitle detailEditSectionTitle loadingSkeletonInlineHeader">
              <span
                className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--header"
                style={{ width: "92px" }}
              />
            </p>
            <section className="panelSurface detailCard detailEditSectionCard sectionList loadingSkeletonSurface">
              {[
                [86, "58%"],
                [74, "44%"],
                [62, "63%"],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="reviewField fieldRow fieldRow--static loadingSkeletonFieldRow"
                >
                  <span
                    className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--fieldLabel"
                    style={{ width: label }}
                  />
                  <span
                    className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--fieldValue"
                    style={{ width: value }}
                  />
                </div>
              ))}
            </section>
          </section>
          <div className="submissionCardFooter loadingSkeletonCardFooter">
            <span
              className="loadingSkeletonBlock loadingSkeletonPill"
              style={{ width: "92px" }}
            />
            {includeActions ? (
              <div className="reviewActionRow reviewActionRow--queue loadingSkeletonActionRow">
                <span
                  className="loadingSkeletonBlock loadingSkeletonButton"
                  style={{ width: "84px" }}
                />
                <span
                  className="loadingSkeletonBlock loadingSkeletonButton"
                  style={{ width: "92px" }}
                />
              </div>
            ) : (
              <span
                className="loadingSkeletonBlock loadingSkeletonPill"
                style={{ width: "78px" }}
              />
            )}
          </div>
        </section>
      ))}
    </>
  );
}
export function renderQueueLoading(host: HTMLElement, includeActions: boolean) {
  host.dataset.loadingState = "skeleton";
  publishSurface(host, <QueueSkeleton includeActions={includeActions} />);
}
