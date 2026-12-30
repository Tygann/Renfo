import type { ReactNode } from "react";

import { GlassInlineSettingsPicker } from "@tygann/glasskit/settings";
import { useRef, useState } from "react";
import type { TagAvailability } from "./GuildTagAvailability";

// Symbol, color and shape are independent server-controlled identifiers.
export const crestPresets = {
  oak: { name: "Oak", color: "forest" },
  crown: { name: "Crown", color: "gold" },
  stag: { name: "Stag", color: "russet" },
  rose: { name: "Rose", color: "crimson" },
  moon: { name: "Moon", color: "indigo" },
  sun: { name: "Sun", color: "amber" },
} as const;
export const emblemColors = {
  forest: { label: "Forest", hex: "#255B39" },
  gold: { label: "Gold", hex: "#75520B" },
  russet: { label: "Russet", hex: "#754530" },
  crimson: { label: "Crimson", hex: "#8C2F46" },
  indigo: { label: "Indigo", hex: "#3C427D" },
  amber: { label: "Amber", hex: "#805116" },
  ocean: { label: "Ocean", hex: "#155B70" },
  slate: { label: "Slate", hex: "#4B5563" },
} as const;
export const emblemShapes = {
  shield: { label: "Shield", path: "M2 2h20v12c0 6-5 10-10 12C7 24 2 20 2 14Z" },
  circle: { label: "Circle", path: "M12 2a12 12 0 0 1 0 24 12 12 0 0 1 0-24Z" },
  hexagon: { label: "Hexagon", path: "M12 1 23 7.5v13L12 27 1 20.5v-13Z" },
} as const;
export type GuildCrest = keyof typeof crestPresets;
export type EmblemColor = keyof typeof emblemColors;
export type EmblemShape = keyof typeof emblemShapes;
export type GuildEmblemValue = {
  crest: GuildCrest;
  emblemColor?: EmblemColor;
  emblemShape?: EmblemShape;
};
export type GuildBadgeValue = GuildEmblemValue & { tag: string };
export function effectiveEmblem(value: Partial<GuildEmblemValue>) {
  const crest =
    value.crest && Object.hasOwn(crestPresets, value.crest) ? value.crest : "oak";
  // Older responses omit both values. Treat a malformed/partial response as legacy too.
  const pair =
    value.emblemColor &&
    Object.hasOwn(emblemColors, value.emblemColor) &&
    value.emblemShape &&
    Object.hasOwn(emblemShapes, value.emblemShape);
  return {
    crest,
    emblemColor: pair ? value.emblemColor! : crestPresets[crest].color,
    emblemShape: pair ? value.emblemShape! : ("shield" as EmblemShape),
  };
}
export const validGuildTag = (value: string) =>
  /^[A-Za-z][A-Za-z0-9]{2,5}$/.test(value) && !/[^A-Za-z0-9]/.test(value);
const crestGlyphs: Record<GuildCrest, ReactNode> = {
  oak: (
    <>
      <path d="M12 18V7M12 13l-4-4M12 15l4-5" />
      <path d="M12 4C8 3 5 6 6 10c-2 4 2 7 6 5 4 2 8-1 6-5 1-4-2-7-6-6Z" />
    </>
  ),
  crown: <path d="m5 8 4 4 3-6 3 6 4-4-2 9H7Z" />,
  stag: (
    <>
      <path d="M12 18V9M12 10 7 7V4M7 7 4 6M12 10l5-3V4m0 3 3-1" />
      <path d="M9 13l3 3 3-3" />
    </>
  ),
  rose: (
    <>
      <circle cx="12" cy="11" r="2" />
      <path d="M12 9c-6-8-11 2-4 3-5 7 5 9 5 3 7 4 10-5 4-5 1-7-7-8-5-1Z" />
    </>
  ),
  moon: <path d="M16 5a7 7 0 1 0 3 11A8 8 0 0 1 16 5Z" />,
  sun: (
    <>
      <circle cx="12" cy="11" r="4" />
      <path d="M12 4V2M12 20v-2M5 11H3m18 0h-2M7 6 5 4m12 2 2-2M7 16l-2 2m12-2 2 2" />
    </>
  ),
};
export function GuildEmblem({
  emblem,
  generic = false,
}: {
  emblem: Partial<GuildEmblemValue>;
  generic?: boolean;
}) {
  const { crest, emblemColor, emblemShape } = effectiveEmblem(emblem);
  return (
    <svg
      className="guildEmblem"
      aria-hidden="true"
      width="24"
      height="28"
      viewBox="0 0 24 28"
      data-emblem-symbol={generic ? "generic" : crest}
      data-emblem-color={generic ? "slate" : emblemColor}
      data-emblem-shape={generic ? "shield" : emblemShape}
    >
      <path
        fill={emblemColors[generic ? "slate" : emblemColor].hex}
        d={emblemShapes[generic ? "shield" : emblemShape].path}
      />
      {!generic && (
        <g
          transform="translate(3.6 4.5) scale(.7)"
          stroke="#fff"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        >
          {crestGlyphs[crest]}
        </g>
      )}
    </svg>
  );
}
export function GuildBadge({
  badge,
  compact = false,
}: {
  badge: GuildBadgeValue;
  compact?: boolean;
}) {
  if (
    !badge.crest ||
    !Object.hasOwn(crestPresets, badge.crest) ||
    !validGuildTag(badge.tag)
  )
    return null;
  const { crest, emblemColor, emblemShape } = effectiveEmblem(badge);
  return (
    <span
      className={compact ? "guildBadge guildBadge--compact" : "guildBadge"}
      role="img"
      aria-label={`Guild tag ${badge.tag}, ${crestPresets[crest].name} symbol, ${emblemColors[emblemColor].label} color, ${emblemShapes[emblemShape].label} shape`}
    >
      <GuildEmblem emblem={badge} />
      {!compact && <span>{badge.tag}</span>}
    </span>
  );
}
export function GuildTagField({
  tag,
  setTag,
  busy,
  availability,
}: {
  tag: string;
  setTag: (value: string) => void;
  busy: boolean;
  availability: TagAvailability;
}) {
  const invalid = availability.kind === "invalid" || availability.kind === "unavailable";
  return (
    <label className="detailEditRow guildTagRow">
      <span className="detailEditRowLabel">Tag</span>
      <input
        aria-label="Guild tag"
        value={tag}
        maxLength={6}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        required
        aria-invalid={invalid || undefined}
        aria-describedby="guild-tag-help guild-tag-status"
        onChange={(e) =>
          setTag(e.target.value.replace(/[a-z]/g, (letter) => letter.toUpperCase()))
        }
        disabled={busy}
        placeholder="Required"
      />
      {availability.kind === "checking" ? (
        <span className="guildTagSpinner" aria-hidden="true" />
      ) : availability.kind === "available" ? (
        <svg
          className="guildTagIndicator"
          data-state="available"
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m5 12 4 4L19 6" />
        </svg>
      ) : invalid ? (
        <svg
          className="guildTagIndicator"
          data-state="invalid"
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        >
          <path d="M12 6v7m0 4h.01" />
        </svg>
      ) : null}
    </label>
  );
}
export function GuildTagStatus({
  availability,
  onRetry,
}: {
  availability: TagAvailability;
  onRetry: () => void;
}) {
  return (
    <div className="guildTagFeedback">
      <p id="guild-tag-help" className="detailEditHelpText">
        3–6 letters or digits, starting with a letter. Not an invitation code.
      </p>
      <div className="guildTagStatusLine">
        <p id="guild-tag-status" role="status" data-state={availability.kind}>
          {availability.message}
        </p>
        {availability.retryable && (
          <button type="button" className="socialTextButton" onClick={onRetry}>
            Retry availability
          </button>
        )}
      </div>
    </div>
  );
}
function EmblemPicker<T extends string>({
  label,
  value,
  options,
  onValueChange,
  disabled,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onValueChange: (value: T) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div
      className="guildEmblemPicker settingsRow panelRow panelRow--interactive sectionRow"
      onClick={(event) => {
        if (!disabled && !trigger.current?.contains(event.target as Node))
          trigger.current?.click();
      }}
    >
      <span className="settingsRowLabel panelRowLabel sectionRowTitle">{label}</span>
      <GlassInlineSettingsPicker
        label={label}
        ref={trigger}
        open={open}
        onOpenChange={setOpen}
        value={value}
        options={options}
        onValueChange={onValueChange}
        disabled={disabled}
        container={document.getElementById("authDialog")}
        triggerProps={{
          // Editable values remain primary foreground on the translucent Settings shell.
          style: { color: "var(--text)" },
          onKeyDown: (event) => {
            if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              trigger.current?.focus({ preventScroll: true });
            }
          },
        }}
        popupProps={{ width: 184, onClick: (event) => event.stopPropagation() }}
      />
    </div>
  );
}
export function GuildEmblemFields({
  crest,
  emblemColor,
  emblemShape,
  setCrest,
  setEmblemColor,
  setEmblemShape,
  busy,
}: {
  crest: GuildCrest;
  emblemColor: EmblemColor;
  emblemShape: EmblemShape;
  setCrest: (value: GuildCrest) => void;
  setEmblemColor: (value: EmblemColor) => void;
  setEmblemShape: (value: EmblemShape) => void;
  busy: boolean;
}) {
  return (
    <fieldset className="guildEmblemFields">
      <legend>Emblem</legend>
      <div
        className="guildEmblemPreview"
        role="img"
        aria-label={`Emblem preview: ${crestPresets[crest].name} symbol, ${emblemColors[emblemColor].label} color, ${emblemShapes[emblemShape].label} shape`}
      >
        <GuildEmblem emblem={{ crest, emblemColor, emblemShape }} />
      </div>
      <div className="sectionList panelSurface detailCard guildEmblemPickers">
        <EmblemPicker
          label="Symbol"
          value={crest}
          options={Object.entries(crestPresets).map(([value, entry]) => ({
            value: value as GuildCrest,
            label: entry.name,
          }))}
          onValueChange={setCrest}
          disabled={busy}
        />
        <EmblemPicker
          label="Color"
          value={emblemColor}
          options={Object.entries(emblemColors).map(([value, entry]) => ({
            value: value as EmblemColor,
            label: entry.label,
          }))}
          onValueChange={setEmblemColor}
          disabled={busy}
        />
        <EmblemPicker
          label="Shape"
          value={emblemShape}
          options={Object.entries(emblemShapes).map(([value, entry]) => ({
            value: value as EmblemShape,
            label: entry.label,
          }))}
          onValueChange={setEmblemShape}
          disabled={busy}
        />
      </div>
    </fieldset>
  );
}
