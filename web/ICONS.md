# Renfo Web icons

App-owned interface icons use the official self-hosted [Phosphor Core](https://github.com/phosphor-icons/core) package, pinned to **2.1.1** with integrity in the root lockfile. Only literal catalog imports in `src/features/app-icons.ts` enter the application; no icon CDN, runtime font, global SDK, or dynamic asset imports are required. The MIT notice is distributed at `assets/licenses/phosphor-MIT.txt`.

- Shared GlassKit renderer and built-in glyphs remain untouched. Existing toolbar, menu, Settings and hit-target dimensions are unchanged, with official bold strokes for compact 18px toolbar content and regular for the larger toolbar/menu contexts. Selected/fill roles and native-style Settings artwork use supported filled vectors.
- Native SF Symbols remain native. Web map check-in uses Phosphor SealCheck matching the iOS checkmark.seal semantic; map style switches map/globe, and tracking uses the same NavigationArrow outline/filled pair. The sidebar indicator uses filled SidebarSimple while the pane is visible and outline while hidden. Share uses Export and editing uses NotePencil, matching native visual intent.
- Weather uses official duotone symbols with accessible theme tokens; social platform brand artwork and Renfo's own imagery remain independent brand art. Guild badge shape backgrounds are geometric identity art, not competing UI glyphs.
- Existing persisted crest IDs and palette/shape values are unchanged. For this **dev review**, the closest available official Phosphor fill representations are oak → Tree, crown → Crown, stag → Horse (heraldic animal substitute; not a deer), rose → Flower (generic blossom; not a literal rose), moon → Moon, sun → Sun. Stag/Rose labels and API IDs remain unchanged; this is a visual-only preview, not an automatic renaming or migration. A later shared catalog change needs deliberate cross-platform review.

No custom Phosphor paths, per-button renderer changes, or external icon requests are used.
