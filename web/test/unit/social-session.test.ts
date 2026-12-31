import { expect, test } from "vitest";
import {
  clearGuildActivityRoute,
  clearGuildSession,
  guildScope,
  isSocialSessionCurrent,
  rememberGuildActivity,
  socialSession,
  syncSocialSession,
} from "../../src/ui/account/SocialSession";

test("same owner reentry preserves only explicit draft/receipt and different owner invalidates old async session", () => {
  syncSocialSession("owner");
  const scope = socialSession("owner")!;
  const receipt = { requestId: "fixture", body: "draft" };
  scope.write("friends:pending", receipt);
  syncSocialSession("owner");
  expect(socialSession("owner")?.read("friends:pending")).toEqual(receipt);
  syncSocialSession("other");
  expect(isSocialSessionCurrent(scope)).toBe(false);
  scope.write("friends:pending", receipt);
  expect(scope.read("friends:pending")).toBeNull();
  expect(socialSession("other")?.read("friends:pending")).toBeNull();
  syncSocialSession("owner");
  expect(socialSession("owner")?.read("friends:pending")).toBeNull();
  syncSocialSession(null);
});
test("revoked guild removes only its scoped recovery; route survives until both receipt and draft are cleared", () => {
  syncSocialSession("owner");
  const scope = socialSession("owner")!;
  scope.write(`${guildScope("a")}feed:pending`, { requestId: "req" });
  scope.write(`${guildScope("b")}events:draft`, { title: "another draft" });
  rememberGuildActivity(scope, "a", "feed");
  clearGuildActivityRoute(scope, "a", "feed");
  expect(scope.read("guild:route")).toEqual({ id: "a", tab: "feed" });
  clearGuildSession(scope, "a");
  expect(scope.read(`${guildScope("a")}feed:pending`)).toBeNull();
  expect(scope.read("guild:route")).toBeNull();
  expect(scope.read(`${guildScope("b")}events:draft`)).toEqual({
    title: "another draft",
  });
  syncSocialSession(null);
});
