import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MonitorActiveBody } from "../../src/ui/monitor/Active";
it("initial monitor shows no fabricated retries, discovery leads, or proposals", () => {
  const markup = renderToStaticMarkup(<MonitorActiveBody />);
  expect(markup).toMatch(/id="reviewMonitorRetry"[^>]*hidden=""/);
  expect(markup).toMatch(/id="reviewMonitorProposal" hidden=""/);
  expect(markup).toMatch(/id="reviewMonitorLeads" hidden=""/);
});
