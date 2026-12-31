import { expect, test } from "vitest";
import { normalizeMemberTitle, memberTitle } from "../../src/ui/account/GuildMemberTitle";

test("member title normalizes only edge space separators and distinguishes clear from invalid", () => {
  expect(normalizeMemberTitle("\u00a0Scout\u2002")).toBe("Scout");
  expect(normalizeMemberTitle("\u2002 ")).toBeNull();
  expect(normalizeMemberTitle("")).toBeNull();
  expect(normalizeMemberTitle("🛡".repeat(24))).toBe("🛡".repeat(24));
  expect(normalizeMemberTitle("🛡".repeat(25))).toBeUndefined();
  for (const value of ["Scout\n", "\tScout", "Scout\u202e", "Scout\u2028", "\ud800"]) {
    expect(normalizeMemberTitle(value)).toBeUndefined();
    expect(memberTitle(value)).toBeNull();
  }
  expect(memberTitle(" Scout ")).toBeNull();
  expect(memberTitle("Scout")).toBe("Scout");
});
