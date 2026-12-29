import { glassToolbarGlyphSize } from "@tygann/glasskit/theme";
import { useLayoutEffect, useRef } from "react";

// App-owned icon content uses GlassKit's shared public glyph hint. Stock
// buttons and toolbar items still own all of their material and hit geometry.
export function StockToolbarGlyph({ name }: { name: string }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const icon = document.createElement("i");
    icon.dataset.lucide = name;
    icon.setAttribute("aria-hidden", "true");
    icon.style.width = `${glassToolbarGlyphSize}px`;
    icon.style.height = `${glassToolbarGlyphSize}px`;
    host.current?.replaceChildren(icon);
    const sdk = (
      window as Window & {
        lucide?: { createIcons: (options: { attrs: Record<string, string> }) => void };
      }
    ).lucide;
    sdk?.createIcons({ attrs: { "stroke-width": "2.1" } });
  }, [name]);
  return (
    <span
      ref={host}
      aria-hidden="true"
      style={{
        display: "inline-flex",
        width: glassToolbarGlyphSize,
        height: glassToolbarGlyphSize,
        flex: "0 0 auto",
        alignItems: "center",
        justifyContent: "center",
      }}
    />
  );
}
