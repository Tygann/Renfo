import {
  effectiveEmblem,
  validGuildTag,
  type GuildEmblemValue,
  type GuildCrest,
  type EmblemColor,
  type EmblemShape,
} from "./GuildIdentity";

export type GuildEditorSource = Partial<GuildEmblemValue> & {
  id: string;
  name: string;
  description: string;
  role?: "owner" | "admin" | "member";
  tag?: string;
};

export type GuildEditorSnapshot = {
  guildId: string;
  role: "owner" | "admin";
  name: string;
  description: string;
  tag: string | null;
  crest: GuildCrest;
  emblemColor: EmblemColor;
  emblemShape: EmblemShape;
};

export type GuildEditorDraft = {
  name: string;
  description: string;
  tag: string;
  crest: GuildCrest;
  emblemColor: EmblemColor;
  emblemShape: EmblemShape;
};

export type GuildEditIdentity = {
  tag: string;
  crest: GuildCrest;
  emblemColor: EmblemColor;
  emblemShape: EmblemShape;
  expectedTag: string | null;
  expectedCrest?: GuildCrest;
  expectedEmblemColor?: EmblemColor;
  expectedEmblemShape?: EmblemShape;
};

export type GuildEditCommand = {
  op: "edit_guild_details";
  requestId: string;
  guildId: string;
  name: string;
  description: string;
  expectedName: string;
  expectedDescription: string;
  identity?: GuildEditIdentity;
};

export function createGuildEditorSnapshot(
  guild: GuildEditorSource,
): GuildEditorSnapshot | null {
  if (guild.role !== "owner" && guild.role !== "admin") return null;
  return {
    guildId: guild.id,
    role: guild.role,
    name: guild.name,
    description: guild.description,
    tag: guild.tag ?? null,
    ...effectiveEmblem(guild),
  };
}

export function draftFromGuildSnapshot(snapshot: GuildEditorSnapshot): GuildEditorDraft {
  return {
    name: snapshot.name,
    description: snapshot.description,
    tag: snapshot.tag ?? "",
    crest: snapshot.crest,
    emblemColor: snapshot.emblemColor,
    emblemShape: snapshot.emblemShape,
  };
}

export function guildEditorChanges(
  snapshot: GuildEditorSnapshot,
  draft: GuildEditorDraft,
) {
  const metadata =
    draft.name.trim() !== snapshot.name.trim() ||
    draft.description.trim() !== snapshot.description.trim();
  const identity =
    snapshot.role === "owner" &&
    (draft.tag.toUpperCase() !== (snapshot.tag ?? "") ||
      draft.crest !== snapshot.crest ||
      draft.emblemColor !== snapshot.emblemColor ||
      draft.emblemShape !== snapshot.emblemShape);
  const safeText = (value: string) =>
    ![...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
  const validName =
    !!draft.name.trim() && draft.name.length <= 80 && safeText(draft.name);
  const validDescription = draft.description.length <= 500 && safeText(draft.description);
  const valid = validName && validDescription && (!identity || validGuildTag(draft.tag));
  return { metadata, identity, valid, validName, validDescription };
}

export function guildSnapshotMatches(
  snapshot: GuildEditorSnapshot,
  guild: GuildEditorSource,
) {
  if (
    guild.id !== snapshot.guildId ||
    (snapshot.role === "owner"
      ? guild.role !== "owner"
      : guild.role !== "admin" && guild.role !== "owner") ||
    guild.name !== snapshot.name ||
    guild.description !== snapshot.description
  )
    return false;
  if (snapshot.role === "admin") return true;
  if ((guild.tag ?? null) !== snapshot.tag) return false;
  if (snapshot.tag === null) return true;
  const emblem = effectiveEmblem(guild);
  return (
    emblem.crest === snapshot.crest &&
    emblem.emblemColor === snapshot.emblemColor &&
    emblem.emblemShape === snapshot.emblemShape
  );
}

export function buildGuildEditCommand(
  snapshot: GuildEditorSnapshot,
  draft: GuildEditorDraft,
  requestId: string,
): GuildEditCommand | null {
  const changes = guildEditorChanges(snapshot, draft);
  if (!changes.valid || (!changes.metadata && !changes.identity)) return null;
  return {
    op: "edit_guild_details",
    requestId,
    guildId: snapshot.guildId,
    name: draft.name.trim(),
    description: draft.description.trim(),
    expectedName: snapshot.name,
    expectedDescription: snapshot.description,
    ...(changes.identity
      ? {
          identity: {
            tag: draft.tag.toUpperCase(),
            crest: draft.crest,
            emblemColor: draft.emblemColor,
            emblemShape: draft.emblemShape,
            expectedTag: snapshot.tag,
            ...(snapshot.tag === null
              ? {}
              : {
                  expectedCrest: snapshot.crest,
                  expectedEmblemColor: snapshot.emblemColor,
                  expectedEmblemShape: snapshot.emblemShape,
                }),
          },
        }
      : {}),
  };
}
