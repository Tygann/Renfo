import { AppIcon } from "../shared/AppIcon";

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
        <AppIcon
          name={`crest-${crest}`}
          weight="fill"
          x={3.6}
          y={4.5}
          width={16.8}
          height={16.8}
          style={{ color: "#fff" }}
        />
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
  required = true,
}: {
  tag: string;
  setTag: (value: string) => void;
  busy: boolean;
  availability: TagAvailability;
  required?: boolean;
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
        required={required}
        aria-invalid={invalid || undefined}
        aria-describedby="guild-tag-help guild-tag-status"
        onChange={(e) =>
          setTag(e.target.value.replace(/[a-z]/g, (letter) => letter.toUpperCase()))
        }
        disabled={busy}
        placeholder={required ? "Required" : "Optional"}
      />
      {availability.kind === "checking" ? (
        <span className="guildTagSpinner" aria-hidden="true" />
      ) : availability.kind === "available" ? (
        <AppIcon
          name="check"
          weight="bold"
          className="guildTagIndicator"
          data-state="available"
          width={16}
          height={16}
        />
      ) : invalid ? (
        <AppIcon
          name="invalid"
          weight="bold"
          className="guildTagIndicator"
          data-state="invalid"
          width={16}
          height={16}
        />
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
