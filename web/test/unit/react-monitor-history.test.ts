import { expect, it } from "vitest";
import { organizeMonitorRuns, type MonitorRun } from "../../src/ui/monitor/History";
it("groups routine-linked tasks and exposes only the newest three unlinked saved runs by default", () => {
  const runs: MonitorRun[] = [
    {
      key: "routine",
      kind: "routine",
      title: "Routine",
      time: "2026-12-04",
      checkId: "check",
    },
    {
      key: "check",
      kind: "check-history",
      id: "check",
      title: "Check",
      time: "2026-12-05",
    },
    { key: "a", kind: "audit", title: "A", time: "2026-12-03" },
    { key: "b", kind: "audit", title: "B", time: "2026-12-02" },
    { key: "c", kind: "audit", title: "C", time: "2026-12-01" },
  ];
  const rows = organizeMonitorRuns(runs, "2026-12-06");
  expect(rows[0].key).toBe("active");
  expect(rows.find((row) => row.key === "check")?.linked).toBe(true);
  expect(rows.find((row) => row.key === "c")?.older).toBe(true);
  expect(rows.find((row) => row.key === "b")?.older).toBe(false);
});
