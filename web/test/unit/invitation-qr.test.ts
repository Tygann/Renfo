import { describe, expect, it } from "vitest";
import { inviteLinkKind, inviteQRCode } from "../../src/ui/account/InviteQRCode";
import { invitationOrigin } from "../../src/ui/account/InvitationOrigin";
const guild = "https://web.renfo.app/#guild=00000000-0000-4000-8000-000000000001";
const party = "https://web.renfo.app/#meetup=abcdef0123456789abcdef0123456789";
describe("local invitation QR encoding", () => {
  it("preserves exact approved Guild and Party links, including Dev", () => {
    expect(inviteLinkKind(guild)).toBe("guild");
    expect(inviteLinkKind(party)).toBe("meetup");
    expect(inviteLinkKind(guild.replace("web.renfo.app", "dev.renfo.app"))).toBe("guild");
    expect(invitationOrigin("https://dev.renfo.app")).toBe("https://dev.renfo.app");
    expect(invitationOrigin("https://other.invalid")).toBe("https://web.renfo.app");
    const prod = inviteQRCode(guild),
      dev = inviteQRCode(guild.replace("web.renfo.app", "dev.renfo.app"));
    expect(prod?.path).not.toBe(dev?.path);
    expect(inviteQRCode(party)?.path).not.toBe(prod?.path);
    expect(inviteQRCode(guild)).toEqual(prod);
    // Integral square modules and four-module quiet zone.
    expect(prod?.size).toBeGreaterThan(29);
    expect(prod?.path.startsWith("M4 4h1v1h-1z")).toBe(true);
  });
  it("never encodes outside approved invitation format", () => {
    for (const invalid of [
      guild.replace("https:", "http:"),
      guild.replace("web.renfo.app", "web.renfo.app.evil.invalid"),
      guild.replace("//", "//username@"),
      guild.replace("/#", "/other#"),
      guild.replace("/#", "/?token=x#"),
      guild + "?extra",
      guild.replace("4000", "1000"),
      party.slice(0, -1),
      party.replace("meetup", "other"),
    ])
      expect(inviteQRCode(invalid)).toBeNull();
  });
});

it("encodes only canonical production friend QR links", () => {
  const link = "https://web.renfo.app/#friend=" + "f".repeat(32);
  expect(inviteLinkKind(link)).toBe("friend");
  expect(inviteQRCode(link)?.path).toBeTruthy();
  expect(inviteQRCode(link.replace("web.renfo.app", "dev.renfo.app"))).toBeNull();
  expect(inviteQRCode(link + "?unsafe")).toBeNull();
});
