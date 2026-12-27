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
      {links.map((link) => (
        <a
          key={link.label}
          className={
            variant === "social"
              ? "detailSocialBtn"
              : "detailResourceBtn panelRow panelRow--interactive sectionRow"
          }
          href={link.href}
          target={link.external ? "_blank" : undefined}
          rel={link.external ? "noopener noreferrer" : undefined}
          aria-label={link.label}
          title={variant === "social" ? link.label : undefined}
        >
          <LinkIcon
            className={
              variant === "social"
                ? "detailSocialIcon"
                : "detailResourceIcon panelRowIcon sectionRowIcon"
            }
            markup={link.iconMarkup}
            refresh={refresh}
          />
          {variant === "resource" && (
            <>
              <span className="detailResourceLabel sectionRowTitle">{link.label}</span>
              <LinkIcon
                className="detailResourceChevron panelRowTrailing sectionRowTrailing"
                markup='<i data-lucide="chevron-right" aria-hidden="true"></i>'
                refresh={refresh}
              />
            </>
          )}
        </a>
      ))}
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
