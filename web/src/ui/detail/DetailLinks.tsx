import { AppIcon } from "../shared/AppIcon";
import { GlassSurface } from "@tygann/glasskit/react";
import { useLayoutEffect, useRef } from "react";
import { publishSurface } from "../SurfaceRegistry";

export interface DetailLink {
  label: string;
  href: string;
  iconMarkup: string;
  external: boolean;
}
function LinkIcon({
  className,
  markup,
  refresh,
}: {
  className: string;
  markup: string;
  refresh: () => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.innerHTML = markup;
    refresh();
  }, [markup, refresh]);
  return <span className={className} aria-hidden="true" ref={ref} />;
}
export function DetailLinks({
  links,
  variant,
  refresh,
}: {
  links: DetailLink[];
  variant: "social" | "resource";
  refresh: () => void;
}) {
  return (
    <>
      {links.map((link) =>
        variant === "social" ? (
          <GlassSurface
            data-renfo-live-native-face=""
            as="a"
            radius="capsule"
            key={link.label}
            className="detailSocialBtn"
            href={link.href}
            target={link.external ? "_blank" : undefined}
            rel={link.external ? "noopener noreferrer" : undefined}
            aria-label={link.label}
            title={link.label}
          >
            <LinkIcon
              className="detailSocialIcon"
              markup={link.iconMarkup}
              refresh={refresh}
            />
          </GlassSurface>
        ) : (
          <a
            key={link.label}
            className="detailResourceBtn panelRow panelRow--interactive sectionRow"
            href={link.href}
            target={link.external ? "_blank" : undefined}
            rel={link.external ? "noopener noreferrer" : undefined}
            aria-label={link.label}
          >
            <LinkIcon
              className="detailResourceIcon panelRowIcon sectionRowIcon"
              markup={link.iconMarkup}
              refresh={refresh}
            />
            <>
              <span className="detailResourceLabel sectionRowTitle">{link.label}</span>
              <span
                className="detailResourceChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <AppIcon name="chevron-right" />
              </span>
            </>
          </a>
        ),
      )}
    </>
  );
}
export function renderDetailLinks(
  host: HTMLElement,
  links: DetailLink[],
  variant: "social" | "resource",
  refresh: () => void,
) {
  publishSurface(host, <DetailLinks links={links} variant={variant} refresh={refresh} />);
}
