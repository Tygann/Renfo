import { useToolbarGlyphSize } from "./ControlDensity";
import { glassControlGlyphSizes } from "@tygann/glasskit/theme";
import { useLayoutEffect, useRef } from "react";

// App-owned icon content uses GlassKit's shared public glyph hint. Stock
// buttons and toolbar items still own all of their material and hit geometry.
function StockGlyph({
  name,
  glyphSize,
  role,
}: {
  name: string;
  glyphSize: number;
  role: "toolbar" | "menu" | "menuTrigger";
}) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const icon = document.createElement("i");
    icon.dataset.lucide = name;
    icon.setAttribute("aria-hidden", "true");
    icon.style.width = `${glyphSize}px`;
    icon.style.height = `${glyphSize}px`;
    host.current?.replaceChildren(icon);
    const sdk = (
      window as Window & {
        lucide?: { createIcons: (options: { attrs: Record<string, string> }) => void };
      }
    ).lucide;
    sdk?.createIcons({ attrs: { "stroke-width": "2.1" } });
  }, [name, glyphSize]);
  return (
    <span
      ref={host}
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
    />
  );
}

export function StockToolbarGlyph({ name }: { name: string }) {
  return <StockGlyph name={name} role="toolbar" glyphSize={useToolbarGlyphSize()} />;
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
