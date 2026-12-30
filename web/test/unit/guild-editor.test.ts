import { describe, expect, it } from "vitest";
import {
  buildGuildEditCommand,
  createGuildEditorSnapshot,
  draftFromGuildSnapshot,
  guildEditorChanges,
  guildSnapshotMatches,
} from "../../src/ui/account/GuildEditor";

const owner = {
  id: "fixture-guild",
  name: "Old Guild",
  description: "Original description",
  role: "owner" as const,
  tag: "OAK1",
  crest: "oak" as const,
  emblemColor: "forest" as const,
  emblemShape: "shield" as const,
};

describe("atomic guild editor commands", () => {
  it("sends changed metadata and full owner identity in one command with exact expected fields", () => {
    const snapshot = createGuildEditorSnapshot(owner)!;
    const draft = {
      ...draftFromGuildSnapshot(snapshot),
      name: "New Guild",
      description: "",
      tag: "RUNE",
      crest: "rose" as const,
      emblemColor: "ocean" as const,
      emblemShape: "hexagon" as const,
    };
    expect(buildGuildEditCommand(snapshot, draft, "request-1")).toEqual({
      op: "edit_guild_details",
      requestId: "request-1",
      guildId: owner.id,
      name: "New Guild",
      description: "",
      expectedName: owner.name,
      expectedDescription: owner.description,
      identity: {
        tag: "RUNE",
        crest: "rose",
        emblemColor: "ocean",
        emblemShape: "hexagon",
        expectedTag: "OAK1",
        expectedCrest: "oak",
        expectedEmblemColor: "forest",
        expectedEmblemShape: "shield",
      },
    });
  });
  it("omits identity on metadata-only legacy edits and retains exact expected text", () => {
    const snapshot = createGuildEditorSnapshot({
      ...owner,
      emblemColor: undefined,
      emblemShape: undefined,
      name: "Old Guild ",
    })!;
    const draft = { ...draftFromGuildSnapshot(snapshot), description: "updated" };
    const result = buildGuildEditCommand(snapshot, draft, "request-2");
    expect(result).toMatchObject({
      expectedName: "Old Guild ",
      expectedDescription: owner.description,
      description: "updated",
    });
    expect(result).not.toHaveProperty("identity");
    expect(guildEditorChanges(snapshot, draft).identity).toBe(false);
  });
  it("uses expected effective legacy values for claimed emblem edits", () => {
    const snapshot = createGuildEditorSnapshot({
      ...owner,
      crest: "crown",
      emblemColor: undefined,
      emblemShape: undefined,
    })!;
    const draft = { ...draftFromGuildSnapshot(snapshot), emblemShape: "circle" as const };
    expect(buildGuildEditCommand(snapshot, draft, "request-3")?.identity).toMatchObject({
      expectedTag: "OAK1",
      expectedCrest: "crown",
      expectedEmblemColor: "gold",
      expectedEmblemShape: "shield",
      emblemColor: "gold",
      emblemShape: "circle",
    });
  });
  it("permits metadata only on unclaimed guilds; claiming omits expected visual triple", () => {
    const snapshot = createGuildEditorSnapshot({
      ...owner,
      tag: undefined,
      crest: undefined,
      emblemColor: undefined,
      emblemShape: undefined,
    })!;
    const draft = draftFromGuildSnapshot(snapshot);
    const metadataOnly = buildGuildEditCommand(snapshot, { ...draft, name: "New" }, "r");
    expect(metadataOnly).not.toHaveProperty("identity");
    expect(
      buildGuildEditCommand(snapshot, { ...draft, emblemShape: "circle" }, "r"),
    ).toBeNull();
    const claimed = buildGuildEditCommand(
      snapshot,
      { ...draft, tag: "NEWTAG", emblemShape: "circle" },
      "r",
    );
    expect(claimed?.identity).toEqual({
      tag: "NEWTAG",
      crest: "oak",
      emblemColor: "forest",
      emblemShape: "circle",
      expectedTag: null,
    });
  });
  it("admin cannot submit any identity; member cannot open editor; untouched or invalid draft never writes", () => {
    const admin = createGuildEditorSnapshot({ ...owner, role: "admin" })!;
    const draft = draftFromGuildSnapshot(admin);
    expect(buildGuildEditCommand(admin, { ...draft, tag: "BAD" }, "r")).toBeNull();
    expect(
      buildGuildEditCommand(admin, { ...draft, name: "New", tag: "BAD" }, "r"),
    ).not.toHaveProperty("identity");
    expect(createGuildEditorSnapshot({ ...owner, role: "member" })).toBeNull();
    const snapshot = createGuildEditorSnapshot(owner)!;
    expect(
      buildGuildEditCommand(snapshot, draftFromGuildSnapshot(snapshot), "r"),
    ).toBeNull();
    expect(
      buildGuildEditCommand(
        snapshot,
        { ...draftFromGuildSnapshot(snapshot), name: " " },
        "r",
      ),
    ).toBeNull();
    expect(
      buildGuildEditCommand(
        snapshot,
        { ...draftFromGuildSnapshot(snapshot), tag: "2BAD" },
        "r",
      ),
    ).toBeNull();
  });
  it("rejects control characters consistently with atomic API", () => {
    const snapshot = createGuildEditorSnapshot(owner)!;
    expect(
      buildGuildEditCommand(
        snapshot,
        { ...draftFromGuildSnapshot(snapshot), description: "bad\ntext" },
        "request",
      ),
    ).toBeNull();
  });
  it("detects refreshed metadata, owner identity and role changes while ignoring identity for admin metadata", () => {
    const snapshot = createGuildEditorSnapshot(owner)!;
    expect(guildSnapshotMatches(snapshot, owner)).toBe(true);
    expect(guildSnapshotMatches(snapshot, { ...owner, name: "Other" })).toBe(false);
    expect(guildSnapshotMatches(snapshot, { ...owner, emblemShape: "circle" })).toBe(
      false,
    );
    expect(guildSnapshotMatches(snapshot, { ...owner, role: "admin" })).toBe(false);
    const admin = createGuildEditorSnapshot({ ...owner, role: "admin" })!;
    expect(
      guildSnapshotMatches(admin, { ...owner, role: "admin", emblemShape: "circle" }),
    ).toBe(true);
    expect(guildSnapshotMatches(admin, { ...owner, role: "owner" })).toBe(true);
    expect(guildSnapshotMatches(admin, { ...owner, role: "member" })).toBe(false);
    expect(
      buildGuildEditCommand(
        admin,
        { ...draftFromGuildSnapshot(admin), name: "Promoted", tag: "NEW" },
        "r",
      ),
    ).not.toHaveProperty("identity");
  });
});
