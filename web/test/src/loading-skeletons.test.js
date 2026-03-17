import { describe, expect, it } from "vitest";

import {
  buildFestivalListSkeletonMarkup,
  buildSubmissionCardsSkeletonMarkup,
  buildWeatherSkeletonMarkup,
} from "../../src/features/loading-skeletons.js";

describe("loading skeleton helpers", () => {
  it("builds grouped festival list skeleton markup", () => {
    const markup = buildFestivalListSkeletonMarkup({
      groupCount: 2,
      rowsPerGroup: 3,
    });

    expect(markup.match(/loadingSkeletonSectionHeader/g)).toHaveLength(2);
    expect(markup.match(/loadingSkeletonListRow/g)).toHaveLength(6);
    expect(markup).toContain("rowLogo loadingSkeletonAvatar");
  });

  it("builds submission card skeleton markup with optional actions", () => {
    const markup = buildSubmissionCardsSkeletonMarkup({
      count: 2,
      includeActions: true,
    });

    expect(markup.match(/glassOutline loadingSkeletonCard"/g)).toHaveLength(2);
    expect(markup.match(/loadingSkeletonButton/g)).toHaveLength(4);
  });

  it("builds weather row skeleton markup", () => {
    const markup = buildWeatherSkeletonMarkup({ count: 4 });

    expect(markup.match(/loadingSkeletonWeatherRow/g)).toHaveLength(4);
    expect(markup).toContain("loadingSkeletonWeatherIcon");
  });
});
