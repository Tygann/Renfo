import { useToolbarGlyphSize } from "./ControlDensity";
import { glassControlGlyphSizes } from "@tygann/glasskit/theme";
import { AppIcon } from "./AppIcon";
import type { IconWeight } from "../../features/app-icons";

// App-owned icon content uses GlassKit's shared public glyph hint. Stock
// buttons and toolbar items still own all of their material and hit geometry.
function StockGlyph({
  name,
  glyphSize,
  role,
  weight,
}: {
  name: string;
  glyphSize: number;
  role: "toolbar" | "menu" | "menuTrigger";
  weight?: IconWeight;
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
        weight={
          weight ??
          (role === "menuTrigger" || (role === "toolbar" && glyphSize <= 18)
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
      glyphSize={useToolbarGlyphSize()}
    />
  );
}
export function StockMenuGlyph({ name }: { name: string }) {
  return <StockGlyph name={name} role="menu" glyphSize={glassControlGlyphSizes.menu} />;
}
export function StockMenuTriggerGlyph({ name }: { name: string }) {
  return (
    <StockGlyph
      name={name}
      role="menuTrigger"
      glyphSize={glassControlGlyphSizes.menuTrigger}
    />
  );
}
