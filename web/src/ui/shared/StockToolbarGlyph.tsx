import { useToolbarGlyphSize } from "./ControlDensity";
import { glassControlGlyphSizes } from "@tygann/glasskit/theme";
import { AppIcon } from "./AppIcon";
import type { IconWeight } from "../../features/app-icons";

// Renfo artwork roles are independent of the glass face/hit geometry. The
// standard Renfo glass faces are 42–44px even when their desktop item is 36px.
// Preserve raw Phosphor viewBoxes and normalize perceived artwork, not faces.
// A 28px bold dots-three spans 18.375px of ink, matching the former Lucide
// 24px detail reference (18.1px). Ordinary glyphs use the existing 23px role.
const glyphSizes = Object.freeze({
  toolbar: glassControlGlyphSizes.touchToolbar,
  menu: glassControlGlyphSizes.menu,
  menuTrigger: glassControlGlyphSizes.menuTrigger,
  ellipsisTrigger: 28,
  rowDisclosure: 18,
});
const toolbarBold = new Set(["x", "chevron-left", "check"]);

// Stock controls and toolbar items still own material and hit geometry.
function StockGlyph({
  name,
  glyphSize,
  role,
  weight,
  rotation,
}: {
  name: string;
  glyphSize: number;
  role: keyof typeof glyphSizes | "compactStatus";
  weight?: IconWeight;
  rotation?: 90;
}) {
  return (
    <span
      data-renfo-glyph={role}
      aria-hidden="true"
      style={{
        display: "inline-flex",
        width: glyphSize,
        height: glyphSize,
        flex: "0 0 auto",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <AppIcon
        name={name}
        rotation={rotation}
        weight={
          weight ??
          (role === "menuTrigger" ||
          (role === "toolbar" && toolbarBold.has(name)) ||
          (role === "compactStatus" && glyphSize <= 18)
            ? "bold"
            : "regular")
        }
        width={glyphSize}
        height={glyphSize}
      />
    </span>
  );
}
export function StockToolbarGlyph({
  name,
  weight,
}: {
  name: string;
  weight?: IconWeight;
}) {
  return (
    <StockGlyph
      name={name}
      weight={weight}
      role="toolbar"
      glyphSize={glyphSizes.toolbar}
    />
  );
}
// The map's location affordance points northeast like native Maps. Other
// navigation artwork, such as Directions, retains the original orientation.
export function StockMapLocationGlyph({ tracking }: { tracking: boolean }) {
  return (
    <StockGlyph
      name="navigation"
      role="toolbar"
      weight={tracking ? "fill" : "regular"}
      glyphSize={glyphSizes.toolbar}
      rotation={90}
    />
  );
}
export function StockMenuGlyph({ name, weight }: { name: string; weight?: IconWeight }) {
  return (
    <StockGlyph name={name} weight={weight} role="menu" glyphSize={glyphSizes.menu} />
  );
}
export function StockMenuTriggerGlyph({ name }: { name: string }) {
  return (
    <StockGlyph
      name={name}
      role="menuTrigger"
      glyphSize={
        name === "ellipsis" ? glyphSizes.ellipsisTrigger : glyphSizes.menuTrigger
      }
    />
  );
}

// A trailing disclosure is not a toolbar/navigation-back affordance.
export function StockRowDisclosureGlyph() {
  return (
    <StockGlyph
      name="chevron-right"
      role="rowDisclosure"
      glyphSize={glyphSizes.rowDisclosure}
    />
  );
}

// Preserve the existing compact non-interactive unavailable-state artwork.
// This is intentionally not resized with the interactive toolbar roles.
export function StockCompactStatusGlyph({ name }: { name: string }) {
  return (
    <StockGlyph name={name} role="compactStatus" glyphSize={useToolbarGlyphSize()} />
  );
}
