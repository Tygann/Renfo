import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  CloseIcon,
  GlobeIcon,
  MailIcon,
  MoreHorizontalIcon,
  NavigationIcon,
  PhoneIcon,
} from "@/components/icons/AppIcons";
import { Button } from "@/components/ui/Button";
import { LinkRowList } from "@/components/surfaces/LinkRowList";
import { MetaGrid, type MetaGridItem } from "@/components/surfaces/MetaGrid";
import { SurfaceSection } from "@/components/surfaces/SurfaceSection";
import {
  buildFestivalDirectionsHref,
  formatFestivalAttendance,
  formatFestivalDateRange,
  formatFestivalLastUpdated,
  formatFestivalTimeRange,
  getFestivalContactLinks,
  getFestivalResourceLinks,
  getFestivalSocialLinks,
} from "@/features/festivals/lib/festivalFormatting";
import {
  buildFestivalRoutePath,
  getFestivalRouteKey,
} from "@/features/festivals/lib/festivalRouting";
import type { Festival } from "@/features/festivals/types/festival";
import styles from "@/features/detail/components/FestivalDetailContent.module.css";

interface FestivalDetailContentProps {
  festival: Festival;
  isOutsideFilters: boolean;
  onClose: () => void;
  onResetFilters: () => void;
}

interface DetailAction {
  href: string;
  icon: ReactNode;
  label: string;
}

function buildCallHref(phone: string) {
  const normalized = phone.trim();
  if (!normalized) return null;
  return normalized.startsWith("tel:") ? normalized : `tel:${normalized}`;
}

function buildEmailHref(email: string) {
  const normalized = email.trim();
  if (!normalized) return null;
  return normalized.startsWith("mailto:") ? normalized : `mailto:${normalized}`;
}

export function FestivalDetailContent({
  festival,
  isOutsideFilters,
  onClose,
  onResetFilters,
}: FestivalDetailContentProps) {
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const optionsRef = useRef<HTMLDivElement | null>(null);
  const directionsHref = buildFestivalDirectionsHref(festival);
  const resourceLinks = getFestivalResourceLinks(festival);
  const socialLinks = getFestivalSocialLinks(festival);
  const contactLinks = getFestivalContactLinks(festival);
  const attendance = formatFestivalAttendance(festival.attendance);
  const lastUpdated = formatFestivalLastUpdated(festival.modified);
  const locationLines = [
    festival.address,
    [festival.city, festival.stateCode, festival.zip].filter(Boolean).join(", "),
  ].filter(Boolean);
  const shareUrl = useMemo(() => {
    const pathname = buildFestivalRoutePath(getFestivalRouteKey(festival));

    if (typeof window === "undefined") {
      return pathname;
    }

    return new URL(pathname, window.location.origin).toString();
  }, [festival]);

  useEffect(() => {
    if (!isOptionsOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        optionsRef.current &&
        event.target instanceof Node &&
        !optionsRef.current.contains(event.target)
      ) {
        setIsOptionsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOptionsOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOptionsOpen]);

  const detailActions: DetailAction[] = [];

  if (directionsHref) {
    detailActions.push({
      href: directionsHref,
      icon: <NavigationIcon className={styles.detailActionSvg} />,
      label: "Directions",
    });
  }

  if (festival.phone) {
    const callHref = buildCallHref(festival.phone);
    if (callHref) {
      detailActions.push({
        href: callHref,
        icon: <PhoneIcon className={styles.detailActionSvg} />,
        label: "Call",
      });
    }
  }

  if (festival.email) {
    const emailHref = buildEmailHref(festival.email);
    if (emailHref) {
      detailActions.push({
        href: emailHref,
        icon: <MailIcon className={styles.detailActionSvg} />,
        label: "Email",
      });
    }
  }

  if (festival.website) {
    detailActions.push({
      href: festival.website,
      icon: <GlobeIcon className={styles.detailActionSvg} />,
      label: "Website",
    });
  }

  const metaItems = [
    {
      label: "Status",
      value: festival.statusLabel,
    },
    {
      label: "Attendance",
      value: attendance ?? "Not published",
    },
    ...(festival.established
      ? [
          {
            label: "Established",
            value: String(festival.established),
          },
        ]
      : []),
  ] satisfies MetaGridItem[];

  const scheduleItems = [
    {
      label: "Dates",
      value: formatFestivalDateRange(festival),
    },
    {
      label: "Hours",
      value: formatFestivalTimeRange(festival),
    },
  ];

  return (
    <div className={styles.stack}>
      <div className={styles.topRow}>
        <div className={styles.headerActions}>
          <button
            aria-expanded={isOptionsOpen}
            aria-haspopup="dialog"
            aria-label="Open festival actions"
            className={styles.toolbarButton}
            onClick={() => setIsOptionsOpen((open) => !open)}
            type="button"
          >
            <MoreHorizontalIcon className={styles.toolbarIcon} />
          </button>
          <button
            aria-label="Close festival details"
            className={styles.toolbarButton}
            onClick={onClose}
            type="button"
          >
            <CloseIcon className={styles.toolbarIcon} />
          </button>
        </div>

        {isOptionsOpen ? (
          <div className={styles.optionsMenu} ref={optionsRef}>
            <button
              className={styles.optionsRow}
              onClick={() => {
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(shareUrl);
                }
                setIsOptionsOpen(false);
              }}
              type="button"
            >
              Copy link
            </button>
            {festival.website ? (
              <a
                className={styles.optionsRow}
                href={festival.website}
                rel="noreferrer"
                target="_blank"
              >
                Official site
              </a>
            ) : null}
            {isOutsideFilters ? (
              <button
                className={styles.optionsRow}
                onClick={() => {
                  onResetFilters();
                  setIsOptionsOpen(false);
                }}
                type="button"
              >
                Reset filters
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={styles.hero}>
        {festival.logoUrl ? (
          <div className={styles.logoWrap}>
            <img
              alt={`${festival.name} logo`}
              className={styles.logo}
              src={festival.logoUrl}
            />
          </div>
        ) : null}
        <div className={styles.heroCopy}>
          <h2 className={styles.title}>{festival.name}</h2>
          {locationLines.map((line) => (
            <p className={styles.locationLine} key={line}>
              {line}
            </p>
          ))}
        </div>
      </div>

      {detailActions.length > 0 ? (
        <div className={styles.detailActions}>
          {detailActions.map((action) => (
            <a
              className={styles.detailAction}
              href={action.href}
              key={`${action.label}-${action.href}`}
              rel={action.href.startsWith("http") ? "noreferrer" : undefined}
              target={action.href.startsWith("http") ? "_blank" : undefined}
            >
              <span className={styles.detailActionIcon}>{action.icon}</span>
              <span className={styles.detailActionLabel}>{action.label}</span>
            </a>
          ))}
        </div>
      ) : null}

      <MetaGrid className={styles.metaStrip} items={metaItems} />

      {isOutsideFilters ? (
        <div className={styles.notice}>
          <p>
            This festival is selected by route, but it falls outside the active filters.
          </p>
          <Button onClick={onResetFilters} variant="secondary">
            Reset filters
          </Button>
        </div>
      ) : null}

      <SurfaceSection separated title="Schedule">
        <div className={styles.infoList}>
          {scheduleItems.map((item) => (
            <div className={styles.infoRow} key={item.label}>
              <span className={styles.infoLabel}>{item.label}</span>
              <strong className={styles.infoValue}>{item.value}</strong>
            </div>
          ))}
        </div>
      </SurfaceSection>

      {resourceLinks.length > 0 ? (
        <SurfaceSection separated title="Resources">
          <LinkRowList items={resourceLinks} />
        </SurfaceSection>
      ) : null}

      {socialLinks.length > 0 ? (
        <SurfaceSection separated title="Social">
          <LinkRowList items={socialLinks} />
        </SurfaceSection>
      ) : null}

      {contactLinks.length > 0 ? (
        <SurfaceSection separated title="Contact">
          <LinkRowList items={contactLinks} />
        </SurfaceSection>
      ) : null}

      <SurfaceSection separated title="About">
        <div className={styles.copyCard}>
          <p className={styles.aboutText}>
            {festival.description ||
              "This festival is in the public feed, but it has not published a longer description yet."}
          </p>
        </div>
      </SurfaceSection>

      {lastUpdated ? (
        <p className={styles.footerMeta}>Last updated: {lastUpdated}</p>
      ) : null}
    </div>
  );
}
