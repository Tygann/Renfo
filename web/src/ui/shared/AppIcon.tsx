import type { SVGProps } from "react";
import { getIconDefinition, type IconWeight } from "../../features/app-icons";

export function AppIcon({
  name,
  weight = "regular",
  ...props
}: Omit<SVGProps<SVGSVGElement>, "name" | "ref" | "children"> & {
  name: string;
  weight?: IconWeight;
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
      dangerouslySetInnerHTML={{ __html: icon.markup }}
    />
  );
}
