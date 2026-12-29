import { expect, test } from "vitest";
import { eventInstant, formatLocal } from "../../src/ui/account/GuildEvents";
test("event timezone is independent of device zone and DST jumps aren't guessed", () => {
  expect(eventInstant("2027-04-01T12:00", "America/Chicago")).toBe(
    "2027-04-01T17:00:00.000Z",
  );
  expect(formatLocal(new Date("2027-04-01T17:00:00Z"), "America/Chicago")).toBe(
    "2027-04-01T12:00",
  );
  expect(() => eventInstant("2027-03-14T02:30", "America/Chicago")).toThrow(
    /skipped or repeated/,
  );
  expect(() => eventInstant("2027-11-07T01:30", "America/Chicago")).toThrow(
    /skipped or repeated/,
  );
});
