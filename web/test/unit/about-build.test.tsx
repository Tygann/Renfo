import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  AboutBuildIdentifier,
  AboutBuildRevision,
  formatBuildIdentifier,
} from "../../src/ui/about/BuildIdentifier";

const revision = "966d56778eb6ee55cc44";

it("exposes a compact build identifier from the actual cached HTML", () => {
  expect(formatBuildIdentifier(revision)).toBe("Build 966d56778e");
  const markup = renderToStaticMarkup(<AboutBuildIdentifier revision={revision} />);
  expect(markup).toContain("Build 966d56778e");
  expect(markup).toContain('title="966d56778eb6ee55cc44"');
  expect(formatBuildIdentifier("invalid")).toBeNull();
  expect(renderToStaticMarkup(<AboutBuildIdentifier revision="" />)).toBe("");
});

it("uses a human-readable CI build number and retains the exact graph identity", () => {
  expect(formatBuildIdentifier(revision, "412")).toBe("Build 412");
  expect(formatBuildIdentifier(revision, "412.2")).toBe("Build 412.2");
  expect(formatBuildIdentifier(revision, "0")).toBe("Build 966d56778e");
  expect(formatBuildIdentifier(revision, "<bad>")).toBe("Build 966d56778e");
  expect(formatBuildIdentifier("invalid", "412")).toBeNull();
  const markup = renderToStaticMarkup(
    <AboutBuildIdentifier revision={revision} number="412.2" />,
  );
  expect(markup).toContain("Build 412.2");
  expect(markup).toContain(revision);
});

it("keeps the short revision separately available without duplicating the build label", () => {
  const markup = renderToStaticMarkup(
    <AboutBuildRevision revision={revision} number="412" />,
  );
  expect(markup).toContain("Revision 966d56778e");
  expect(markup).toContain('title="966d56778eb6ee55cc44"');
  expect(markup).not.toContain("Build 412");
  expect(
    renderToStaticMarkup(<AboutBuildRevision revision={revision} number="0" />),
  ).toBe("");
});
