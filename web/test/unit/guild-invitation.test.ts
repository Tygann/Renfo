import { expect, test } from "vitest";
import { guildToken } from "../../src/ui/account/Guilds";
test("guild invitation accepts UUID or exact first-party fragment only", () => {
  const token = "11111111-1111-4111-8111-111111111111";
  expect(guildToken(token)).toBe(token);
  expect(guildToken("00000000-0000-0000-0000-000000000000")).toBeNull();
  expect(guildToken("https://web.renfo.app/#guild=" + token)).toBe(token);
  expect(guildToken("https://example.invalid/#guild=" + token)).toBeNull();
  expect(guildToken("https://web.renfo.app/?x=1#guild=" + token)).toBeNull();
});
