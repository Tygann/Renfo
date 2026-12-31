import type { SVGProps } from "react";
import { getIconDefinition, type IconWeight } from "../../features/app-icons";

export function AppIcon({
  name,
  weight = "regular",
  rotation,
  ...props
}: Omit<SVGProps<SVGSVGElement>, "name" | "ref" | "children"> & {
  name: string;
  weight?: IconWeight;
  rotation?: 90;
}) {
  const icon = getIconDefinition(name, weight);
  return (
    <svg
      width={24}
      height={24}
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      data-renfo-icon={icon.key}
      data-phosphor-icon={icon.provider}
      data-phosphor-weight={icon.weight}
      dangerouslySetInnerHTML={{
        // Rotate the official vector as a whole, never alter its path data.
        __html:
          rotation === 90
            ? `<g transform="rotate(90 128 128)">${icon.markup}</g>`
            : icon.markup,
      }}
    />
  );
}
