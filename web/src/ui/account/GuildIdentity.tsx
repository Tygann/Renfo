import type { ReactNode } from "react";

export const crestPresets = {
  oak: { name: "Forest Oak", color: "#255b39" },
  crown: { name: "Royal Crown", color: "#75520b" },
  stag: { name: "Highland Stag", color: "#754530" },
  rose: { name: "Crimson Rose", color: "#8c2f46" },
  moon: { name: "Midnight Moon", color: "#3c427d" },
  sun: { name: "Golden Sun", color: "#805116" },
} as const;
export type GuildCrest = keyof typeof crestPresets;
export type GuildBadgeValue = { tag: string; crest: GuildCrest };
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
export function GuildBadge({ badge }: { badge: GuildBadgeValue }) {
  const preset = crestPresets[badge.crest];
  if (!preset || !validGuildTag(badge.tag)) return null;
  return (
    <span
      className="guildBadge"
      aria-label={`Guild tag ${badge.tag}, ${preset.name} crest`}
    >
      <svg aria-hidden="true" width="24" height="28" viewBox="0 0 24 28">
        <path fill={preset.color} d="M2 2h20v12c0 6-5 10-10 12C7 24 2 20 2 14Z" />
        <g
          transform="translate(3.6 3) scale(.7)"
          stroke="#fff"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        >
          {crestGlyphs[badge.crest]}
        </g>
      </svg>
      <span>{badge.tag}</span>
    </span>
  );
}
export function GuildIdentityFields({
  tag,
  crest,
  setTag,
  setCrest,
  busy,
  onCheck,
  availability,
}: {
  tag: string;
  crest: GuildCrest;
  setTag: (value: string) => void;
  setCrest: (value: GuildCrest) => void;
  busy: boolean;
  onCheck?: () => void;
  availability: string;
}) {
  return (
    <>
      <label>
        Guild tag
        <input
          value={tag}
          maxLength={6}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          required
          aria-describedby="guild-tag-help"
          onChange={(e) =>
            setTag(e.target.value.replace(/[a-z]/g, (letter) => letter.toUpperCase()))
          }
          disabled={busy}
        />
      </label>
      <p id="guild-tag-help" className="detailEditHelpText">
        3–6 letters or digits, starting with a letter. Unique globally. It is not an
        invitation code.
      </p>
      {onCheck && (
        <button
          type="button"
          className="toolbarButton"
          disabled={busy || !validGuildTag(tag)}
          onClick={onCheck}
        >
          Check Tag
        </button>
      )}
      {availability && <p role="status">{availability}</p>}
      <label>
        Guild crest
        <select
          value={crest}
          disabled={busy}
          onChange={(e) => setCrest(e.target.value as GuildCrest)}
        >
          {Object.entries(crestPresets).map(([key, preset]) => (
            <option value={key} key={key}>
              {preset.name}
            </option>
          ))}
        </select>
      </label>
      <GuildBadge badge={{ tag: validGuildTag(tag) ? tag : "TAG", crest }} />
    </>
  );
}
