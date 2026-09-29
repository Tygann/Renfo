import { expect, test } from "vitest";
import queueModule from "../scripts/monitor-queue.js";

const catalog = Array.from({ length: 13 }, (_, index) => ({
  id: index + 1,
  name: `Festival ${index + 1}`,
}));

test("selects ten never-checked festivals, then advances on the next run", () => {
  const now = new Date("2026-09-28T12:00:00Z");
  const first = queueModule.buildQueue(catalog, [], now);
  expect(first).toMatchObject({ catalogCount: 13, eligibleCount: 13, maxSearches: 10 });
  expect(first.selected.map(item => item.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const checked = first.selected.map(item => ({ festival_id: item.id, next_check_at: "2026-10-05T12:00:00Z" }));
  const second = queueModule.buildQueue(catalog, checked, now);
  expect(second.selected.map(item => item.id)).toEqual([11, 12, 13]);
  expect(second.notDueCount).toBe(10);
});

test("skips future checks and orders due checks by oldest date", () => {
  const now = new Date("2026-09-28T12:00:00Z");
  const states = catalog.map(item => ({ festival_id: item.id, next_check_at: "2026-10-05T12:00:00Z" }));
  states[2].next_check_at = "2026-09-27T12:00:00Z";
  states[4].next_check_at = "2026-09-26T12:00:00Z";
  expect(queueModule.buildQueue(catalog, states, now).selected.map(item => item.id)).toEqual([5, 3]);
});

test("prioritizes current and near-future festivals before discontinued entries", () => {
  const now = new Date("2026-09-28T12:00:00Z");
  const festivals = [
    { id: 1, status: "Discontinued", dateBegin: "2024-01-01", dateEnd: "2024-01-02" },
    { id: 2, dateBegin: "2025-01-01", dateEnd: "2025-01-02" },
    { id: 3, dateBegin: "2026-10-10", dateEnd: "2026-10-11" },
    { id: 4, dateBegin: "2026-09-01", dateEnd: "2026-10-01" },
  ];
  expect(queueModule.buildQueue(festivals, [], now).selected.map(item => item.id)).toEqual([4, 3, 2, 1]);
});

test("rejects invalid feed IDs and invalid saved check dates", () => {
  expect(() => queueModule.buildQueue([{ id: 1 }, { id: 1 }], [])).toThrow("duplicate ID");
  expect(() => queueModule.buildQueue(catalog, [{ festival_id: 1, next_check_at: "bad" }])).toThrow("invalid next check");
});

test("explicit full sweep selects the entire catalog regardless of next check", () => {
  const now = new Date("2026-09-28T12:00:00Z");
  const states = catalog.map(item => ({ festival_id: item.id, next_check_at: "2026-10-05T12:00:00Z" }));
  const result = queueModule.buildQueue(catalog, states, now, { fullSweep: true });
  expect(result).toMatchObject({ catalogCount: 13, eligibleCount: 13, notDueCount: 0, fullSweep: true, maxSearches: 13, batchSize: 10 });
  expect(result.selected).toHaveLength(13);
});
