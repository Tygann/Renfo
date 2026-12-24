# Stationary optical materials

Shared with Screenshot Studio: schemaVersion 1, upstream MIT Liquid Glass UI
commit `38ed8b9b2792e80cc6878230f395318a9c1d4d61`, exact frosted face and
shader hashes in `../../assets/materials/manifest.json`, DPR 2, 27px top/right/left
and 34px bottom padded render, cropped at the native control boundary. License
and upstream frosted notices are in `../../assets/licenses/`.

These WebP files are lossless actual shader outputs, not CSS gradients. They
contain only flat neutral colors and no text, account content, maps, or
screenshots. There is no runtime WebGL or DOM sampling. Static outputs do not
refract moving content. Native CSS backdrop blur continues for live map and panel
surfaces; the page's own theme, sizing, interaction and accessibility govern
the controls.

To regenerate in an isolated scratch directory, copy this directory's
`generate.ts` and `generate.html`, check out the public upstream at that exact
commit, then copy its `src/components/liquid-glass/{engine.ts,glass-surface.tsx,glass-layer.tsx,glass-adapt.ts,dom-snapshot.ts}`
into your scratch directory's `original/`. Verify engine and glass-surface
SHA256 against the manifest. Serve scratch with Vite (React and React DOM
installed), open `generate.html` in WebKit at device scale factor 2, then call
`window.generate()` to receive the padded PNG data and geometry. Crop by 54
physical pixels from the top and left to exactly two times host width/height,
encode lossless WebP preserving RGBA, and verify decoded-pixel hashes against
the manifest. The initial generation used Playwright 1.58.2, WebKit WPE 26.0.
Two independent runs produced identical PNG and manifest bytes.
