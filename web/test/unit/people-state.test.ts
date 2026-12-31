import { describe, expect, it } from "vitest";
import { parsePeople } from "../../src/ui/account/PeopleState";
const id = "00000000-0000-4000-8000-000000000002",
  revision = "00000000-0000-4000-8000-000000000004";
const date = (ms: number) => new Date(ms).toISOString();
const now = 1234567890000;
const member = {
  id,
  revision,
  alias: "Fictional friend",
  avatar_url: "/api/avatars/" + id,
  sharing: true,
  location: {
    latitude: 30.123,
    longitude: -97.123,
    expiresAt: date(now + 20000),
  },
  leaseUntil: date(now + 35000),
  grantUntil: date(now + 14400000),
};
describe("People response privacy and freshness", () => {
  it("subtracts full request elapsed time and distinguishes outgoing from incoming", () => {
    const [p] = parsePeople({ serverNow: date(now), members: [member] }, 100, 600);
    expect(p.location?.deadline).toBe(20100);
    expect(p.outgoingDeadline).toBe(35100);
    const [incoming] = parsePeople(
      {
        serverNow: date(now),
        members: [{ ...member, leaseUntil: null, grantUntil: null }],
      },
      100,
      600,
    );
    expect(incoming.location).not.toBeNull();
    expect(incoming.outgoingDeadline).toBe(0);
  });
  it("does not display expired, overlong, inappropriate precision, or ungranted samples", () => {
    for (const bad of [
      { ...member, sharing: false },
      { ...member, location: { ...member.location, expiresAt: date(now - 1) } },
      {
        ...member,
        location: { ...member.location, expiresAt: date(now + 20001) },
      },
      { ...member, location: { ...member.location, latitude: 30.12345 } },
    ]) {
      expect(
        parsePeople({ serverNow: date(now), members: [bad] }, 100, 600)[0].location,
      ).toBeNull();
    }
    expect(
      parsePeople({ serverNow: date(now), members: [member] }, 100, 20500)[0].location,
    ).toBeNull();
  });
  it("rejects foreign avatar URLs, duplicate IDs and invalid server timestamps", () => {
    expect(() =>
      parsePeople(
        {
          serverNow: date(now),
          members: [{ ...member, avatar_url: "https://example.invalid/track" }],
        },
        100,
        600,
      ),
    ).toThrow();
    expect(() =>
      parsePeople({ serverNow: date(now), members: [member, member] }, 100, 600),
    ).toThrow();
    expect(() => parsePeople({ serverNow: "bad", members: [] }, 100, 600)).toThrow();
  });
});
